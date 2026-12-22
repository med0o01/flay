import { useState } from 'react';
import { Check, Copy, Crown, LogOut, PlaneTakeoff, Users } from 'lucide-react';
import { getPilotById, type MatchSummary } from '../../shared/gameData';

interface Props {
  match: MatchSummary;
  myId: string | null;
  isHost: boolean;
  onStartMatch: () => void;
  onLeaveMatch: () => void;
}

export function MatchLobbyOverlay({
  match,
  myId,
  isHost,
  onStartMatch,
  onLeaveMatch,
}: Props) {
  const [copied, setCopied] = useState(false);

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
    <div className="fixed inset-x-2 bottom-2 sm:inset-x-auto sm:bottom-3 sm:left-3 md:bottom-4 md:left-4 z-30 sm:w-[320px] md:w-[368px] max-w-[calc(100vw-16px)] max-h-[82dvh] overflow-y-auto overscroll-contain ow-scroll ow-panel-strong rounded-2xl p-3 sm:p-4 shadow-2xl border border-amber-400/50 ow-safe-left ow-safe-right sm:pr-4 ow-safe-bottom">
      <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-700/70">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Crown className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="font-display font-extrabold text-sm sm:text-base text-white truncate">
              {isHost ? 'أنت منشئ المباراة' : `مباراة ${match.hostName}`}
            </h2>
          </div>
          <p className="text-[11px] text-emerald-300 mt-0.5 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span>ظاهرة الآن لجميع مستخدمي الموقع</span>
          </p>
        </div>

        <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-hud-mono text-amber-300 shrink-0">
          <Users className="w-3.5 h-3.5 text-sky-400" />
          <span>{match.players.length}/{match.maxPlayers}</span>
        </div>
      </div>

      {/* Joined players list */}
      <div className="mt-2.5 space-y-1.5 max-h-[168px] overflow-y-auto ow-scroll pr-0.5">
        {match.players.map((pl) => {
          const pilot = getPilotById(pl.pilotId);
          const isMe = pl.id === myId;
          return (
            <div
              key={pl.id}
              className={`flex items-center gap-2 rounded-xl px-2 py-1.5 border ${
                isMe
                  ? 'bg-amber-500/15 border-amber-400/60'
                  : 'bg-slate-900/80 border-slate-700/60'
              }`}
            >
              <img
                src={pilot.portraitUrl}
                alt={pl.name}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover object-top bg-slate-800 border border-white/15 shrink-0"
              />
              <div className="flex-1 min-w-0 leading-tight">
                <div className="flex items-center gap-1">
                  <span className="font-display font-bold text-xs text-white truncate">
                    {pl.name}
                  </span>
                  {pl.isHost && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold shrink-0">
                      المنشئ
                    </span>
                  )}
                  {isMe && (
                    <span className="text-[10px] text-sky-300 shrink-0">(أنت)</span>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {pilot.callsign}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-2 text-[10px] text-slate-400 leading-relaxed">
        يمكنك تغيير طيارك من القائمة الجانبية لأي طائرة متاحة قبل بدء المباراة.
      </p>

      {/* Controls */}
      <div className="mt-2.5 flex flex-col gap-1.5">
        {isHost ? (
          <button
            type="button"
            onClick={onStartMatch}
            className="w-full h-10 sm:h-11 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-display font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg transition-all"
          >
            <PlaneTakeoff className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>
              {match.players.length > 1
                ? `إطلاق المباراة (${match.players.length} طيارين)`
                : 'إطلاق المباراة الآن'}
            </span>
          </button>
        ) : (
          <div className="w-full h-10 rounded-xl bg-slate-900/90 border border-sky-400/35 text-sky-200 font-display font-bold text-xs flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
            <span>في انتظار {match.hostName} لبدء المباراة...</span>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="flex-1 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-display font-bold flex items-center justify-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-300" />}
            <span>{copied ? 'تم نسخ الرابط' : 'دعوة لاعبين'}</span>
          </button>
          <button
            type="button"
            onClick={onLeaveMatch}
            className="h-9 px-3 rounded-lg bg-red-600/85 hover:bg-red-500 text-white text-xs font-display font-bold flex items-center gap-1"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>مغادرة</span>
          </button>
        </div>
      </div>
    </div>
  );
}
