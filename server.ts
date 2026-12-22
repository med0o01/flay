import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  CRATE_SPAWNS,
  DRONE_SPAWNS,
  PILOTS,
  WORLD,
  getDronePosition,
  getPilotById,
  type KillFeedEntry,
  type MatchMode,
  type MatchPlayerSummary,
  type MatchResultSummary,
  type MatchStatus,
  type MatchSummary,
  type NetPlayerState,
  type PilotId,
  type PilotLockInfo,
  type PowerUpType,
} from './shared/gameData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_MATCH_PLAYERS = 5;

const POWER_UP_POOL: PowerUpType[] = [
  'homing_rocket',
  'triple_rocket',
  'shield',
  'turbo',
  'emp_mine',
  'repair',
];

interface ClientConn {
  id: string;
  ws: WebSocket;
  matchId: string | null;
}

interface MatchPlayer {
  id: string;
  client: ClientConn;
  state: NetPlayerState;
  respawnAt: number | null;
  lastSeen: number;
  eliminated: boolean;
  eliminatedAt: number | null;
  eliminatedByName?: string;
  cratesCollected: number;
}

interface MatchCrate {
  id: string;
  active: boolean;
  respawnAt: number;
}

interface MatchDrone {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnAt: number;
  pos: { x: number; y: number; z: number };
}

interface MatchState {
  id: string;
  hostId: string;
  mode: MatchMode;
  status: MatchStatus;
  players: Map<string, MatchPlayer>;
  crates: Map<string, MatchCrate>;
  drones: Map<string, MatchDrone>;
  killFeed: KillFeedEntry[];
  events: KillFeedEntry[];
  departedSummaries: MatchPlayerSummary[];
  initialPlayerCount: number;
  endingTimer: ReturnType<typeof setTimeout> | null;
  createdAt: number;
  startedAt: number | null;
}

const clients = new Map<string, ClientConn>();
const matches = new Map<string, MatchState>();
// Global authoritative lock: a pilot can only be used by ONE user at a time across ALL matches (solo & multi).
const pilotLocks = new Map<PilotId, PilotLockInfo>();

