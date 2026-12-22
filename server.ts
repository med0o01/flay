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
  type NetPlayerState,
  type PilotId,
  type PowerUpType,
} from './shared/gameData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const POWER_UP_POOL: PowerUpType[] = [
  'homing_rocket',
  'triple_rocket',
  'shield',
  'turbo',
  'emp_mine',
  'repair',
];

interface ServerPlayer {
  id: string;
  ws: WebSocket;
  state: NetPlayerState;
  respawnAt: number | null;
  lastSeen: number;
}

interface ServerCrate {
  id: string;
  active: boolean;
  respawnAt: number;
}

interface ServerDrone {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnAt: number;
  pos: { x: number; y: number; z: number };
}

interface RoomState {
  id: string;
  title: string;
  players: Map<string, ServerPlayer>;
  crates: Map<string, ServerCrate>;
  drones: Map<string, ServerDrone>;
  killFeed: KillFeedEntry[];
  createdAt: number;
}

const rooms = new Map<string, RoomState>();

function sanitizeRoomId(raw: unknown): string {
  void raw;
  return 'SKY1';
}

function sanitizeRoomTitle(raw: unknown, fallback: string): string {
  const cleaned = String(raw ?? '')
    .replace(/[<>"'`\\]/g, '')
    .trim()
    .slice(0, 28);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeName(raw: unknown, fallback: string): string {
  const cleaned = String(raw ?? '')
    .replace(/[<>"'`\\]/g, '')
    .trim()
    .slice(0, 20);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizePilotId(raw: unknown): PilotId {
  const str = String(raw ?? 'pilot1');
  const found = PILOTS.find((p) => p.id === str);
  return found ? found.id : 'pilot1';
}

function finiteNumber(val: unknown, fallback = 0, min = -5000, max = 5000): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function getOrCreateRoom(roomId: string, title?: string): RoomState {
  const existing = rooms.get(roomId);
  if (existing) {
    if (title && !existing.title) existing.title = title;
    return existing;
  }

  const crates = new Map<string, ServerCrate>();
  for (const def of CRATE_SPAWNS) {
    crates.set(def.id, { id: def.id, active: true, respawnAt: 0 });
  }

  const drones = new Map<string, ServerDrone>();
  DRONE_SPAWNS.forEach((def, idx) => {
    drones.set(def.id, {
      id: def.id,
      name: `هدف مداري ${idx + 1}`,
      hp: 60,
      maxHp: 60,
      alive: true,
      respawnAt: 0,
      pos: getDronePosition(def, 0),
    });
  });

  const room: RoomState = {
    id: roomId,
    title: 'الميدان الرئيسي',
    players: new Map(),
    crates,
    drones,
    killFeed: [],
    createdAt: Date.now(),
  };
  rooms.set(roomId, room);
  return room;
}

function occupiedPilotIds(room: RoomState): PilotId[] {
  return Array.from(room.players.values())
    .filter((p) => !p.state.isSpectator)
    .map((p) => p.state.pilotId);
}

function broadcast(room: RoomState, payload: unknown, excludeId?: string): void {
  const msg = JSON.stringify(payload);
  for (const [id, player] of room.players) {
    if (excludeId && id === excludeId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(msg);
    }
  }
}

function pushKillFeed(room: RoomState, entry: KillFeedEntry): void {
  room.killFeed.unshift(entry);
  if (room.killFeed.length > 6) {
    room.killFeed.length = 6;
  }
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => r.players.size > 0)
      .map((r) => {
        const playersArr = Array.from(r.players.values());
        const pilotsArr = playersArr
          .filter((p) => !p.state.isSpectator)
          .slice(0, 5)
          .map((p) => p.state.pilotId);
        const playerNamesArr = playersArr
          .filter((p) => !p.state.isSpectator)
          .slice(0, 6)
          .map((p) => p.state.name);
        return {
          id: r.id,
          title: r.title,
          players: pilotsArr.length,
          spectators: playersArr.filter((p) => p.state.isSpectator).length,
          hostName: playersArr[0]?.state.name ?? 'طيار',
          inFlight: playersArr.filter((p) => p.state.phase === 'flight' || p.state.phase === 'runway').length,
          pilots: pilotsArr,
          playerNames: playerNamesArr,
        };
      })
      .sort((a, b) => b.players - a.players)
      .slice(0, 24);
    res.json({ rooms: list });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let playerId = makeId('p');
    let currentRoom: RoomState | null = null;
    let currentPlayer: ServerPlayer | null = null;

    ws.on('message', (raw) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(data.type ?? '');

      if (type === 'join') {
        if (currentRoom && currentPlayer) {
          currentRoom.players.delete(playerId);
          broadcast(currentRoom, { type: 'player:left', id: playerId });
        }

        const roomId = sanitizeRoomId(data.roomId);
        const pilotId = sanitizePilotId(data.pilotId);
        const pilot = getPilotById(pilotId);
        const name = sanitizeName(data.name, pilot.callsign);
        const roomTitle = typeof data.roomTitle === 'string' ? data.roomTitle : undefined;

        const room = getOrCreateRoom(roomId, roomTitle);
        const spawnSlot = room.players.size % 5;
        const spawnX = (spawnSlot - 2) * 18;
        const occupied = occupiedPilotIds(room);
        const pilotSlotsUsed = occupied.length;
        const isSpectator =
          pilotSlotsUsed >= 5 ||
          occupied.includes(pilotId);

        const state: NetPlayerState = {
          id: playerId,
          name,
          pilotId: isSpectator ? pilotId : pilotId,
          isSpectator,
          pos: { x: spawnX, y: 2.3, z: WORLD.RUNWAY_START_Z - 15 },
          quat: { x: 0, y: 0, z: 0, w: 1 },
          speed: 0,
          hp: WORLD.MAX_HP,
          maxHp: WORLD.MAX_HP,
          score: 0,
          kills: 0,
          deaths: 0,
          shieldActive: false,
          turboActive: false,
          phase: 'hangar',
          gearDown: true,
        };

        currentRoom = room;
        currentPlayer = {
          id: playerId,
          ws,
          state,
          respawnAt: null,
          lastSeen: Date.now(),
        };
        room.players.set(playerId, currentPlayer);

        ws.send(
          JSON.stringify({
            type: 'welcome',
            id: playerId,
            roomId: room.id,
            roomTitle: room.title,
            isSpectator,
            occupiedPilotIds: occupiedPilotIds(room),
            players: Array.from(room.players.values()).map((p) => p.state),
            crates: Array.from(room.crates.values()).map((c) => ({ id: c.id, active: c.active })),
            drones: Array.from(room.drones.values()),
            killFeed: room.killFeed,
          }),
        );

        broadcast(
          room,
          {
            type: 'player:joined',
            player: state,
          },
          playerId,
        );
        return;
      }

      if (!currentRoom || !currentPlayer) return;
      currentPlayer.lastSeen = Date.now();

      if (type === 'profile') {
        const pilotId = sanitizePilotId(data.pilotId);
        const pilot = getPilotById(pilotId);
        const selfPilotId = currentPlayer.state.isSpectator ? null : currentPlayer.state.pilotId;
        const occupied = occupiedPilotIds(currentRoom).filter(
          (id, index, all) => all.indexOf(id) === index && id !== selfPilotId,
        );
        const canUsePilot = !occupied.includes(pilotId) && occupied.length < 5;
        currentPlayer.state.isSpectator = !canUsePilot;
        currentPlayer.state.pilotId = pilotId;
        currentPlayer.state.name = sanitizeName(data.name, pilot.callsign);
        if (currentPlayer.state.isSpectator) {
          currentPlayer.state.phase = 'hangar';
        }
        ws.send(JSON.stringify({
          type: 'role:update',
          isSpectator: currentPlayer.state.isSpectator,
          occupiedPilotIds: occupiedPilotIds(currentRoom),
        }));
        broadcast(currentRoom, {
          type: 'room:update',
          occupiedPilotIds: occupiedPilotIds(currentRoom),
          playerCount: currentRoom.players.size,
        });
        return;
      }

      if (type === 'state') {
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

      if (type === 'fire') {
        if (currentPlayer.state.isSpectator) return;
        const kindRaw = String(data.kind ?? 'laser');
        const kind =
          kindRaw === 'homing_rocket' || kindRaw === 'triple_rocket' || kindRaw === 'emp_mine'
            ? kindRaw
            : 'laser';
        const pos = (data.pos ?? {}) as Record<string, unknown>;
        const dir = (data.dir ?? {}) as Record<string, unknown>;
        const targetId = typeof data.targetId === 'string' ? data.targetId.slice(0, 32) : undefined;
        broadcast(
          currentRoom,
          {
            type: 'projectile:spawn',
            id: makeId('proj'),
            ownerId: playerId,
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
          playerId,
        );
        return;
      }

      if (type === 'pickup') {
        if (currentPlayer.state.isSpectator) return;
        const crateId = String(data.crateId ?? '');
        const crate = currentRoom.crates.get(crateId);
        if (!crate || !crate.active) return;

        crate.active = false;
        crate.respawnAt = Date.now() + WORLD.CRATE_RESPAWN_MS;
        const item = POWER_UP_POOL[Math.floor(Math.random() * POWER_UP_POOL.length)];
        currentPlayer.state.score += 10;

        ws.send(JSON.stringify({ type: 'item:granted', item, crateId }));
        broadcast(currentRoom, { type: 'crate:update', id: crateId, active: false });
        return;
      }

      if (type === 'repair') {
        if (currentPlayer.state.isSpectator) return;
        if (currentPlayer.state.phase !== 'destroyed') {
          currentPlayer.state.hp = Math.min(WORLD.MAX_HP, currentPlayer.state.hp + 45);
          broadcast(currentRoom, {
            type: 'player:hp',
            id: playerId,
            hp: currentPlayer.state.hp,
          });
        }
        return;
      }

      if (type === 'hit') {
        if (currentPlayer.state.isSpectator) return;
        const victimId = String(data.victimId ?? '');
        const weaponRaw = String(data.weapon ?? 'laser');
        const weapon =
          weaponRaw === 'homing_rocket' || weaponRaw === 'triple_rocket' || weaponRaw === 'emp_mine'
            ? weaponRaw
            : 'laser';
        const dmg = finiteNumber(data.damage, 12, 1, 75);

        // Hit on orbital target drone
        const drone = currentRoom.drones.get(victimId);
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
            pushKillFeed(currentRoom, entry);
            broadcast(currentRoom, {
              type: 'drone:ko',
              droneId: drone.id,
              killerId: playerId,
              killFeed: entry,
            });
          } else {
            broadcast(currentRoom, {
              type: 'drone:hit',
              droneId: drone.id,
              hp: drone.hp,
              killerId: playerId,
            });
          }
          return;
        }

        // Hit on another real player
        const victim = currentRoom.players.get(victimId);
        if (!victim || victim.id === playerId || victim.state.phase === 'destroyed' || victim.state.phase === 'hangar') {
          return;
        }

        if (victim.state.shieldActive) {
          broadcast(currentRoom, {
            type: 'player:shield_block',
            id: victim.id,
            shooterId: playerId,
          });
          return;
        }

        victim.state.hp = Math.max(0, victim.state.hp - dmg);
        broadcast(currentRoom, {
          type: 'player:hit',
          victimId: victim.id,
          shooterId: playerId,
          hp: victim.state.hp,
          damage: dmg,
          weapon,
        });

        if (victim.state.hp <= 0) {
          victim.state.phase = 'destroyed';
          victim.state.deaths += 1;
          victim.respawnAt = Date.now() + WORLD.RESPAWN_MS;
          currentPlayer.state.kills += 1;
          currentPlayer.state.score += 100;

          const entry: KillFeedEntry = {
            id: makeId('kf'),
            killerName: currentPlayer.state.name,
            killerPilotId: currentPlayer.state.pilotId,
            victimName: victim.state.name,
            victimPilotId: victim.state.pilotId,
            weapon,
            ts: Date.now(),
          };
          pushKillFeed(currentRoom, entry);

          broadcast(currentRoom, {
            type: 'player:ko',
            victimId: victim.id,
            killerId: playerId,
            killerName: currentPlayer.state.name,
            killerPilotId: currentPlayer.state.pilotId,
            killFeed: entry,
          });
        }
        return;
      }

      if (type === 'respawn_now') {
        if (currentPlayer.state.phase === 'destroyed') {
          currentPlayer.state.hp = WORLD.MAX_HP;
          currentPlayer.state.phase = 'flight';
          currentPlayer.respawnAt = null;
          broadcast(currentRoom, {
            type: 'player:respawn',
            id: playerId,
            hp: WORLD.MAX_HP,
          });
        }
        return;
      }

      if (type === 'callout') {
        const text = sanitizeName(data.text, 'هجوم!');
        broadcast(currentRoom, {
          type: 'callout',
          id: playerId,
          name: currentPlayer.state.name,
          pilotId: currentPlayer.state.pilotId,
          text,
        });
      }
    });

    ws.on('close', () => {
      if (currentRoom) {
        currentRoom.players.delete(playerId);
        broadcast(currentRoom, { type: 'player:left', id: playerId });
        if (currentRoom.players.size === 0) {
          rooms.delete(currentRoom.id);
        }
      }
    });
  });

  // Authoritative 20Hz simulation & snapshot tick
  setInterval(() => {
    const now = Date.now();
    const timeSec = now * 0.001;

    for (const [roomId, room] of rooms) {
      if (room.players.size === 0) {
        rooms.delete(roomId);
        continue;
      }

      // Respawn crates
      for (const crate of room.crates.values()) {
        if (!crate.active && now >= crate.respawnAt) {
          crate.active = true;
          broadcast(room, { type: 'crate:update', id: crate.id, active: true });
        }
      }

      // Move & respawn orbital target drones
      for (const def of DRONE_SPAWNS) {
        const drone = room.drones.get(def.id);
        if (!drone) continue;
        if (!drone.alive && now >= drone.respawnAt) {
          drone.alive = true;
          drone.hp = drone.maxHp;
        }
        drone.pos = getDronePosition(def, timeSec);
      }

      // Auto-respawn destroyed players after timer
      for (const p of room.players.values()) {
        if (p.respawnAt && now >= p.respawnAt) {
          p.respawnAt = null;
          p.state.hp = WORLD.MAX_HP;
          p.state.phase = 'flight';
          broadcast(room, { type: 'player:respawn', id: p.id, hp: WORLD.MAX_HP });
        }
      }

      broadcast(room, {
        type: 'snapshot',
        players: Array.from(room.players.values()).map((p) => p.state),
        drones: Array.from(room.drones.values()),
        occupiedPilotIds: occupiedPilotIds(room),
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
