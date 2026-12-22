import { Copy, Check, Crown, LogIn, Plane, Plus, RefreshCw, Swords, Users, X } from 'lucide-react';
import { useState } from 'react';
import { PILOTS, getPilotById, type MatchSummary, type PilotLockInfo } from '../../shared/gameData';

interface Props {
  open: boolean;
  matches: MatchSummary[];
  pilotLocks: PilotLockInfo[];
  onlineUsers: number;
  currentMatchId: string | null;
  selectedPilotLocked: boolean;
  freePilotsCount: number;
  onClose: () => void;
  onJoinMatch: (matchId: string) => void;
  onCreateMatch: () => void;
  onStartSolo: () => void;
  onRefresh: () => void;
}

export function MatchesModal({
  open,
  matches,
  pilotLocks,
  onlineUsers,
  currentMatchId,
  selectedPilotLocked,
  freePilotsCount,
  onClose,
  onJoinMatch,
  onCreateMatch,
  onStartSolo,
  onRefresh,
}: Props) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const waitingMatches = matches.filter((m) => m.status === 'waiting');
  const activeMatches = matches.filter((m) => m.status === 'active');

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 ow-safe-top ow-safe-bottom ow-safe-x"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl ow-panel-strong rounded-2xl p-3 sm:p-5 shadow-2xl max-h-[92dvh] flex flex-col border border-slate-700/80"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-700/80">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-lg sm:text-xl text-white flex items-center gap-2">
              <Swords className="w-5 h-5 text-amber-400 shrink-0" />
              <span>المباريات المباشرة</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
              <span>متصل بالموقع: <strong className="font-hud-mono text-sky-300">{onlineUsers}</strong></span>
              <span>·</span>
              <span>طائرات متاحة: <strong className="font-hud-mono text-emerald-300">{freePilotsCount}/{PILOTS.length}</strong></span>
              {pilotLocks.length > 0 && (
                <>
                  <span>·</span>
                  <span>قيد الاستخدام: <strong className="font-hud-mono text-amber-300">{pilotLocks.length}</strong></span>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 text-xs"
              title="نسخ رابط الموقع لدعوة اللاعبين"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-sky-300" />}
              <span className="hidden sm:inline">{copied ? 'تم النسخ' : 'دعوة'}</span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 text-xs"
              title="تحديث المباريات"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-white"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Action Strip */}
        {!currentMatchId && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={freePilotsCount === 0}
              onClick={() => {
                onCreateMatch();
                onClose();
              }}
              className="flex-1 min-w-[160px] h-10 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-display font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow"
            >
              <Plus className="w-4 h-4" />
              <span>بدء مباراة جماعية</span>
            </button>
            <button
              type="button"
              disabled={freePilotsCount === 0}
              onClick={() => {
                onStartSolo();
                onClose();
              }}
              className="flex-1 min-w-[140px] h-10 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed border border-sky-400/40 text-sky-200 font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5"
            >
              <Plane className="w-4 h-4" />
              <span>لعب فردي</span>
            </button>
          </div>
        )}

        {selectedPilotLocked && freePilotsCount > 0 && !currentMatchId && (
          <div className="mt-2 rounded-lg bg-amber-500/10 border border-amber-400/40 px-3 py-1.5 text-[11px] text-amber-200">
            الطائرة المختارة مستخدمة حالياً — سيتم اختيار طائرة متاحة تلقائياً عند الانضمام أو البدء.
          </div>
        )}

        {/* Matches List */}
        <div className="mt-3 flex-1 min-h-0 overflow-y-auto overscroll-contain ow-scroll space-y-2 pr-0.5">
          {matches.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="text-sm text-slate-300 font-display font-bold">
                لا توجد مباريات جماعية مفتوحة الآن
              </div>
              <p className="text-xs text-slate-400">
                اضغط «بدء مباراة جماعية» لتظهر فوراً لكل مستخدمي الموقع حتى ينضموا إليك (بحد أقصى 5 طيارين).
              </p>
            </div>
          ) : (
            <>
              {waitingMatches.map((m) => {
                const isMine = m.id === currentMatchId;
                const full = m.players.length >= m.maxPlayers;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-xl p-3 border ${
                      isMine
                        ? 'bg-amber-500/15 border-amber-400/70'
                        : 'bg-slate-900/90 border-emerald-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="flex -space-x-2 space-x-reverse shrink-0">
                        {m.players.map((pl) => (
                          <img
                            key={pl.id}
                            src={getPilotById(pl.pilotId).portraitUrl}
                            alt={pl.name}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover object-top bg-slate-800 border-2 border-slate-900"
                          />
                        ))}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display font-bold text-sm text-white truncate flex items-center gap-1">
                            <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>مباراة {m.hostName}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-bold shrink-0">
                            بانتظار اللاعبين
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5 truncate">
                          <span className="flex items-center gap-1 text-sky-300 shrink-0">
                            <Users className="w-3 h-3" />
                            <span className="font-hud-mono">{m.players.length}/{m.maxPlayers}</span>
                          </span>
                          <span>·</span>
                          <span className="truncate">{m.players.map((p) => p.name).join('، ')}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isMine || full || freePilotsCount === 0}
                      onClick={() => {
                        onJoinMatch(m.id);
                        onClose();
                      }}
                      className={`h-9 px-4 rounded-lg font-display font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        isMine
                          ? 'bg-emerald-500 text-slate-950 cursor-default'
                          : full || freePilotsCount === 0
                          ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      }`}
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>
                        {isMine ? 'أنت بداخلها' : full ? 'مكتملة' : 'انضمام'}
                      </span>
                    </button>
                  </div>
                );
              })}

              {activeMatches.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-xl p-3 border bg-slate-950/80 border-slate-700/70 opacity-85"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex -space-x-2 space-x-reverse shrink-0">
                      {m.players.map((pl) => (
                        <img
                          key={pl.id}
                          src={getPilotById(pl.pilotId).portraitUrl}
                          alt={pl.name}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover object-top bg-slate-800 border-2 border-slate-950 grayscale-[35%]"
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-slate-200 truncate">
                          مباراة {m.hostName}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/35 text-[10px] font-bold shrink-0">
                          جارية الآن
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5 truncate">
                        <span className="font-hud-mono text-slate-300">{m.players.length}/{m.maxPlayers}</span>
                        <span>·</span>
                        <span className="truncate">{m.players.map((p) => p.name).join('، ')}</span>
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-500 font-display px-2 shrink-0">
                    لا يمكن الانضمام
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