function sanitizeName(raw: unknown, fallback: string): string {
  const cleaned = String(raw ?? '')
    .replace(/[<>"'`\\]/g, '')
    .trim()
    .slice(0, 20);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizePilotId(raw: unknown): PilotId {
  const str = String(raw ?? '');
  const found = PILOTS.find((p) => p.id === str);
  return found ? found.id : 'pilot1';
}

function finiteNumber(val: unknown, fallback = 0, min = -5000, max = 5000): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function sendTo(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastMatch(match: MatchState, payload: unknown, excludeId?: string): void {
  const msg = JSON.stringify(payload);
  for (const [id, player] of match.players) {
    if (excludeId && id === excludeId) continue;
    if (player.client.ws.readyState === WebSocket.OPEN) {
      player.client.ws.send(msg);
    }
  }
}

function toPlayerSummary(match: MatchState, p: MatchPlayer, nowMs = Date.now()): MatchPlayerSummary {
  const start = match.startedAt ?? nowMs;
  const endRef = p.eliminated && p.eliminatedAt ? p.eliminatedAt : nowMs;
  const survivedSeconds = match.startedAt ? Math.max(0, Math.round((endRef - start) / 1000)) : 0;
  return {
    id: p.id,
    name: p.state.name,
    pilotId: p.state.pilotId,
    isHost: p.id === match.hostId,
    score: p.state.score,
    kills: p.state.kills,
    deaths: p.state.deaths,
    phase: p.state.phase,
    eliminated: p.eliminated,
    survivedSeconds,
    cratesCollected: p.cratesCollected,
    eliminatedByName: p.eliminatedByName,
    eliminatedAt: p.eliminatedAt,
  };
}

function toMatchSummary(match: MatchState): MatchSummary {
  const nowMs = Date.now();
  const players = Array.from(match.players.values()).map((p) => toPlayerSummary(match, p, nowMs));
  const host = match.players.get(match.hostId);
  return {
    id: match.id,
    hostId: match.hostId,
    hostName: host?.state.name ?? players[0]?.name ?? 'طيار',
    mode: match.mode,
    status: match.status,
    players,
    maxPlayers: MAX_MATCH_PLAYERS,
    createdAt: match.createdAt,
    startedAt: match.startedAt,
    initialPlayerCount: match.initialPlayerCount,
  };
}

function getPublicMatches(): MatchSummary[] {
  return Array.from(matches.values())
    .filter((m) => m.mode === 'multi' && m.status !== 'ended' && m.players.size > 0)
    .map((m) => toMatchSummary(m))
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'waiting' ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
}

function getPilotLocksList(): PilotLockInfo[] {
  return Array.from(pilotLocks.values());
}

function getLobbyPayload() {
  return {
    onlineUsers: clients.size,
    matches: getPublicMatches(),
    pilotLocks: getPilotLocksList(),
  };
}

function broadcastLobby(): void {
  const payload = JSON.stringify({
    type: 'lobby:update',
    ...getLobbyPayload(),
  });
  for (const client of clients.values()) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function createInitialCrates(): Map<string, MatchCrate> {
  const crates = new Map<string, MatchCrate>();
  for (const def of CRATE_SPAWNS) {
    crates.set(def.id, { id: def.id, active: true, respawnAt: 0 });
  }
  return crates;
}

function createInitialDrones(): Map<string, MatchDrone> {
  const drones = new Map<string, MatchDrone>();
  const timeSec = Date.now() * 0.001;
  DRONE_SPAWNS.forEach((def, idx) => {
    drones.set(def.id, {
      id: def.id,
      name: `هدف مداري ${idx + 1}`,
      hp: 60,
      maxHp: 60,
      alive: true,
      respawnAt: 0,
      pos: getDronePosition(def, timeSec),
    });
  });
  return drones;
}

function pushKillFeed(match: MatchState, entry: KillFeedEntry): void {
  match.killFeed.unshift(entry);
  if (match.killFeed.length > 6) {
    match.killFeed.length = 6;
  }
  match.events.push(entry);
  if (match.events.length > 50) {
    match.events.shift();
  }
}

function releasePlayerLock(playerId: string): void {
  for (const [pilotId, lock] of pilotLocks) {
    if (lock.playerId === playerId) {
      pilotLocks.delete(pilotId);
    }
  }
}

function releaseMatchLocks(matchId: string): void {
  for (const [pilotId, lock] of pilotLocks) {
    if (lock.matchId === matchId) {
      pilotLocks.delete(pilotId);
    }
  }
}

function createMatchPlayer(
  client: ClientConn,
  match: MatchState,
  pilotId: PilotId,
  name: string,
  initialPhase: NetPlayerState['phase'],
): MatchPlayer {
  const spawnSlot = match.players.size % MAX_MATCH_PLAYERS;
  const spawnX = (spawnSlot - 2) * 18;
  const state: NetPlayerState = {
    id: client.id,
    name,
    pilotId,
    isSpectator: false,
    pos: { x: spawnX, y: 2.55, z: WORLD.RUNWAY_START_Z - 18 },
    quat: { x: 0, y: 0, z: 0, w: 1 },
    speed: 0,
    hp: WORLD.MAX_HP,
    maxHp: WORLD.MAX_HP,
    score: 0,
    kills: 0,
    deaths: 0,
    shieldActive: false,
    turboActive: false,
    phase: initialPhase,
    gearDown: true,
  };
  return {
    id: client.id,
    client,
    state,
    respawnAt: null,
    lastSeen: Date.now(),
    eliminated: false,
    eliminatedAt: null,
    cratesCollected: 0,
  };
}

function checkLastStandingWinner(match: MatchState): void {
  if (match.mode !== 'multi' || match.status !== 'active' || match.endingTimer) return;
  if (match.initialPlayerCount < 2) return;

  const alive = Array.from(match.players.values()).filter((p) => !p.eliminated);
  if (alive.length === 1) {
    const winner = alive[0];
    broadcastMatch(match, {
      type: 'match:victory_countdown',
      winnerId: winner.id,
      winnerName: winner.state.name,
      winnerPilotId: winner.state.pilotId,
    });
    match.endingTimer = setTimeout(() => {
      match.endingTimer = null;
      endMatch(match, 'last_standing', winner.id);
    }, 900);
  } else if (alive.length === 0) {
    match.endingTimer = setTimeout(() => {
      match.endingTimer = null;
      endMatch(match, 'last_standing', null);
    }, 600);
  }
}

function removePlayerFromCurrentMatch(client: ClientConn, notifySelf = false): void {
  if (!client.matchId) {
    releasePlayerLock(client.id);
    return;
  }
  const match = matches.get(client.matchId);
  const oldMatchId = client.matchId;
  client.matchId = null;
  releasePlayerLock(client.id);

  if (!match) return;
  const removed = match.players.get(client.id);
  if (removed && match.mode === 'multi' && match.status === 'active') {
    const summary = toPlayerSummary(match, removed);
    if (!summary.eliminated) {
      summary.eliminated = true;
      summary.eliminatedAt = Date.now();
      summary.eliminatedByName = summary.eliminatedByName ?? 'مغادرة المباراة';
    }
    match.departedSummaries.push(summary);
  }
  match.players.delete(client.id);

  if (notifySelf) {
    sendTo(client.ws, { type: 'match:left', matchId: oldMatchId });
  }

  if (match.players.size === 0) {
    if (match.endingTimer) {
      clearTimeout(match.endingTimer);
      match.endingTimer = null;
    }
    match.status = 'ended';
    releaseMatchLocks(match.id);
    matches.delete(match.id);
    return;
  }

  let newHostName: string | null = null;
  if (match.hostId === client.id) {
    const nextHost = match.players.values().next().value as MatchPlayer | undefined;
    if (nextHost) {
      match.hostId = nextHost.id;
      newHostName = nextHost.state.name;
    }
  }

  broadcastMatch(match, { type: 'player:left', id: client.id, name: removed?.state.name });
  broadcastMatch(match, {
    type: 'match:state',
    match: toMatchSummary(match),
    newHostId: newHostName ? match.hostId : undefined,
    newHostName: newHostName ?? undefined,
  });

  if (match.mode === 'multi' && match.status === 'active') {
    checkLastStandingWinner(match);
  }
}

function endMatch(
  match: MatchState,
  reason: MatchResultSummary['endedReason'],
  explicitWinnerId?: string | null,
): void {
  if (match.status === 'ended') return;
  if (match.endingTimer) {
    clearTimeout(match.endingTimer);
    match.endingTimer = null;
  }
  match.status = 'ended';

  const nowMs = Date.now();
  const activeSummaries = Array.from(match.players.values()).map((p) =>
    toPlayerSummary(match, p, nowMs),
  );
  const allSummaries = [...activeSummaries, ...match.departedSummaries];

  const results = allSummaries.sort((a, b) => {
    if (explicitWinnerId) {
      if (a.id === explicitWinnerId) return -1;
      if (b.id === explicitWinnerId) return 1;
    }
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    if (a.eliminated && b.eliminated) {
      const ta = a.eliminatedAt ?? 0;
      const tb = b.eliminatedAt ?? 0;
      if (tb !== ta) return tb - ta;
    }
    if (b.kills !== a.kills) return b.kills - a.kills;
    return b.score - a.score;
  });

  const winner = explicitWinnerId
    ? results.find((r) => r.id === explicitWinnerId) ?? results[0] ?? null
    : results[0] ?? null;
  const durationSeconds = match.startedAt
    ? Math.max(0, Math.round((nowMs - match.startedAt) / 1000))
    : 0;
  const totalEliminations =
    match.mode === 'solo'
      ? match.events.length
      : match.events.filter((ev) => !ev.isDroneVictim).length;

  const payload: MatchResultSummary = {
    matchId: match.id,
    mode: match.mode,
    endedReason: reason,
    winnerId: winner?.id ?? null,
    winnerName: winner?.name ?? null,
    winnerPilotId: winner?.pilotId ?? null,
    durationSeconds,
    totalPlayers: results.length,
    totalEliminations,
    results,
    events: [...match.events],
  };

  for (const player of match.players.values()) {
    player.client.matchId = null;
    sendTo(player.client.ws, { type: 'match:ended', summary: payload });
  }

  releaseMatchLocks(match.id);
  matches.delete(match.id);
  broadcastLobby();
}

function checkPilotAvailable(pilotId: PilotId, playerId: string): { ok: true } | { ok: false; message: string } {
  const existing = pilotLocks.get(pilotId);
  if (existing && existing.playerId !== playerId) {
    const pilot = getPilotById(pilotId);
    return {
      ok: false,
      message: `الطائرة "${pilot.callsign}" مستخدمة حالياً بواسطة ${existing.name} في مباراة أخرى`,
    };
  }
  return { ok: true };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/matches', (_req, res) => {
    res.json(getLobbyPayload());
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use((req, res, next) => {
    const isEntryDocument =
      req.path === '/' ||
      req.path.endsWith('.html') ||
      req.path.endsWith('.webmanifest');
    const isVersionedAsset = /\/assets\/[^/]+-[A-Za-z0-9_-]+\.(?:js|css)$/.test(req.path);

    if (isEntryDocument) {
      res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
    } else if (isVersionedAsset) {
      res.set('Cache-Control', 'public, max-age=31536000, immutable');
    }
    next();
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const client: ClientConn = {
      id: makeId('p'),
      ws,
      matchId: null,
    };
    clients.set(client.id, client);

    sendTo(ws, {
      type: 'lobby:welcome',
      id: client.id,
      ...getLobbyPayload(),
    });
    broadcastLobby();

    ws.on('message', (raw) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(data.type ?? '');

      if (type === 'solo:start') {
        const pilotId = sanitizePilotId(data.pilotId);
        const pilot = getPilotById(pilotId);
        const name = sanitizeName(data.name, pilot.callsign);

        const avail = checkPilotAvailable(pilotId, client.id);
        if (!avail.ok) {
          sendTo(ws, { type: 'match:error', message: avail.message });
          return;
        }

        removePlayerFromCurrentMatch(client, false);

        const match: MatchState = {
          id: makeId('solo'),
          hostId: client.id,
          mode: 'solo',
          status: 'active',
          players: new Map(),
          crates: createInitialCrates(),
          drones: createInitialDrones(),
          killFeed: [],
          events: [],
          departedSummaries: [],
          initialPlayerCount: 1,
          endingTimer: null,
          createdAt: Date.now(),
          startedAt: Date.now(),
        };

        const player = createMatchPlayer(client, match, pilotId, name, 'runway');
        match.players.set(client.id, player);
        matches.set(match.id, match);
        client.matchId = match.id;
        pilotLocks.set(pilotId, {
          pilotId,
          playerId: client.id,
          name,
          matchId: match.id,
          mode: 'solo',
        });

        sendTo(ws, {
          type: 'match:joined',
          id: client.id,
          match: toMatchSummary(match),
          players: [player.state],
          crates: Array.from(match.crates.values()).map((c) => ({ id: c.id, active: c.active })),
          drones: Array.from(match.drones.values()),
          killFeed: match.killFeed,
        });
        sendTo(ws, {
          type: 'match:started',
          match: toMatchSummary(match),
        });
        broadcastLobby();
        return;
      }

      if (type === 'match:create') {
        const pilotId = sanitizePilotId(data.pilotId);
        const pilot = getPilotById(pilotId);
        const name = sanitizeName(data.name, pilot.callsign);

        const avail = checkPilotAvailable(pilotId, client.id);
        if (!avail.ok) {
          sendTo(ws, { type: 'match:error', message: avail.message });
          return;
        }

        removePlayerFromCurrentMatch(client, false);

        const match: MatchState = {
          id: makeId('match'),
          hostId: client.id,
          mode: 'multi',
          status: 'waiting',
          players: new Map(),
          crates: createInitialCrates(),
          drones: createInitialDrones(),
          killFeed: [],
          events: [],
          departedSummaries: [],
          initialPlayerCount: 1,
          endingTimer: null,
          createdAt: Date.now(),
          startedAt: null,
        };

        const player = createMatchPlayer(client, match, pilotId, name, 'hangar');
        match.players.set(client.id, player);
        matches.set(match.id, match);
        client.matchId = match.id;
        pilotLocks.set(pilotId, {
          pilotId,
          playerId: client.id,
          name,
          matchId: match.id,
          mode: 'multi',
        });

        sendTo(ws, {
          type: 'match:joined',
          id: client.id,
          match: toMatchSummary(match),
          players: [player.state],
          crates: Array.from(match.crates.values()).map((c) => ({ id: c.id, active: c.active })),
          drones: Array.from(match.drones.values()),
          killFeed: match.killFeed,
        });
        broadcastLobby();
        return;
      }

      if (type === 'match:join') {
        const targetMatchId = String(data.matchId ?? '');
        const match = matches.get(targetMatchId);
        if (!match || match.mode !== 'multi' || match.status !== 'waiting') {
          sendTo(ws, {
            type: 'match:error',
            message: 'هذه المباراة لم تعد متاحة للانضمام',
          });
          return;
        }
        if (match.players.size >= MAX_MATCH_PLAYERS && !match.players.has(client.id)) {
          sendTo(ws, {
            type: 'match:error',
            message: 'اكتمل عدد اللاعبين في هذه المباراة (5/5 طيارين)',
          });
          return;
        }

        const pilotId = sanitizePilotId(data.pilotId);
        const pilot = getPilotById(pilotId);
        const name = sanitizeName(data.name, pilot.callsign);

        const avail = checkPilotAvailable(pilotId, client.id);
        if (!avail.ok) {
          sendTo(ws, { type: 'match:error', message: avail.message });
          return;
        }

        removePlayerFromCurrentMatch(client, false);

        const player = createMatchPlayer(client, match, pilotId, name, 'hangar');
        match.players.set(client.id, player);
        client.matchId = match.id;
        pilotLocks.set(pilotId, {
          pilotId,
          playerId: client.id,
          name,
          matchId: match.id,
          mode: 'multi',
        });

        sendTo(ws, {
          type: 'match:joined',
          id: client.id,
          match: toMatchSummary(match),
          players: Array.from(match.players.values()).map((p) => p.state),
          crates: Array.from(match.crates.values()).map((c) => ({ id: c.id, active: c.active })),
          drones: Array.from(match.drones.values()),
          killFeed: match.killFeed,
        });

        broadcastMatch(match, { type: 'player:joined', player: player.state }, client.id);
        broadcastMatch(match, { type: 'match:state', match: toMatchSummary(match) });
        broadcastLobby();
        return;
      }

      if (type === 'match:switch_pilot') {
        if (!client.matchId) return;
        const match = matches.get(client.matchId);
        if (!match) return;
        const player = match.players.get(client.id);
        if (!player) return;
        if (match.status !== 'waiting') {
          sendTo(ws, {
            type: 'match:error',
            message: 'لا يمكن تغيير الطائرة بعد بدء المباراة',
          });
          return;
        }

        const nextPilotId = sanitizePilotId(data.pilotId);
        const nextPilot = getPilotById(nextPilotId);
        const nextName = sanitizeName(data.name, player.state.name || nextPilot.callsign);

        const avail = checkPilotAvailable(nextPilotId, client.id);
        if (!avail.ok) {
          sendTo(ws, { type: 'match:error', message: avail.message });
          return;
        }

        releasePlayerLock(client.id);
        player.state.pilotId = nextPilotId;
        player.state.name = nextName;
        pilotLocks.set(nextPilotId, {
          pilotId: nextPilotId,
          playerId: client.id,
          name: nextName,
          matchId: match.id,
          mode: match.mode,
        });

        broadcastMatch(match, { type: 'match:state', match: toMatchSummary(match) });
        broadcastLobby();
        return;
      }

      if (type === 'match:start') {
        if (!client.matchId) return;
        const match = matches.get(client.matchId);
        if (!match || match.status !== 'waiting') return;
        if (match.hostId !== client.id) {
          sendTo(ws, {
            type: 'match:error',
            message: 'منشئ المباراة فقط هو من يمكنه بدؤها',
          });
          return;
        }

        match.status = 'active';
        match.startedAt = Date.now();
        match.killFeed = [];
        match.events = [];
        match.departedSummaries = [];
        match.initialPlayerCount = match.players.size;
        if (match.endingTimer) {
          clearTimeout(match.endingTimer);
          match.endingTimer = null;
        }
        match.crates = createInitialCrates();
        match.drones = createInitialDrones();

        let slot = 0;
        for (const p of match.players.values()) {
          p.state.score = 0;
          p.state.kills = 0;
          p.state.deaths = 0;
          p.state.hp = WORLD.MAX_HP;
          p.state.phase = 'runway';
          p.state.gearDown = true;
          p.state.shieldActive = false;
          p.state.turboActive = false;
          p.state.pos = { x: (slot - 2) * 18, y: 2.55, z: WORLD.RUNWAY_START_Z - 18 };
          p.state.quat = { x: 0, y: 0, z: 0, w: 1 };
          p.state.speed = 0;
          p.respawnAt = null;
          p.eliminated = false;
          p.eliminatedAt = null;
          p.eliminatedByName = undefined;
          p.cratesCollected = 0;
          slot += 1;
        }

        broadcastMatch(match, {
          type: 'match:started',
          match: toMatchSummary(match),
          crates: Array.from(match.crates.values()).map((c) => ({ id: c.id, active: c.active })),
          drones: Array.from(match.drones.values()),
        });
        broadcastLobby();
        return;
      }

      if (type === 'match:end') {
        if (!client.matchId) return;
        const match = matches.get(client.matchId);
        if (!match) return;
        if (match.mode === 'solo') {
          endMatch(match, 'solo_ended');
          return;
        }
        if (match.hostId !== client.id) {
          sendTo(ws, {
            type: 'match:error',
            message: 'منشئ المباراة فقط هو من يمكنه إنهاؤها للجميع',
          });
          return;
        }
        endMatch(match, 'host_ended');
        return;
      }

      if (type === 'match:leave') {
        removePlayerFromCurrentMatch(client, true);
        broadcastLobby();
        return;
      }

      // ---- In-match gameplay messages ----
      if (!client.matchId) return;
      const currentMatch = matches.get(client.matchId);
      if (!currentMatch) return;
      const currentPlayer = currentMatch.players.get(client.id);
      if (!currentPlayer) return;
      currentPlayer.lastSeen = Date.now();

      if (type === 'state') {
        if (currentPlayer.eliminated) return;
        const pos = (data.pos ?? {}) as Record<string, unknown>;
        const quat = (data.quat ?? {}) as Record<string, unknown>;
        const p = currentPlayer.state;
        p.pos.x = finiteNumber(pos.x, p.pos.x, -900, 900);
        p.pos.y = finiteNumber(pos.y, p.pos.y, -20, 900);
        p.pos.z = finiteNumber(pos.z, p.pos.z, -900, 900);
        p.quat.x = finiteNumber(quat.x, p.quat.x, -2, 2);
        p.quat.y = finiteNumber(quat.y, p.quat.y, -2, 2);
        p.quat.z = finiteNumber(quat.z, p.quat.z, -2, 2);
        p.quat.w = finiteNumber(quat.w, p.quat.w, -2, 2);
        p.speed = finiteNumber(data.speed, 0, 0, 420);
        p.shieldActive = Boolean(data.shieldActive);
        p.turboActive = Boolean(data.turboActive);
        p.gearDown = Boolean(data.gearDown);
        const ph = String(data.phase ?? 'flight');
        if (ph === 'hangar' || ph === 'runway' || ph === 'flight' || ph === 'destroyed') {
          p.phase = ph;
        }
        return;
      }

      if (currentMatch.status !== 'active') return;
      if (currentPlayer.eliminated && type !== 'callout') return;

      if (type === 'fire') {
        const kindRaw = String(data.kind ?? 'laser');
        const kind =
          kindRaw === 'homing_rocket' || kindRaw === 'triple_rocket' || kindRaw === 'emp_mine'
            ? kindRaw
            : 'laser';
        const pos = (data.pos ?? {}) as Record<string, unknown>;
        const dir = (data.dir ?? {}) as Record<string, unknown>;
        const targetId = typeof data.targetId === 'string' ? data.targetId.slice(0, 32) : undefined;
        broadcastMatch(
          currentMatch,
          {
            type: 'projectile:spawn',
            id: makeId('proj'),
            ownerId: client.id,
            kind,
            pos: {
              x: finiteNumber(pos.x, 0, -900, 900),
              y: finiteNumber(pos.y, 0, -20, 900),
              z: finiteNumber(pos.z, 0, -900, 900),
            },
            dir: {
              x: finiteNumber(dir.x, 0, -2, 2),
              y: finiteNumber(dir.y, 0, -2, 2),
              z: finiteNumber(dir.z, -1, -2, 2),
            },
            targetId,
          },
          client.id,
        );
        return;
      }

      if (type === 'pickup') {
        const crateId = String(data.crateId ?? '');
        const crate = currentMatch.crates.get(crateId);
        if (!crate) return;
        if (!crate.active) {
          sendTo(ws, { type: 'crate:update', id: crateId, active: false });
          return;
        }

        crate.active = false;
        crate.respawnAt = 0;
        const item = POWER_UP_POOL[Math.floor(Math.random() * POWER_UP_POOL.length)];
        currentPlayer.state.score += 10;
        currentPlayer.cratesCollected += 1;

        sendTo(ws, { type: 'item:granted', item, crateId });
        broadcastMatch(currentMatch, { type: 'crate:update', id: crateId, active: false });
        return;
      }

      if (type === 'repair') {
        if (currentPlayer.state.phase !== 'destroyed') {
          currentPlayer.state.hp = Math.min(WORLD.MAX_HP, currentPlayer.state.hp + 45);
          broadcastMatch(currentMatch, {
            type: 'player:hp',
            id: client.id,
            hp: currentPlayer.state.hp,
          });
        }
        return;
      }

      if (type === 'hit') {
        const victimId = String(data.victimId ?? '');
        const weaponRaw = String(data.weapon ?? 'laser');
        const weapon =
          weaponRaw === 'homing_rocket' || weaponRaw === 'triple_rocket' || weaponRaw === 'emp_mine'
            ? weaponRaw
            : 'laser';
        const dmg = finiteNumber(data.damage, 12, 1, 75);

        const drone = currentMatch.drones.get(victimId);
        if (drone && drone.alive) {
          drone.hp = Math.max(0, drone.hp - dmg);
          if (drone.hp <= 0) {
            drone.alive = false;
            drone.respawnAt = Date.now() + 8000;
            currentPlayer.state.kills += 1;
            currentPlayer.state.score += 50;
            const entry: KillFeedEntry = {
              id: makeId('kf'),
              killerName: currentPlayer.state.name,
              killerPilotId: currentPlayer.state.pilotId,
              victimName: drone.name,
              weapon,
              isDroneVictim: true,
              ts: Date.now(),
            };
            pushKillFeed(currentMatch, entry);
            broadcastMatch(currentMatch, {
              type: 'drone:ko',
              droneId: drone.id,
              killerId: client.id,
              killFeed: entry,
            });
          } else {
            broadcastMatch(currentMatch, {
              type: 'drone:hit',
              droneId: drone.id,
              hp: drone.hp,
              killerId: client.id,
            });
          }
          return;
        }

        const victim = currentMatch.players.get(victimId);
        if (
          !victim ||
          victim.id === client.id ||
          victim.state.phase === 'destroyed' ||
          victim.state.phase === 'hangar' ||
          victim.state.phase === 'runway'
        ) {
          return;
        }

        if (victim.state.shieldActive) {
          broadcastMatch(currentMatch, {
            type: 'player:shield_block',
            id: victim.id,
            shooterId: client.id,
          });
          return;
        }

        victim.state.hp = Math.max(0, victim.state.hp - dmg);
        broadcastMatch(currentMatch, {
          type: 'player:hit',
          victimId: victim.id,
          shooterId: client.id,
          hp: victim.state.hp,
          damage: dmg,
          weapon,
        });

        if (victim.state.hp <= 0) {
          victim.state.phase = 'destroyed';
          victim.state.deaths += 1;
          currentPlayer.state.kills += 1;
          currentPlayer.state.score += 100;

          const isElimination = currentMatch.mode === 'multi';
          if (isElimination) {
            victim.eliminated = true;
            victim.eliminatedAt = Date.now();
            victim.eliminatedByName = currentPlayer.state.name;
            victim.respawnAt = null;
          } else {
            victim.respawnAt = Date.now() + WORLD.RESPAWN_MS;
          }

          const entry: KillFeedEntry = {
            id: makeId('kf'),
            killerName: currentPlayer.state.name,
            killerPilotId: currentPlayer.state.pilotId,
            victimName: victim.state.name,
            victimPilotId: victim.state.pilotId,
            weapon,
            ts: Date.now(),
          };
          pushKillFeed(currentMatch, entry);

          broadcastMatch(currentMatch, {
            type: 'player:ko',
            victimId: victim.id,
            killerId: client.id,
            killerName: currentPlayer.state.name,
            killerPilotId: currentPlayer.state.pilotId,
            eliminated: isElimination,
            killFeed: entry,
          });

          if (isElimination) {
            broadcastMatch(currentMatch, {
              type: 'match:state',
              match: toMatchSummary(currentMatch),
            });
            checkLastStandingWinner(currentMatch);
          }
        }
        return;
      }

      if (type === 'respawn_now') {
        if (currentMatch.mode === 'multi' || currentPlayer.eliminated) return;
        if (currentPlayer.state.phase === 'destroyed') {
          currentPlayer.state.hp = WORLD.MAX_HP;
          currentPlayer.state.phase = 'flight';
          currentPlayer.respawnAt = null;
          broadcastMatch(currentMatch, {
            type: 'player:respawn',
            id: client.id,
            hp: WORLD.MAX_HP,
          });
        }
        return;
      }

      if (type === 'callout') {
        const text = sanitizeName(data.text, 'هجوم!');
        broadcastMatch(currentMatch, {
          type: 'callout',
          id: client.id,
          name: currentPlayer.state.name,
          pilotId: currentPlayer.state.pilotId,
          text,
        });
      }
    });

    ws.on('close', () => {
      clients.delete(client.id);
      removePlayerFromCurrentMatch(client, false);
      broadcastLobby();
    });
  });

  // Authoritative 20Hz simulation & per-match snapshot tick
  setInterval(() => {
    const now = Date.now();
    const timeSec = now * 0.001;

    for (const [matchId, match] of matches) {
      if (match.players.size === 0) {
        releaseMatchLocks(matchId);
        matches.delete(matchId);
        continue;
      }
      if (match.status !== 'active') continue;

      for (const def of DRONE_SPAWNS) {
        const drone = match.drones.get(def.id);
        if (!drone) continue;
        if (!drone.alive && now >= drone.respawnAt) {
          drone.alive = true;
          drone.hp = drone.maxHp;
        }
        drone.pos = getDronePosition(def, timeSec);
      }

      for (const p of match.players.values()) {
        if (!p.eliminated && match.mode === 'solo' && p.respawnAt && now >= p.respawnAt) {
          p.respawnAt = null;
          p.state.hp = WORLD.MAX_HP;
          p.state.phase = 'flight';
          broadcastMatch(match, { type: 'player:respawn', id: p.id, hp: WORLD.MAX_HP });
        }
      }

      broadcastMatch(match, {
        type: 'snapshot',
        players: Array.from(match.players.values()).map((p) => p.state),
        drones: Array.from(match.drones.values()),
      });
    }
  }, 50);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Orbital Wings server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
