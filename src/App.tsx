import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  LogOut,
  Menu,
  Maximize2,
  MousePointerClick,
  Minimize2,
  PlaneTakeoff,
  RotateCw,
  Shield,
  Square,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  PILOTS,
  POWER_UPS,
  getPilotById,
  type PilotId,
} from '../shared/gameData';
import { OrbitalWingsEngine, type HudSnapshot } from './game/engine';
import { PilotHangarDock } from './components/PilotHangarDock';
import { PowerUpIcon } from './components/PowerUpIcon';
import { MatchesModal } from './components/MatchesModal';
import { MatchLobbyOverlay } from './components/MatchLobbyOverlay';
import { MatchResultsModal } from './components/MatchResultsModal';
import { RotatePrompt } from './components/RotatePrompt';
import { TouchControls } from './components/TouchControls';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void>;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void>;
};

async function enterGameFullscreen(): Promise<boolean> {
  try {
    const fullDocument = document as FullscreenDocument;
    if (fullDocument.fullscreenElement || fullDocument.webkitFullscreenElement) return true;

    const root = document.documentElement as FullscreenElement;
    if (root.requestFullscreen) {
      await root.requestFullscreen();
    } else if (root.webkitRequestFullscreen) {
      await root.webkitRequestFullscreen();
    } else {
      return false;
    }

    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: 'landscape') => Promise<void>;
    };
    await orientation?.lock?.('landscape');
    return true;
  } catch {
    return false;
  }
}

async function exitGameFullscreen(): Promise<void> {
  const fullDocument = document as FullscreenDocument;
  try {
    if (fullDocument.fullscreenElement) {
      await document.exitFullscreen();
    } else if (fullDocument.webkitFullscreenElement && fullDocument.webkitExitFullscreen) {
      await fullDocument.webkitExitFullscreen();
    }
  } catch {
    // The browser may ignore the fullscreen exit request.
  }
}

function detectPortraitMobile(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth && (detectTouchDevice() || window.innerWidth < 768);
}

