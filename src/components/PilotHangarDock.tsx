import { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Eye,
  Lock,
  LogIn,
  Maximize2,
  Minimize2,
  Mouse,
  Plane,
  Swords,
  Users,
  X,
} from 'lucide-react';
import {
  PILOTS,
  type MatchSummary,
  type PilotId,
  type PilotLockInfo,
  type PilotProfile,
} from '../../shared/gameData';

interface Props {
  selectedPilotId: PilotId;
  playerName: string;
  myId: string | null;
  onlineUsers: number;
  matches: MatchSummary[];
  pilotLocks: PilotLockInfo[];
  currentMatch: MatchSummary | null;
  onSelectPilot: (id: PilotId) => void;
  onNameChange: (name: string) => void;
  onOpenMatches: () => void;
  onCreateMatch: () => void;
  onStartSolo: () => void;
  onJoinMatch: (matchId: string) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

function StatBar({ label, value, colorClass }: { label: string; value: number; colorClass: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-300">{label}</span>
        <span className="font-hud-mono text-white font-semibold">{value}</span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${colorClass}`}
          style={{ width: `${Math.max(10, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

export function PilotHangarDock({
  selectedPilotId,
  playerName,
  myId,
  onlineUsers,
  matches,
  pilotLocks,
  currentMatch,
  onSelectPilot,
  onNameChange,
  onOpenMatches,
  onCreateMatch,
  onStartSolo,
  onJoinMatch,
  isFullscreen,
  onToggleFullscreen,
}: Props) {
  const [sheetPilot, setSheetPilot] = useState<PilotProfile | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedPilot = PILOTS.find((p) => p.id === selectedPilotId) ?? PILOTS[0];
  const inWaitingLobby = Boolean(currentMatch && currentMatch.status === 'waiting');

  const getLockForOther = (pilotId: PilotId): PilotLockInfo | undefined =>
    pilotLocks.find((l) => l.pilotId === pilotId && l.playerId !== myId);

  const freePilotsCount = PILOTS.filter((p) => !getLockForOther(p.id)).length;
  const waitingMatches = matches.filter((m) => m.status === 'waiting' && m.id !== currentMatch?.id);
  const selectedLockedByOther = Boolean(getLockForOther(selectedPilotId));

  const handleCopyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <>
      {/* Top-left floating brand header & live matches count (leaves full 3D aircraft stage unobstructed) */}
      <header className="pointer-events-none fixed top-0 left-0 right-[176px] sm:right-[224px] md:right-[264px] lg:right-[306px] z-20 flex flex-col gap-2 px-3 sm:px-5 py-2.5 sm:py-3.5 ow-safe-top ow-safe-left [@media(max-height:500px)]:py-2">
        <div className="flex items-start justify-between gap-2">
          <div className="pointer-events-auto min-w-0">
            <h1 className="font-display text-base sm:text-2xl lg:text-3xl [@media(max-height:500px)]:text-lg font-extrabold tracking-tight text-white drop-shadow truncate">
              أجنحة المدار
            </h1>
            <p className="hidden sm:block [@media(max-height:500px)]:hidden text-xs sm:text-sm text-amber-200/95 truncate">
              {inWaitingLobby
                ? 'في انتظار بدء المباراة — يمكنك تبديل طيارك لأي طائرة متاحة'
                : `اختر طيارك (${freePilotsCount}/${PILOTS.length} طائرات متاحة الآن)`}
            </p>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="ow-panel hover:bg-slate-800 rounded-lg h-8 sm:h-9 w-8 sm:w-9 text-sky-300 flex items-center justify-center"
              aria-label={isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
              title={isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenMatches}
              className={`ow-panel hover:bg-slate-800 rounded-lg h-8 sm:h-9 px-2 sm:px-3 text-[11px] sm:text-xs font-display font-bold flex items-center gap-1.5 ${
                waitingMatches.length > 0 ? 'border-emerald-400/70 text-emerald-200' : 'text-white'
              }`}
            >
              <Swords className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${waitingMatches.length > 0 ? 'text-emerald-400' : 'text-amber-300'}`} />
              <span className="hidden sm:inline [@media(max-height:500px)]:hidden">المباريات</span>
              <span className="font-hud-mono text-amber-300">({matches.length})</span>
            </button>

            <div
              className="ow-panel rounded-lg h-8 sm:h-9 px-2 sm:px-2.5 text-[11px] sm:text-xs text-slate-100 flex items-center gap-1"
              title="المتصلون بالموقع الآن"
            >
              <Users className="w-3.5 h-3.5 text-sky-400" />
              <span className="font-hud-mono">{onlineUsers}</span>
            </div>
          </div>
        </div>

        {/* Live broadcast banner of open matches — instantly visible to ALL users on the website! */}
        {!inWaitingLobby && waitingMatches.length > 0 && (
          <div className="pointer-events-auto flex flex-col gap-1.5 max-w-md">
            {waitingMatches.slice(0, 2).map((m) => {
              const full = m.players.length >= m.maxPlayers;
              return (
                <div
                  key={m.id}
                  className="ow-panel-strong border border-emerald-400/60 rounded-xl px-2.5 py-2 shadow-xl flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <div className="min-w-0 leading-tight">
                      <div className="font-display font-bold text-xs text-white truncate flex items-center gap-1">
                        <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                        <span>مباراة {m.hostName}</span>
                      </div>
                      <div className="text-[10px] text-emerald-300 font-hud-mono">
                        {m.players.length}/{m.maxPlayers} طيارين · مفتوحة الآن
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={full || freePilotsCount === 0}
                    onClick={() => onJoinMatch(m.id)}
                    className="h-8 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-slate-950 font-display font-extrabold text-[11px] flex items-center gap-1 shrink-0 shadow"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{full ? 'مكتملة' : 'انضمام'}</span>
                  </button>
                </div>
              );
            })}
            {waitingMatches.length > 2 && (
              <button
                type="button"
                onClick={onOpenMatches}
                className="self-start text-[11px] text-emerald-300 hover:text-white bg-slate-950/80 border border-emerald-400/35 rounded-lg px-2.5 py-1 font-display font-bold"
              >
                +{waitingMatches.length - 2} مباريات أخرى متاحة — عرض الكل
              </button>
            )}
          </div>
        )}
      </header>

      {/* ALWAYS-VERTICAL PILOT SELECTION RAIL ON RIGHT EDGE */}
      <aside className="hangar-pilot-rail fixed top-2 bottom-2 right-2 sm:top-3 sm:bottom-3 sm:right-3 w-[166px] sm:w-[212px] md:w-[250px] lg:w-[292px] z-25 ow-panel-strong rounded-2xl p-2 sm:p-3 [@media(max-height:500px)]:p-2 shadow-2xl flex flex-col gap-1.5 sm:gap-2.5 [@media(max-height:500px)]:gap-1.5 ow-safe-top ow-safe-bottom ow-safe-right">
        <div className="flex items-center justify-between border-b border-slate-700/70 pb-1">
          <span className="font-display font-bold text-[11px] sm:text-sm lg:text-base [@media(max-height:500px)]:text-xs text-white">
            قائمة الطيارين
          </span>
          <span className="text-[10px] sm:text-[11px] font-hud-mono text-emerald-300">
            متاح {freePilotsCount}/{PILOTS.length}
          </span>
        </div>

        {/* Strictly vertical scrollable column of all 5 pilots */}
        <div className="flex-1 overflow-y-auto space-y-1.5 sm:space-y-2 [@media(max-height:500px)]:space-y-1 pl-0.5 ow-scroll">
          {PILOTS.map((pilot) => {
            const active = pilot.id === selectedPilotId;
            const lockInfo = getLockForOther(pilot.id);
            const occupied = Boolean(lockInfo);
            return (
              <button
                key={pilot.id}
                type="button"
                onClick={() => onSelectPilot(pilot.id)}
                disabled={occupied}
                className={`group relative w-full flex flex-row items-center gap-2 rounded-xl p-1.5 sm:p-2 [@media(max-height:500px)]:p-1 text-right transition-all border ${
                  occupied
                    ? 'opacity-55 cursor-not-allowed bg-slate-950/80 border-red-500/25'
                    : active
                    ? 'bg-slate-800/95 border-amber-400 shadow-lg sm:-translate-x-0.5'
                    : 'bg-slate-900/75 border-slate-700/70 hover:border-slate-500 hover:bg-slate-800/70'
                }`}
              >
                {active && !occupied && (
                  <span
                    className="w-1 h-7 sm:h-9 [@media(max-height:500px)]:h-6 rounded-full absolute right-0.5 top-1/2 -translate-y-1/2"
                    style={{ backgroundColor: pilot.glowColor }}
                  />
                )}

                <div className="relative w-10 h-10 sm:w-12 sm:h-12 lg:w-14 lg:h-14 [@media(max-height:500px)]:w-9 [@media(max-height:500px)]:h-9 shrink-0 rounded-lg overflow-hidden bg-gradient-to-b from-slate-700/80 to-slate-950 border border-white/10 mr-1">
                  <img
                    src={pilot.portraitUrl}
                    alt={pilot.callsign}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover object-top transition-transform duration-300 ${
                      occupied ? 'grayscale' : 'group-hover:scale-105'
                    }`}
                  />
                  {occupied && (
                    <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                      <Lock className="w-4 h-4 text-red-400" />
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-display font-bold text-[11px] sm:text-xs lg:text-sm text-white truncate">
                      {pilot.callsign}
                    </span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0 border border-white/50"
                      style={{ backgroundColor: occupied ? '#ef4444' : pilot.primaryColor }}
                      title={occupied ? 'مستخدم حالياً' : 'لون الطائرة'}
                    />
                  </div>
                  {occupied ? (
                    <div className="text-[10px] text-red-300 truncate mt-0.5 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">
                        {lockInfo?.mode === 'solo' ? 'رحلة فردية' : 'في مباراة'} · {lockInfo?.name}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="hidden sm:block [@media(max-height:500px)]:hidden text-[10px] lg:text-[11px] text-slate-400 truncate mt-0.5">
                        {pilot.title}
                      </div>
                      <div className="hidden md:flex [@media(max-height:500px)]:hidden items-center gap-2 mt-1 text-[10px] font-hud-mono text-slate-300">
                        <span className="text-amber-300">س {pilot.speedStat}</span>
                        <span className="text-sky-300">ر {pilot.agilityStat}</span>
                        <span className="text-emerald-300">د {pilot.armorStat}</span>
                      </div>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom panel: Name + Start Match / Solo (hidden during waiting lobby since MatchLobbyOverlay shows controls) */}
        <div className="border-t border-slate-700/70 pt-2 [@media(max-height:500px)]:pt-1.5 space-y-1.5 [@media(max-height:500px)]:space-y-1">
          <input
            type="text"
            value={playerName}
            maxLength={20}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="اسمك"
            aria-label="اسم اللاعب"
            className="w-full h-8 sm:h-9 [@media(max-height:500px)]:h-7 rounded-lg bg-slate-900 border border-slate-700 px-2.5 text-xs sm:text-sm [@media(max-height:500px)]:text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />

          {!inWaitingLobby && (
            <>
              <button
                type="button"
                disabled={freePilotsCount === 0}
                onClick={onCreateMatch}
                className="w-full h-9 sm:h-11 [@media(max-height:500px)]:h-8 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed active:scale-[0.98] text-slate-950 font-display font-extrabold text-xs sm:text-sm [@media(max-height:500px)]:text-xs flex items-center justify-center gap-1.5 shadow-lg transition-all"
              >
                <Swords className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                <span>
                  {freePilotsCount === 0
                    ? 'كل الطائرات مشغولة'
                    : 'بدء مباراة جماعية'}
                </span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={freePilotsCount === 0}
                  onClick={onStartSolo}
                  className="flex-1 h-8 sm:h-9 [@media(max-height:500px)]:h-7 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed border border-sky-400/40 text-sky-200 font-display font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Plane className="w-3.5 h-3.5" />
                  <span>لعب فردي</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  title="نسخ رابط الموقع لدعوة اللاعبين"
                  className="h-8 sm:h-9 [@media(max-height:500px)]:h-7 px-2 sm:px-2.5 rounded-lg bg-slate-800 border border-slate-700 hover:border-slate-500 text-slate-200 flex items-center gap-1 text-[11px] whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline [@media(max-height:500px)]:hidden">{copied ? 'نُسخ' : 'دعوة'}</span>
                </button>
              </div>

              {selectedLockedByOther && freePilotsCount > 0 && (
                <div className="text-[10px] text-amber-300 text-center">
                  سيتم اختيار طائرة متاحة تلقائياً
                </div>
              )}
            </>
          )}
        </div>
      </aside>

      {/* CREATIVE SELECTED-PILOT HERO SHOWCASE CARD (hidden when inside waiting lobby) */}
      {!inWaitingLobby && (
        <div
          key={selectedPilot.id}
          className="hangar-selected-card hidden sm:flex fixed bottom-3 left-3 sm:bottom-4 sm:left-4 [@media(max-height:500px)]:bottom-2.5 [@media(max-height:500px)]:left-2.5 z-20 w-[235px] md:w-[290px] lg:w-[330px] [@media(max-height:500px)]:w-auto [@media(max-height:500px)]:max-w-[230px] ow-panel-strong rounded-2xl p-2.5 sm:p-3 [@media(max-height:500px)]:p-2 shadow-2xl gap-2.5 sm:gap-3 items-center border ow-safe-left ow-safe-bottom"
          style={{ borderColor: `${selectedPilot.glowColor}55` }}
        >
          <div className="relative w-16 h-20 md:w-22 md:h-26 [@media(max-height:500px)]:w-11 [@media(max-height:500px)]:h-11 shrink-0 rounded-xl overflow-hidden bg-gradient-to-b from-slate-700/80 to-slate-950 border border-white/15 flex items-end justify-center">
            <img
              src={selectedPilot.portraitUrl}
              alt={selectedPilot.callsign}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
            <span
              className="absolute bottom-0 inset-x-0 h-1"
              style={{ backgroundColor: selectedPilot.glowColor }}
            />
          </div>

          <div className="flex-1 min-w-0 space-y-1.5 [@media(max-height:500px)]:space-y-0.5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-extrabold text-sm md:text-base lg:text-lg [@media(max-height:500px)]:text-xs text-white truncate leading-tight">
                  {selectedPilot.callsign}
                </h2>
                <span
                  className="w-3 h-3 [@media(max-height:500px)]:w-2.5 [@media(max-height:500px)]:h-2.5 rounded-full shrink-0 border border-white/60"
                  style={{ backgroundColor: selectedPilot.primaryColor }}
                  title="طلاء الطائرة"
                />
              </div>
              <p className="text-[11px] [@media(max-height:500px)]:text-[10px] text-slate-300 truncate">{selectedPilot.title}</p>
            </div>

            <div className="space-y-1 [@media(max-height:500px)]:hidden">
              <StatBar label="السرعة" value={selectedPilot.speedStat} colorClass="bg-amber-400" />
              <StatBar label="الرشاقة" value={selectedPilot.agilityStat} colorClass="bg-sky-400" />
              <StatBar label="الدرع" value={selectedPilot.armorStat} colorClass="bg-emerald-400" />
            </div>

            <div className="flex items-center justify-between pt-0.5 [@media(max-height:500px)]:hidden">
              <button
                type="button"
                onClick={() => setSheetPilot(selectedPilot)}
                className="text-sky-300 hover:text-white flex items-center gap-1 text-[11px] font-display font-bold"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>ملامح 360°</span>
              </button>
              <span className="hidden md:flex text-[10px] text-slate-400 items-center gap-1">
                <Mouse className="w-3 h-3" />
                بكرة للتقريب
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Optional 360° reference sheet viewer */}
      {sheetPilot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 ow-safe-top ow-safe-bottom ow-safe-x"
          onClick={() => setSheetPilot(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto overscroll-contain ow-scroll ow-panel-strong rounded-xl p-3 sm:p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-display font-bold text-lg text-white">
                  {sheetPilot.callsign} — الملامح الأصلية (360°)
                </h2>
                <p className="text-xs text-slate-400">{sheetPilot.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setSheetPilot(null)}
                className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-lg overflow-hidden bg-white">
              <img
                src={sheetPilot.sheetUrl}
                alt={sheetPilot.callsign}
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-[72vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