const INITIAL_HUD: HudSnapshot = {
  connected: false,
  onlineUsers: 1,
  matches: [],
  pilotLocks: [],
  currentMatch: null,
  matchResults: null,
  isHost: false,
  playerId: null,
  phase: 'hangar',
  cameraMode: 'chase',
  rearThreatCount: 0,
  altitude: 0,
  inSpace: false,
  speedKmh: 0,
  hp: 100,
  maxHp: 100,
  shieldRemaining: 0,
  turboRemaining: 0,
  boostEnergy: 100,
  equippedItem: null,
  aiming: false,
  pointerLocked: false,
  lockedTargetId: null,
  lockedTargetName: null,
  score: 0,
  kills: 0,
  deaths: 0,
  onlineCount: 1,
  leaderboard: [],
  killFeed: [],
  projectedTargets: [],
  toast: null,
  hitMarkerAlpha: 0,
  damageFlashAlpha: 0,
  firePulse: 0,
  respawnTimer: 0,
  killerInfo: null,
  eliminated: false,
  spectatingTargetId: null,
  alivePlayers: [],
  muted: false,
  autoAssistActive: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<OrbitalWingsEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedPilotId, setSelectedPilotId] = useState<PilotId>('pilot1');
  const [playerName, setPlayerName] = useState<string>(PILOTS[0].callsign);
  const [showMatchesModal, setShowMatchesModal] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [touchMode, setTouchMode] = useState<boolean>(detectTouchDevice);
  const [isPortraitMobile, setIsPortraitMobile] = useState<boolean>(detectPortraitMobile);
  const [rotateDismissed, setRotateDismissed] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const fetchMatches = useCallback(async () => {
    const apiBase = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').trim().replace(/\/$/, '');
    const isGitHubPages = /\.github\.io$/i.test(window.location.hostname);
    if (isGitHubPages && !apiBase) return;
    try {
      const res = await fetch(apiBase ? `${apiBase}/api/matches` : './api/matches');
      if (!res.ok) return;
      const data = (await res.json()) as {
        onlineUsers?: number;
        matches?: HudSnapshot['matches'];
        pilotLocks?: HudSnapshot['pilotLocks'];
      };
      engineRef.current?.applyLobbyPayload(data);
    } catch {
      // live updates arrive over WebSocket
    }
  }, []);

  // Mount Three.js engine once inside isolated ref div
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new OrbitalWingsEngine(el, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    engine.setTouchMode(detectTouchDevice());
    engine.connectLobby('pilot1', PILOTS[0].callsign);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setTouchMode(touchMode);
  }, [touchMode]);

  // Keep selected pilot aligned to an available pilot when browsing hangar
  useEffect(() => {
    if (hud.currentMatch) {
      const mine = hud.currentMatch.players.find((p) => p.id === hud.playerId);
      if (mine && mine.pilotId !== selectedPilotId) {
        setSelectedPilotId(mine.pilotId);
      }
      return;
    }
    const lockedByOther = hud.pilotLocks.some(
      (l) => l.pilotId === selectedPilotId && l.playerId !== hud.playerId,
    );
    if (lockedByOther) {
      const firstFree = PILOTS.find(
        (p) => !hud.pilotLocks.some((l) => l.pilotId === p.id && l.playerId !== hud.playerId),
      );
      if (firstFree) {
        setSelectedPilotId(firstFree.id);
        const isDefaultCallsign =
          PILOTS.some((p) => p.callsign === playerName.trim()) || !playerName.trim();
        const nextName = isDefaultCallsign ? firstFree.callsign : playerName;
        if (isDefaultCallsign) setPlayerName(firstFree.callsign);
        engineRef.current?.setPilot(firstFree.id, nextName);
      }
    }
  }, [hud.pilotLocks, hud.currentMatch, hud.playerId, selectedPilotId, playerName]);

  // Track phone/tablet portrait orientation so we prompt users to rotate to landscape
  useEffect(() => {
    const updateOrientation = () => {
      const portrait = detectPortraitMobile();
      setIsPortraitMobile(portrait);
      if (!portrait) setRotateDismissed(false);
    };
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  useEffect(() => {
    const updateFullscreen = () => {
      const fullDocument = document as FullscreenDocument;
      setIsFullscreen(Boolean(fullDocument.fullscreenElement || fullDocument.webkitFullscreenElement));
    };
    updateFullscreen();
    document.addEventListener('fullscreenchange', updateFullscreen);
    document.addEventListener('webkitfullscreenchange', updateFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', updateFullscreen);
      document.removeEventListener('webkitfullscreenchange', updateFullscreen);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const fullDocument = document as FullscreenDocument;
    if (fullDocument.fullscreenElement || fullDocument.webkitFullscreenElement) {
      await exitGameFullscreen();
    } else {
      await enterGameFullscreen();
    }
  }, []);

  const resolveAvailablePilot = (): { id: PilotId; name: string } | null => {
    const isLocked = (pid: PilotId) =>
      hud.pilotLocks.some((l) => l.pilotId === pid && l.playerId !== hud.playerId);
    const chosen = !isLocked(selectedPilotId)
      ? PILOTS.find((p) => p.id === selectedPilotId)
      : PILOTS.find((p) => !isLocked(p.id));
    if (!chosen) return null;
    const isDefaultCallsign =
      PILOTS.some((p) => p.callsign === playerName.trim()) || !playerName.trim();
    const nextName = isDefaultCallsign ? chosen.callsign : playerName.trim();
    if (chosen.id !== selectedPilotId) {
      setSelectedPilotId(chosen.id);
      if (isDefaultCallsign) setPlayerName(chosen.callsign);
    }
    return { id: chosen.id, name: nextName };
  };

  const handleSelectPilot = (id: PilotId) => {
    const lockedByOther = hud.pilotLocks.some(
      (l) => l.pilotId === id && l.playerId !== hud.playerId,
    );
    if (lockedByOther) return;
    setSelectedPilotId(id);
    const pilot = getPilotById(id);
    const isDefaultCallsign = PILOTS.some((p) => p.callsign === playerName.trim()) || !playerName.trim();
    const nextName = isDefaultCallsign ? pilot.callsign : playerName;
    if (isDefaultCallsign) setPlayerName(pilot.callsign);
    engineRef.current?.setPilot(id, nextName);
  };

  const handleNameChange = (name: string) => {
    setPlayerName(name);
    engineRef.current?.setPlayerName(name);
  };

  const handleCreateMatch = () => {
    const resolved = resolveAvailablePilot();
    if (!resolved) return;
    engineRef.current?.createMatch(resolved.id, resolved.name);
  };

  const handleStartSolo = () => {
    const resolved = resolveAvailablePilot();
    if (!resolved) return;
    engineRef.current?.startSoloMatch(resolved.id, resolved.name);
  };

  const handleJoinMatch = (matchId: string) => {
    const resolved = resolveAvailablePilot();
    if (!resolved) return;
    engineRef.current?.joinMatch(matchId, resolved.id, resolved.name);
  };

  const handleLeaveOrEndMatch = () => {
    setShowLeaderboard(false);
    setShowMatchesModal(false);
    setShowMobileMenu(false);
    if (hud.currentMatch?.mode === 'solo' || (hud.isHost && !hud.eliminated)) {
      engineRef.current?.endMatch();
    } else {
      engineRef.current?.leaveMatch();
    }
  };

  const handleLeaveWaitingLobby = () => {
    setShowLeaderboard(false);
    setShowMatchesModal(false);
    setShowMobileMenu(false);
    engineRef.current?.leaveMatch();
  };

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // ignore
    }
  };

  const isPlaying = hud.phase === 'flight' || hud.phase === 'runway';
  const hideCursor = hud.phase === 'flight' && hud.pointerLocked && !touchMode;
  const itemMeta = hud.equippedItem ? POWER_UPS[hud.equippedItem] : null;
  const myPilot = getPilotById(selectedPilotId);
  const freePilotsCount = PILOTS.filter(
    (p) => !hud.pilotLocks.some((l) => l.pilotId === p.id && l.playerId !== hud.playerId),
  ).length;
  const selectedPilotLocked = hud.pilotLocks.some(
    (l) => l.pilotId === selectedPilotId && l.playerId !== hud.playerId,
  );
  const isSoloMatch = hud.currentMatch?.mode === 'solo';
  const canEndMatch = Boolean(hud.currentMatch && (isSoloMatch || (hud.isHost && !hud.eliminated)));

  return (
    <div
      className={`game-shell relative w-screen h-screen overflow-hidden bg-[#060b14] ${
        hideCursor ? 'flight-cursor-hidden' : ''
      }`}
    >
      {/* Isolated WebGL Viewport Canvas */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full z-0"
        onClick={() => {
          if (hud.phase === 'flight' && !touchMode && !hud.pointerLocked) {
            engineRef.current?.requestPointerLock();
          }
        }}
      />

      {/* Edge damage flash overlay */}
      {hud.damageFlashAlpha > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0 z-10 border-[12px] border-red-500/80"
          style={{ opacity: hud.damageFlashAlpha }}
        />
      )}

      {/* Stage 1: Hangar Pilot Selection Dock */}
      {hud.phase === 'hangar' && (
        <PilotHangarDock
          selectedPilotId={selectedPilotId}
          playerName={playerName}
          myId={hud.playerId}
          onlineUsers={hud.onlineUsers}
          matches={hud.matches}
          pilotLocks={hud.pilotLocks}
          currentMatch={hud.currentMatch}
          onSelectPilot={handleSelectPilot}
          onNameChange={handleNameChange}
          onOpenMatches={() => {
            void fetchMatches();
            setShowMatchesModal(true);
          }}
          onCreateMatch={handleCreateMatch}
          onStartSolo={handleStartSolo}
          onJoinMatch={handleJoinMatch}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => void handleToggleFullscreen()}
        />
      )}

      {/* Waiting Multiplayer Match Lobby Overlay */}
      {hud.phase === 'hangar' && hud.currentMatch?.status === 'waiting' && (
        <MatchLobbyOverlay
          match={hud.currentMatch}
          myId={hud.playerId}
          isHost={hud.isHost}
          onStartMatch={() => engineRef.current?.startHostedMatch()}
          onLeaveMatch={handleLeaveWaitingLobby}
        />
      )}

      {/* Stage 2 & 3: Active Airport / Space Combat HUD */}
      {(isPlaying || hud.phase === 'destroyed') && (
        <>
          {/* Compact Top Status & Action Bar (decluttered with Menu popover in touch mode) */}
          <header className="pointer-events-none fixed top-0 inset-x-0 z-25 flex items-center justify-between gap-2 px-2.5 sm:px-5 py-2 sm:py-2.5 ow-safe-top ow-safe-x">
            <div className="pointer-events-auto flex items-center gap-2 ow-panel rounded-lg px-2 py-1 sm:px-2.5 sm:py-1.5 text-xs">
              <img
                src={myPilot.portraitUrl}
                alt={playerName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover object-top bg-slate-800 border border-amber-400/80 shrink-0"
              />
              <div className="leading-tight min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-bold text-white text-[11px] sm:text-xs max-w-[82px] sm:max-w-[100px] truncate">
                    {playerName}
                  </span>
                  <span className="font-hud-mono text-[10px] sm:text-[11px] text-amber-300 shrink-0">
                    {hud.score}ن{!touchMode ? ` · ${hud.kills} إسقاط` : ''}
                  </span>
                </div>
                {hud.eliminated ? (
                  <div className="text-[10px] font-display font-bold text-red-300 mt-0.5">
                    أُقصيت · وضع المشاهدة
                  </div>
                ) : touchMode ? (
                  <div className="flex items-center gap-1.5 mt-1">
                    <div className="w-14 h-1.5 rounded-full bg-slate-800 overflow-hidden" title="الهيكل">
                      <div
                        className={`h-full transition-all ${
                          hud.hp > 45 ? 'bg-emerald-400' : hud.hp > 20 ? 'bg-amber-400' : 'bg-red-500'
                        }`}
                        style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
                      />
                    </div>
                    <div className="w-10 h-1.5 rounded-full bg-slate-800 overflow-hidden" title="تيربو">
                      <div
                        className="h-full bg-amber-400 transition-all"
                        style={{ width: `${hud.boostEnergy}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="font-hud-mono text-[11px] text-slate-300">
                    {hud.kills} إسقاط
                  </div>
                )}
              </div>
            </div>

            {/* Flight Telemetry Strip */}
            <div className="ow-panel rounded-lg px-2.5 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 sm:gap-3 text-[11px] sm:text-xs shrink-0">
              <span className={hud.inSpace ? 'text-sky-300 font-bold' : 'text-amber-300 font-bold'}>
                {hud.inSpace ? (touchMode ? 'الفضاء' : 'الفضاء الخارجي') : (touchMode ? 'الأرض' : 'غلاف الأرض')}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-hud-mono text-white">{hud.altitude} م</span>
              <span className="hidden md:inline text-slate-600">·</span>
              <span className="hidden md:inline font-hud-mono text-sky-200">{hud.speedKmh} كم/س</span>
            </div>

            {/* Actions: Full direct toolbar on desktop; single clean Menu + Exit pair on phones/tablets */}
            <div className="pointer-events-auto relative flex items-center gap-1.5 shrink-0">
              {!touchMode ? (
                <>
                  <div
                    className="ow-panel h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-xs text-slate-100"
                    title="نوع المباراة"
                  >
                    {isSoloMatch ? (
                      <span className="text-sky-300 font-display font-bold">فردي</span>
                    ) : (
                      <>
                        {hud.isHost ? (
                          <Crown className="w-3.5 h-3.5 text-amber-300" />
                        ) : (
                          <Swords className="w-3.5 h-3.5 text-amber-300" />
                        )}
                        <span className="font-display font-bold">جماعي</span>
                        <span className="text-slate-300 font-hud-mono">
                          ({hud.currentMatch?.players.length ?? hud.onlineCount}/5)
                        </span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    title="نسخ رابط الموقع"
                    className="ow-panel hover:bg-slate-800 h-9 w-9 rounded-lg flex items-center justify-center text-slate-200"
                    aria-label="نسخ الدعوة"
                  >
                    {copiedInvite ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-sky-300" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowLeaderboard((v) => !v)}
                    className="ow-panel hover:bg-slate-800 h-9 w-9 rounded-lg flex items-center justify-center text-amber-300"
                    aria-label="الترتيب"
                    title="ترتيب الطيارين"
                  >
                    <Trophy className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileMenu(false);
                      setTouchMode(true);
                    }}
                    className="ow-panel hover:bg-slate-800 h-9 w-9 rounded-lg flex items-center justify-center text-slate-300"
                    aria-label="تبديل أزرار اللمس"
                    title="تبديل تحكم الجوال / الكمبيوتر"
                  >
                    <Gamepad2 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleMute()}
                    className="ow-panel hover:bg-slate-800 h-9 w-9 rounded-lg flex items-center justify-center text-slate-200"
                    aria-label="الصوت"
                    title="كتم / تشغيل الصوت"
                  >
                    {hud.muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleToggleFullscreen()}
                    className="ow-panel hover:bg-slate-800 h-8 w-8 sm:h-9 sm:w-9 rounded-lg flex items-center justify-center text-sky-300"
                    aria-label={isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
                    title={isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMobileMenu((v) => !v)}
                    className="ow-panel hover:bg-slate-800 h-8 w-8 sm:h-9 sm:w-9 rounded-lg flex items-center justify-center text-slate-100"
                    aria-label="القائمة"
                    title="القائمة"
                  >
                    {showMobileMenu ? <X className="w-4 h-4 text-amber-300" /> : <Menu className="w-4 h-4" />}
                  </button>
                </>
              )}

              {/* Prominent END MATCH (host/solo) or LEAVE MATCH button */}
              <button
                type="button"
                onClick={handleLeaveOrEndMatch}
                className="h-8 sm:h-9 px-2 sm:px-3 rounded-lg bg-red-600/90 hover:bg-red-500 text-white font-display font-bold text-xs flex items-center gap-1 shadow whitespace-nowrap"
                aria-label={canEndMatch ? 'إنهاء المباراة' : 'مغادرة المباراة'}
              >
                {canEndMatch ? <Square className="w-3 h-3 fill-current" /> : <LogOut className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{canEndMatch ? 'إنهاء المباراة' : 'مغادرة'}</span>
              </button>

              {/* Compact Mobile/Tablet Menu Popover */}
              {touchMode && showMobileMenu && (
                <div className="absolute left-0 top-10 w-48 ow-panel-strong rounded-xl p-1.5 shadow-2xl flex flex-col gap-1 z-30">
                  <button
                    type="button"
                    onClick={() => {
                      void handleToggleFullscreen();
                      setShowMobileMenu(false);
                    }}
                    className="h-9 px-2.5 rounded-lg hover:bg-slate-800 text-sky-300 text-xs font-display font-bold flex items-center gap-2 text-right"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <Maximize2 className="w-4 h-4 shrink-0" />
                    )}
                    <span className="flex-1 truncate">{isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyInvite();
                      setShowMobileMenu(false);
                    }}
                    className="h-9 px-2.5 rounded-lg hover:bg-slate-800 text-slate-100 text-xs font-display font-bold flex items-center gap-2 text-right"
                  >
                    {copiedInvite ? (
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Copy className="w-4 h-4 text-sky-300 shrink-0" />
                    )}
                    <span className="flex-1 truncate">{copiedInvite ? 'تم نسخ الرابط' : 'نسخ رابط الموقع'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileMenu(false);
                      setShowLeaderboard((v) => !v);
                    }}
                    className="h-9 px-2.5 rounded-lg hover:bg-slate-800 text-slate-100 text-xs font-display font-bold flex items-center gap-2 text-right"
                  >
                    <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="flex-1 truncate">الترتيب</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      engineRef.current?.toggleMute();
                      setShowMobileMenu(false);
                    }}
                    className="h-9 px-2.5 rounded-lg hover:bg-slate-800 text-slate-100 text-xs font-display font-bold flex items-center gap-2 text-right"
                  >
                    {hud.muted ? (
                      <VolumeX className="w-4 h-4 text-red-400 shrink-0" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-slate-200 shrink-0" />
                    )}
                    <span className="flex-1 truncate">{hud.muted ? 'تشغيل الصوت' : 'كتم الصوت'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileMenu(false);
                      setTouchMode(false);
                    }}
                    className="h-9 px-2.5 rounded-lg hover:bg-slate-800 text-sky-300 text-xs font-display font-bold flex items-center gap-2 text-right border-t border-slate-700/70 pt-1"
                  >
                    <Gamepad2 className="w-4 h-4 shrink-0" />
                    <span className="flex-1 truncate">وضع الكمبيوتر</span>
                  </button>
                </div>
              )}
            </div>
          </header>

          {/* Rear Threat Alert Button — instant flip to Front Hero Camera to see pursuer & pilot's face! */}
          {hud.phase === 'flight' && hud.rearThreatCount > 0 && hud.cameraMode === 'chase' && (
            <div className="fixed top-13 sm:top-16 left-1/2 -translate-x-1/2 z-25">
              <button
                type="button"
                onClick={() => engineRef.current?.toggleCameraMode()}
                className="px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-lg bg-red-600/95 border border-red-200 text-white font-display font-bold text-[11px] sm:text-xs flex items-center gap-1.5 shadow-xl whitespace-nowrap"
              >
                <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
                <span>
                  {touchMode
                    ? `${hud.rearThreatCount} خلفك — اضغط للمنظور الأمامي`
                    : `تحذير: ${hud.rearThreatCount} طائرة خلفك — اضغط لرؤية الخلف (V)`}
                </span>
              </button>
            </div>
          )}

          {/* Front View Indicator Banner */}
          {hud.phase === 'flight' && hud.cameraMode === 'front' && (
            <div className="pointer-events-none fixed top-13 sm:top-16 left-1/2 -translate-x-1/2 z-20">
              <div className="px-3 py-1 sm:px-3.5 rounded-lg bg-sky-500/90 text-slate-950 font-display font-bold text-[11px] sm:text-xs border border-white/70 shadow-lg whitespace-nowrap">
                {touchMode
                  ? 'منظور أمامي: وجه الطيار'
                  : 'منظور أمامي: وجه الطيار ومن خلفك (اضغط V للعودة)'}
              </div>
            </div>
          )}

          {/* Compact Leaderboard popover */}
          {showLeaderboard && (
            <div className="fixed top-14 left-3 sm:left-5 z-30 w-64 ow-panel-strong rounded-xl p-3 shadow-2xl">
              <div className="flex items-center justify-between mb-2">
                <span className="font-display font-bold text-sm text-white">ترتيب الطيارين</span>
                <span className="font-hud-mono text-[11px] text-amber-300">
                  {isSoloMatch ? 'فردي' : `${hud.currentMatch?.players.length ?? hud.onlineCount}/5`}
                </span>
              </div>
              <div className="space-y-1.5">
                {hud.leaderboard.map((row, idx) => {
                  const p = getPilotById(row.pilotId);
                  return (
                    <div
                      key={row.id}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1 text-xs ${
                        row.isSelf ? 'bg-amber-500/20 border border-amber-400/50' : 'bg-slate-900/70'
                      } ${row.eliminated ? 'opacity-60' : ''}`}
                    >
                      <span className="font-hud-mono w-4 text-slate-400">{idx + 1}</span>
                      <img
                        src={p.portraitUrl}
                        alt={row.name}
                        referrerPolicy="no-referrer"
                        className={`w-6 h-6 rounded-full object-cover object-top bg-slate-800 ${row.eliminated ? 'grayscale' : ''}`}
                      />
                      <span className="flex-1 truncate text-white">
                        {row.name} {row.eliminated ? '· أُقصي' : ''}
                      </span>
                      <span className="font-hud-mono text-amber-300">{row.score}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact Kill Feed (hidden on touch mode to keep phone/tablet viewports uncluttered) */}
          {!touchMode && hud.killFeed.length > 0 && hud.phase === 'flight' && (
            <div className="pointer-events-none fixed top-14 right-3 sm:right-5 z-10 flex flex-col gap-1 items-end max-w-[220px]">
              {hud.killFeed.slice(0, 3).map((kf) => (
                <div
                  key={kf.id}
                  className="bg-[#081020]/75 border border-white/10 rounded px-2 py-0.5 text-[11px] text-slate-200 truncate max-w-full"
                >
                  <span className="text-amber-300 font-bold">{kf.killerName}</span>
                  <span className="mx-1 text-slate-400">←</span>
                  <span className={kf.isDroneVictim ? 'text-slate-300' : 'text-red-300'}>{kf.victimName}</span>
                </div>
              ))}
            </div>
          )}

          {/* Dynamic Center Event Toast */}
          {hud.toast && hud.rearThreatCount === 0 && (
            <div className="pointer-events-none fixed top-24 left-1/2 -translate-x-1/2 z-20">
              <div
                className={`px-4 py-1.5 rounded-lg text-xs sm:text-sm font-display font-bold border shadow-lg whitespace-nowrap ${
                  hud.toast.tone === 'power'
                    ? 'bg-amber-500/95 text-slate-950 border-amber-200'
                    : hud.toast.tone === 'warn'
                    ? 'bg-red-600/90 text-white border-red-300'
                    : 'bg-[#091224]/90 text-white border-sky-400/50'
                }`}
              >
                {hud.toast.text}
              </div>
            </div>
          )}

          {/* Projected 3D Target Brackets & Real Pilot Avatars */}
          {hud.phase === 'flight' && (
            <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
              {hud.projectedTargets.map((t) => {
                if (t.isCrate) {
                  return (
                    <div
                      key={t.id}
                      className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                      style={{ left: `${t.x}px`, top: `${t.y}px` }}
                    >
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-500/85 border-2 border-amber-100 text-slate-950 font-display font-extrabold text-sm flex items-center justify-center shadow-lg rotate-45">
                        <span className="-rotate-45 leading-none">؟</span>
                      </div>
                      <span className="mt-1 font-hud-mono text-[10px] bg-slate-950/85 text-amber-300 px-1 rounded">
                        {t.dist}م
                      </span>
                    </div>
                  );
                }
                const pilot = t.pilotId ? getPilotById(t.pilotId) : null;
                return (
                  <div
                    key={t.id}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                    style={{ left: `${t.x}px`, top: `${t.y}px` }}
                  >
                    <div
                      className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 transition-transform ${
                        t.isLocked
                          ? 'border-red-500 scale-125'
                          : t.isDrone
                          ? 'border-amber-400/80'
                          : 'border-sky-400/90'
                      }`}
                    />
                    <div className="mt-1 flex items-center gap-1 bg-[#060d1b]/90 px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap">
                      {pilot && (
                        <img
                          src={pilot.portraitUrl}
                          alt={t.name}
                          referrerPolicy="no-referrer"
                          className="w-4 h-4 rounded-full object-cover object-top"
                        />
                      )}
                      <span className={t.isLocked ? 'text-red-300 font-bold' : 'text-white'}>{t.name}</span>
                      <span className="font-hud-mono text-slate-400">{t.dist}م</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Upgraded Crisp Circular Aiming Reticle + Recoil Pulse + Hit Marker */}
          {hud.phase === 'flight' && hud.cameraMode === 'chase' && (
            <div className="pointer-events-none fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-15 flex flex-col items-center">
              <div
                className="relative w-16 h-16 flex items-center justify-center transition-transform duration-75"
                style={{
                  transform: `scale(${(hud.aiming ? 1.1 : 1) + hud.firePulse * 0.24})`,
                }}
              >
                <svg viewBox="0 0 64 64" className="w-full h-full">
                  <circle
                    cx="32"
                    cy="32"
                    r={hud.aiming ? '24' : '20'}
                    fill="none"
                    stroke={
                      hud.lockedTargetId
                        ? '#ef4444'
                        : hud.firePulse > 0.35
                        ? '#e0f2fe'
                        : hud.aiming
                        ? '#fbbf24'
                        : '#38bdf8'
                    }
                    strokeWidth={hud.aiming ? '2.5' : hud.firePulse > 0.25 ? '2.4' : '1.6'}
                    strokeDasharray="16 8"
                    opacity={hud.aiming || hud.firePulse > 0.2 ? '0.98' : '0.75'}
                  />
                  <line
                    x1="32"
                    y1={6 - hud.firePulse * 4}
                    x2="32"
                    y2={15 - hud.firePulse * 3}
                    stroke={hud.firePulse > 0.3 ? '#7dd3fc' : '#ffffff'}
                    strokeWidth={hud.firePulse > 0.3 ? '2.4' : '1.8'}
                  />
                  <line
                    x1="32"
                    y1={49 + hud.firePulse * 3}
                    x2="32"
                    y2={58 + hud.firePulse * 4}
                    stroke={hud.firePulse > 0.3 ? '#7dd3fc' : '#ffffff'}
                    strokeWidth={hud.firePulse > 0.3 ? '2.4' : '1.8'}
                  />
                  <line
                    x1={6 - hud.firePulse * 4}
                    y1="32"
                    x2={15 - hud.firePulse * 3}
                    y2="32"
                    stroke={hud.firePulse > 0.3 ? '#7dd3fc' : '#ffffff'}
                    strokeWidth={hud.firePulse > 0.3 ? '2.4' : '1.8'}
                  />
                  <line
                    x1={49 + hud.firePulse * 3}
                    y1="32"
                    x2={58 + hud.firePulse * 4}
                    y2="32"
                    stroke={hud.firePulse > 0.3 ? '#7dd3fc' : '#ffffff'}
                    strokeWidth={hud.firePulse > 0.3 ? '2.4' : '1.8'}
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r={hud.firePulse > 0.25 ? '3.3' : '2.4'}
                    fill={hud.lockedTargetId ? '#ef4444' : hud.firePulse > 0.3 ? '#bae6fd' : '#ffffff'}
                  />
                </svg>
                {hud.hitMarkerAlpha > 0.05 && (
                  <div
                    className="absolute inset-0 flex items-center justify-center text-white font-bold text-xl"
                    style={{ opacity: hud.hitMarkerAlpha }}
                  >
                    ✕
                  </div>
                )}
              </div>
              {hud.lockedTargetName && (
                <div className="mt-1 bg-red-600/95 text-white text-[11px] font-display font-bold px-2.5 py-0.5 rounded">
                  قفل: {hud.lockedTargetName}
                </div>
              )}
            </div>
          )}

          {/* Airport Runway Takeoff Prompt + Camera Preview Button */}
          {hud.phase === 'runway' && (
            <div className="fixed bottom-4 md:bottom-12 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 ow-safe-bottom">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerLaunchToSpace()}
                  className="h-11 md:h-14 px-5 md:px-8 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-display font-extrabold text-sm md:text-lg flex items-center gap-2 shadow-2xl border-2 border-amber-200 whitespace-nowrap"
                >
                  <PlaneTakeoff className="w-5 h-5 md:w-6 md:h-6" />
                  <span>إقلاع إلى الفضاء</span>
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleCameraMode()}
                  className="h-11 md:h-14 px-3 md:px-4 rounded-xl ow-panel-strong hover:bg-slate-800 text-white font-display font-bold text-xs md:text-sm flex items-center gap-1.5 shadow-xl whitespace-nowrap"
                >
                  <Camera className="w-4 h-4 md:w-5 md:h-5 text-sky-300" />
                  <span>{hud.cameraMode === 'front' ? 'خلف' : 'وجه الطيار'}</span>
                </button>
              </div>
              {!touchMode && (
                <div className="text-xs text-slate-200 bg-[#081020]/85 border border-white/10 rounded-lg px-3 py-1">
                  اضغط W أو Space للإقلاع · الأسهم للتوجيه والميل · Space ارتفاع · C نزول · V لوجه الطيار
                </div>
              )}
            </div>
          )}

          {/* Desktop Bottom Flight HUD — dedicated button for EVERY action! */}
          {hud.phase === 'flight' && !touchMode && (
            <div className="fixed bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 ow-panel rounded-xl px-3.5 py-2 shadow-xl max-w-[96vw]">
              {/* Hull & Boost bars */}
              <div className="flex items-center gap-3 pl-2 border-l border-slate-700/80">
                <div className="w-24">
                  <div className="flex items-center justify-between text-[10px] mb-0.5">
                    <span className="text-slate-300 flex items-center gap-0.5">
                      <Shield className="w-3 h-3 text-emerald-400" />
                      الهيكل
                    </span>
                    <span className="font-hud-mono text-white">{hud.hp}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        hud.hp > 45 ? 'bg-emerald-400' : hud.hp > 20 ? 'bg-amber-400' : 'bg-red-500'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
                    />
                  </div>
                </div>

                <div className="w-20">
                  <div className="flex items-center justify-between text-[10px] mb-0.5">
                    <span className="text-slate-300 flex items-center gap-0.5">
                      <Zap className="w-3 h-3 text-amber-400" />
                      تيربو
                    </span>
                    <span className="font-hud-mono text-amber-300">{hud.boostEnergy}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-amber-400 transition-all" style={{ width: `${hud.boostEnergy}%` }} />
                  </div>
                </div>
              </div>

              {/* Action Buttons Row */}
              <button
                type="button"
                onClick={() => engineRef.current?.toggleCameraMode()}
                className={`h-10 px-3 rounded-lg border text-xs font-display font-bold flex items-center gap-1.5 whitespace-nowrap ${
                  hud.cameraMode === 'front'
                    ? 'bg-sky-500 text-slate-950 border-white'
                    : 'bg-slate-800/90 text-white border-slate-600 hover:bg-slate-700'
                }`}
              >
                <Camera className="w-4 h-4" />
                <span>{hud.cameraMode === 'front' ? 'منظور خلفي' : 'أمام (الطيار)'}</span>
                <span className="font-hud-mono text-[10px] opacity-75">V</span>
              </button>

              <button
                type="button"
                onPointerDown={() => engineRef.current?.setTouchFire(true)}
                onPointerUp={() => engineRef.current?.setTouchFire(false)}
                onPointerLeave={() => engineRef.current?.setTouchFire(false)}
                className="h-10 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-display font-bold flex items-center gap-1 whitespace-nowrap"
              >
                <Flame className="w-4 h-4" />
                <span>إطلاق</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.setTouchAim(!hud.aiming)}
                className={`h-10 px-3 rounded-lg border text-xs font-display font-bold flex items-center gap-1 whitespace-nowrap ${
                  hud.aiming
                    ? 'bg-amber-400 text-slate-950 border-white'
                    : 'bg-slate-800/90 text-sky-300 border-slate-600 hover:bg-slate-700'
                }`}
              >
                <Crosshair className="w-4 h-4" />
                <span>تصويب</span>
              </button>

              <button
                type="button"
                onPointerDown={() => engineRef.current?.setTouchBoost(true)}
                onPointerUp={() => engineRef.current?.setTouchBoost(false)}
                onPointerLeave={() => engineRef.current?.setTouchBoost(false)}
                className="h-10 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-display font-bold flex items-center gap-1 whitespace-nowrap"
              >
                <Zap className="w-4 h-4" />
                <span>تيربو</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.triggerItem()}
                disabled={!itemMeta}
                className={`h-10 px-3 rounded-lg border flex items-center gap-1.5 text-xs font-display font-bold whitespace-nowrap ${
                  itemMeta
                    ? 'text-white border-white/70 hover:brightness-110'
                    : 'bg-slate-900/70 text-slate-500 border-slate-700/70'
                }`}
                style={itemMeta ? { backgroundColor: itemMeta.color } : undefined}
              >
                {itemMeta ? (
                  <>
                    <PowerUpIcon type={itemMeta.id} className="w-4 h-4" />
                    <span>{itemMeta.label}</span>
                    <span className="font-hud-mono text-[10px] bg-black/35 px-1 rounded">E</span>
                  </>
                ) : (
                  <span>صندوق ؟</span>
                )}
              </button>

              <button
                type="button"
                onPointerDown={() => engineRef.current?.setTouchClimb(true)}
                onPointerUp={() => engineRef.current?.setTouchClimb(false)}
                onPointerLeave={() => engineRef.current?.setTouchClimb(false)}
                className="h-10 px-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-sky-400/50 text-sky-200 text-xs font-display font-bold flex items-center gap-1 whitespace-nowrap"
                title="ارتفاع بمستوى الطيران (مسطرة / Space)"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span>ارتفاع</span>
                <span className="font-hud-mono text-[10px] opacity-75">Space</span>
              </button>

              <button
                type="button"
                onPointerDown={() => engineRef.current?.setTouchDescend(true)}
                onPointerUp={() => engineRef.current?.setTouchDescend(false)}
                onPointerLeave={() => engineRef.current?.setTouchDescend(false)}
                className="h-10 px-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-display font-bold flex items-center gap-1 whitespace-nowrap"
                title="نزول بمستوى الطيران (C)"
              >
                <ArrowUp className="w-3.5 h-3.5 rotate-180" />
                <span>نزول</span>
                <span className="font-hud-mono text-[10px] opacity-75">C</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.levelOut()}
                className="h-10 px-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs flex items-center gap-1"
                title="تعديل توازن الطائرة (R)"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">توازن</span>
              </button>

              {!hud.inSpace && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerLaunchToSpace()}
                  className="h-10 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs flex items-center gap-1 whitespace-nowrap"
                >
                  <ArrowUp className="w-4 h-4" />
                  <span>للفضاء</span>
                </button>
              )}

              {!hud.pointerLocked && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.requestPointerLock()}
                  className="hidden xl:flex h-10 px-2.5 rounded-lg bg-slate-800/90 border border-amber-400/50 text-amber-300 hover:bg-slate-700 items-center gap-1 text-[11px] whitespace-nowrap"
                >
                  <MousePointerClick className="w-3.5 h-3.5" />
                  <span>إخفاء المؤشر</span>
                </button>
              )}
              <div className="hidden lg:flex w-full justify-center gap-3 pt-1 text-[10px] text-slate-300/90 border-t border-white/10">
                <span><strong className="text-sky-300 font-hud-mono">↑ ↓ ← →</strong> توجيه وميل سلس</span>
                <span><strong className="text-sky-300 font-hud-mono">W / S</strong> سرعة / إبطاء</span>
                <span><strong className="text-sky-300 font-hud-mono">Space / C</strong> ارتفاع / نزول مستوي</span>
                <span><strong className="text-sky-300 font-hud-mono">F / يسار</strong> إطلاق</span>
                <span><strong className="text-sky-300 font-hud-mono">يمين / Q</strong> تصويب</span>
                <span><strong className="text-sky-300 font-hud-mono">R</strong> توازن</span>
              </div>
            </div>
          )}

          {/* Active shield / turbo badges */}
          {hud.phase === 'flight' && (hud.shieldRemaining > 0 || hud.turboRemaining > 0) && (
            <div className="pointer-events-none fixed top-28 left-1/2 -translate-x-1/2 z-15 flex items-center gap-3 text-xs font-hud-mono">
              {hud.shieldRemaining > 0 && (
                <span className="bg-sky-500/90 text-slate-950 font-bold px-2.5 py-0.5 rounded">
                  درع {hud.shieldRemaining}ث
                </span>
              )}
              {hud.turboRemaining > 0 && (
                <span className="bg-amber-400/95 text-slate-950 font-bold px-2.5 py-0.5 rounded">
                  تيربو {hud.turboRemaining}ث
                </span>
              )}
            </div>
          )}

          {/* Mobile & Tablet Touch Controls */}
          {isPlaying && touchMode && (
            <TouchControls
              equippedItem={hud.equippedItem}
              aiming={hud.aiming}
              inSpace={hud.inSpace}
              cameraMode={hud.cameraMode}
              phase={hud.phase === 'runway' ? 'runway' : 'flight'}
              onStick={(x, y) => engineRef.current?.setTouchStick(x, y)}
              onLookDelta={(dx, dy) => engineRef.current?.applyTouchLookDelta(dx, dy)}
              onPinchZoom={(delta) => engineRef.current?.applyPinchZoomDelta(delta)}
              onFire={(active) => engineRef.current?.setTouchFire(active)}
              onAim={(active) => engineRef.current?.setTouchAim(active)}
              onBoost={(active) => engineRef.current?.setTouchBoost(active)}
              onClimb={(active) => engineRef.current?.setTouchClimb(active)}
              onDescend={(active) => engineRef.current?.setTouchDescend(active)}
              onUseItem={() => engineRef.current?.triggerItem()}
              onLaunchSpace={() => engineRef.current?.triggerLaunchToSpace()}
              onToggleCamera={() => engineRef.current?.toggleCameraMode()}
              onLevelOut={() => engineRef.current?.levelOut()}
            />
          )}

          {/* Eliminated Multiplayer Spectate HUD */}
          {hud.phase === 'destroyed' && hud.eliminated && (() => {
            const spectated =
              hud.alivePlayers.find((p) => p.id === hud.spectatingTargetId) ??
              hud.alivePlayers[0] ??
              null;
            const spectatedPilot = spectated ? getPilotById(spectated.pilotId) : null;
            return (
              <>
                <div className="pointer-events-none fixed top-12 sm:top-16 left-1/2 -translate-x-1/2 z-25 ow-safe-x max-w-[92vw]">
                  <div className="px-3 py-1 rounded-full bg-red-600/90 border border-red-300/70 text-white font-display font-bold text-[11px] sm:text-xs flex items-center gap-1.5 shadow-xl whitespace-nowrap">
                    <Eye className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                    <span className="truncate">
                      وضع المشاهدة ({hud.alivePlayers.length} {hud.alivePlayers.length === 1 ? 'صامد' : 'أحياء'})
                    </span>
                  </div>
                </div>

                <div className="fixed bottom-2.5 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 w-[calc(100vw-16px)] max-w-md sm:max-w-xl ow-safe-bottom ow-safe-x">
                  <div className="ow-panel-strong rounded-2xl p-2 sm:p-2.5 border border-sky-400/40 shadow-2xl flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => engineRef.current?.cycleSpectateTarget(-1)}
                        disabled={hud.alivePlayers.length <= 1}
                        className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white flex items-center justify-center shrink-0"
                        aria-label="اللاعب السابق"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>

                      {spectated && spectatedPilot ? (
                        <div className="flex-1 min-w-0 flex items-center gap-2.5 px-1">
                          <img
                            src={spectatedPilot.portraitUrl}
                            alt={spectated.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full object-cover object-top bg-slate-800 border-2 border-sky-400 shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-display font-extrabold text-sm sm:text-base text-white truncate">
                                {spectated.name}
                              </span>
                              <span className="font-hud-mono text-[11px] text-amber-300 shrink-0">
                                {spectated.kills} إسقاط · {spectated.score} ن
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full transition-all ${
                                    spectated.hp > 45
                                      ? 'bg-emerald-400'
                                      : spectated.hp > 20
                                      ? 'bg-amber-400'
                                      : 'bg-red-500'
                                  }`}
                                  style={{
                                    width: `${Math.max(0, Math.min(100, (spectated.hp / Math.max(1, spectated.maxHp)) * 100))}%`,
                                  }}
                                />
                              </div>
                              <span className="font-hud-mono text-[10px] text-slate-300 shrink-0">
                                {spectated.hp}/{spectated.maxHp}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex-1 text-center text-xs sm:text-sm text-amber-200 font-display font-bold py-2">
                          بانتظار إعلان الفائز وتقرير المباراة...
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => engineRef.current?.cycleSpectateTarget(1)}
                        disabled={hud.alivePlayers.length <= 1}
                        className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white flex items-center justify-center shrink-0"
                        aria-label="اللاعب التالي"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>

                      <button
                        type="button"
                        onClick={handleLeaveWaitingLobby}
                        className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl bg-red-600/90 hover:bg-red-500 text-white font-display font-bold text-xs flex items-center gap-1 shrink-0 whitespace-nowrap"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">مغادرة</span>
                      </button>
                    </div>

                    {hud.alivePlayers.length > 1 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-slate-700/60">
                        {hud.alivePlayers.map((pl) => {
                          const pilot = getPilotById(pl.pilotId);
                          const active = spectated?.id === pl.id;
                          return (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() => engineRef.current?.setSpectateTarget(pl.id)}
                              className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-display font-bold shrink-0 border transition-colors ${
                                active
                                  ? 'bg-sky-500/25 border-sky-400 text-white'
                                  : 'bg-slate-900/75 border-slate-700/70 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              <img
                                src={pilot.portraitUrl}
                                alt={pl.name}
                                referrerPolicy="no-referrer"
                                className="w-4 h-4 rounded-full object-cover object-top"
                              />
                              <span className="max-w-[80px] truncate">{pl.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </>
            );
          })()}

          {/* Destroyed / Respawn Overlay (Solo Mode Only) */}
          {hud.phase === 'destroyed' && !hud.eliminated && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4">
              <div className="ow-panel-strong rounded-xl p-6 max-w-sm w-full text-center shadow-2xl">
                {hud.killerInfo?.pilotId && (
                  <img
                    src={getPilotById(hud.killerInfo.pilotId).portraitUrl}
                    alt={hud.killerInfo.name}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-full object-cover object-top mx-auto mb-3 border-2 border-red-500 bg-slate-800"
                  />
                )}
                <h2 className="font-display text-2xl font-extrabold text-red-400 mb-1">
                  أُسقطت طائرتك
                </h2>
                {hud.killerInfo && (
                  <p className="text-sm text-slate-300 mb-4">
                    بواسطة <span className="text-white font-bold">{hud.killerInfo.name}</span>
                  </p>
                )}
                <div className="font-hud-mono text-amber-300 text-lg mb-4">
                  العودة خلال {Math.max(1, hud.respawnTimer)} ثانية
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.respawnNow()}
                    className="w-full h-11 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold"
                  >
                    عودة فورية إلى الفضاء
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveOrEndMatch}
                    className="w-full h-10 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-display font-bold text-sm"
                  >
                    {canEndMatch ? 'إنهاء المباراة وتحرير الطائرات' : 'مغادرة المباراة'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Portrait-to-Landscape Orientation Prompt for phones */}
      {isPortraitMobile && !rotateDismissed && (
        <RotatePrompt onDismiss={() => setRotateDismissed(true)} />
      )}

      {/* Live Matches Browser Modal */}
      <MatchesModal
        open={showMatchesModal}
        matches={hud.matches}
        pilotLocks={hud.pilotLocks}
        onlineUsers={hud.onlineUsers}
        currentMatchId={hud.currentMatch?.id ?? null}
        selectedPilotLocked={selectedPilotLocked}
        freePilotsCount={freePilotsCount}
        onClose={() => setShowMatchesModal(false)}
        onJoinMatch={(matchId) => handleJoinMatch(matchId)}
        onCreateMatch={handleCreateMatch}
        onStartSolo={handleStartSolo}
        onRefresh={() => void fetchMatches()}
      />

      {/* Match Results Modal shown when a match ends and all pilots are freed */}
      <MatchResultsModal
        summary={hud.matchResults}
        myId={hud.playerId}
        onClose={() => engineRef.current?.dismissResults()}
      />
    </div>
  );
}
