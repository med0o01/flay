import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  ListOrdered,
  Package,
  ScrollText,
  Skull,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { getPilotById, type MatchResultSummary } from '../../shared/gameData';

interface Props {
  summary: MatchResultSummary | null;
  myId: string | null;
  onClose: () => void;
}

type ReportTab = 'ranking' | 'events';

function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getEndedReasonLabel(reason: MatchResultSummary['endedReason']): string {
  switch (reason) {
    case 'last_standing':
      return 'آخر طيار صامد في المعركة';
    case 'host_ended':
      return 'أنهى المنشئ المباراة';
    case 'solo_ended':
      return 'انتهت الرحلة الفردية';
    default:
      return 'اكتملت الجولة';
  }
}

function getWeaponLabel(weapon: MatchResultSummary['events'][number]['weapon']): string {
  switch (weapon) {
    case 'homing_rocket':
      return 'صاروخ موجّه';
    case 'triple_rocket':
      return 'ثلاثي';
    case 'emp_mine':
      return 'لغم';
    default:
      return 'مدفع';
  }
}

export function MatchResultsModal({ summary, myId, onClose }: Props) {
  const [activeTab, setActiveTab] = useState<ReportTab>('ranking');

  useEffect(() => {
    setActiveTab('ranking');
  }, [summary?.matchId]);

  if (!summary) return null;

  const winnerRow =
    (summary.winnerId ? summary.results.find((r) => r.id === summary.winnerId) : null) ??
    summary.results[0] ??
    null;
  const winnerPilot = summary.winnerPilotId
    ? getPilotById(summary.winnerPilotId)
    : winnerRow
    ? getPilotById(winnerRow.pilotId)
    : null;
  const isWinnerMe = Boolean(summary.winnerId && summary.winnerId === myId);
  const isLastStanding = summary.endedReason === 'last_standing';
  const hasEvents = summary.events.length > 0;

  const titleText =
    summary.mode === 'solo'
      ? 'انتهت الرحلة الفردية'
      : isLastStanding && isWinnerMe
      ? 'مبروك! فزت بالكأس'
      : isLastStanding
      ? 'نتيجة الجولة'
      : 'انتهت المباراة';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-[2px] p-2 sm:p-4 ow-safe-top ow-safe-bottom ow-safe-x"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="تقرير المباراة"
    >
      <div
        className="results-modal-card w-full max-w-xl sm:max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden ow-panel-strong rounded-2xl shadow-2xl border border-amber-400/50"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Sticky Header: adapts cleanly to short mobile landscape */}
        <div className="results-modal-header shrink-0 relative bg-gradient-to-b from-amber-500/18 via-amber-500/5 to-transparent border-b border-slate-700/60 px-3.5 py-3 sm:px-5 sm:py-4">
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق التقرير"
            className="absolute top-2.5 left-2.5 sm:top-3.5 sm:left-3.5 w-8 h-8 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/70 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="results-hero-row flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-4 pl-8 sm:pl-9 pr-1">
            {/* Trophy Emblem */}
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="relative w-11 h-11 sm:w-13 sm:h-13 rounded-xl bg-amber-500/20 border border-amber-300/80 flex items-center justify-center shadow-[0_0_20px_rgba(251,191,36,0.28)]">
                <Trophy className="w-6 h-6 sm:w-7 sm:h-7 text-amber-300" />
                {isLastStanding && (
                  <Crown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-200 absolute -top-1.5 -right-1.5 rotate-12" />
                )}
              </div>
              <div className="text-right">
                <h2 className="font-display font-extrabold text-lg sm:text-xl text-white leading-tight">
                  {titleText}
                </h2>
                <p className="text-[11px] sm:text-xs text-amber-200/85 font-display leading-snug">
                  {getEndedReasonLabel(summary.endedReason)}
                </p>
              </div>
            </div>

            {/* Compact Winner Badge */}
            {winnerRow && winnerPilot && summary.mode === 'multi' && (
              <div className="flex items-center gap-2 rounded-xl bg-slate-950/75 border border-amber-400/45 px-2.5 py-1.5 max-w-full sm:mr-auto">
                <img
                  src={winnerPilot.portraitUrl}
                  alt={winnerRow.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover object-top bg-slate-800 border border-amber-300 shrink-0"
                />
                <div className="text-right min-w-0">
                  <div className="text-[10px] text-amber-300 font-display font-bold flex items-center gap-1 leading-none">
                    <Crown className="w-3 h-3 shrink-0" />
                    <span>بطل الجولة</span>
                  </div>
                  <div className="font-display font-bold text-xs sm:text-sm text-white truncate max-w-[160px] sm:max-w-[190px] mt-0.5">
                    {winnerRow.name} {winnerRow.id === myId ? '(أنت)' : ''}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Slim KPI Bar */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2 mt-2.5">
            <div className="rounded-lg bg-slate-950/60 border border-slate-700/60 px-2 py-1.5 flex items-center justify-center gap-1.5 text-[11px]">
              <Clock className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span className="font-hud-mono font-bold text-white">
                {formatDuration(summary.durationSeconds)}
              </span>
              <span className="text-[10px] text-slate-400 hidden sm:inline">المدة</span>
            </div>

            <div className="rounded-lg bg-slate-950/60 border border-slate-700/60 px-2 py-1.5 flex items-center justify-center gap-1.5 text-[11px]">
              <Users className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span className="font-hud-mono font-bold text-white">
                {summary.totalPlayers}
              </span>
              <span className="text-[10px] text-slate-400">طيارون</span>
            </div>

            <div className="rounded-lg bg-slate-950/60 border border-slate-700/60 px-2 py-1.5 flex items-center justify-center gap-1.5 text-[11px]">
              <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="font-hud-mono font-bold text-white">
                {summary.totalEliminations}
              </span>
              <span className="text-[10px] text-slate-400">إسقاط</span>
            </div>
          </div>

          {/* Segmented Tabs to keep mobile results ultra-clean */}
          {hasEvents && (
            <div className="grid grid-cols-2 gap-1 mt-2.5 bg-slate-950/70 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('ranking')}
                className={`h-8 rounded-lg text-xs font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  activeTab === 'ranking'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5" />
                <span>الترتيب ({summary.results.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('events')}
                className={`h-8 rounded-lg text-xs font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  activeTab === 'events'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span>الأحداث ({summary.events.length})</span>
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Report Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain ow-scroll px-3 py-2.5 sm:px-5 sm:py-3">
          {activeTab === 'ranking' ? (
            <div className="space-y-2 text-right">
              {summary.results.map((pl, idx) => {
                const pilot = getPilotById(pl.pilotId);
                const isMe = pl.id === myId;
                const isChampion = summary.winnerId
                  ? pl.id === summary.winnerId
                  : idx === 0 && summary.mode === 'multi';
                return (
                  <div
                    key={`${pl.id}_${idx}`}
                    className={`rounded-xl px-2.5 py-2 sm:px-3 sm:py-2.5 border ${
                      isChampion
                        ? 'bg-amber-500/12 border-amber-400/65'
                        : isMe
                        ? 'bg-sky-500/10 border-sky-400/45'
                        : 'bg-slate-900/75 border-slate-700/55'
                    }`}
                  >
                    <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                      {/* Rank */}
                      <div className="w-6 flex items-center justify-center shrink-0">
                        {isChampion ? (
                          <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
                        ) : (
                          <span className="font-hud-mono font-bold text-xs sm:text-sm text-slate-300">
                            {idx + 1}
                          </span>
                        )}
                      </div>

                      {/* Avatar */}
                      <img
                        src={pilot.portraitUrl}
                        alt={pl.name}
                        referrerPolicy="no-referrer"
                        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover object-top bg-slate-800 border shrink-0 ${
                          isChampion ? 'border-amber-300' : 'border-white/20'
                        }`}
                      />

                      {/* Name + Status + Stats */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-display font-bold text-xs sm:text-sm text-white truncate">
                              {pl.name}
                            </span>
                            {isMe && (
                              <span className="text-[10px] text-sky-300 font-display shrink-0">
                                (أنت)
                              </span>
                            )}
                            {summary.mode === 'multi' && (
                              <span
                                className={`text-[9px] sm:text-[10px] font-display font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                  isChampion
                                    ? 'bg-amber-400 text-slate-950'
                                    : pl.eliminated
                                    ? 'bg-red-500/20 text-red-300'
                                    : 'bg-emerald-500/20 text-emerald-300'
                                }`}
                              >
                                {isChampion ? 'الفائز' : pl.eliminated ? 'أُقصي' : 'صامد'}
                              </span>
                            )}
                          </div>

                          <div className="font-hud-mono font-bold text-amber-300 text-xs sm:text-sm shrink-0">
                            {pl.score} ن
                          </div>
                        </div>

                        {/* Clean non-wrapping compact metrics line */}
                        <div className="flex items-center justify-between gap-2 mt-1 text-[10px] sm:text-[11px]">
                          <span className="text-slate-400 truncate min-w-0">
                            {pl.eliminated && pl.eliminatedByName
                              ? `بواسطة: ${pl.eliminatedByName}`
                              : pilot.callsign}
                          </span>

                          <div className="flex items-center gap-2 sm:gap-3 font-hud-mono text-slate-200 shrink-0">
                            <span className="flex items-center gap-0.5" title="الإسقاطات">
                              <Skull className="w-3 h-3 text-red-400" />
                              {pl.kills}
                            </span>
                            <span className="flex items-center gap-0.5 text-amber-200" title="الصناديق">
                              <Package className="w-3 h-3 text-amber-400" />
                              {pl.cratesCollected}
                            </span>
                            <span className="text-sky-200" title="مدة الصمود">
                              {formatDuration(pl.survivedSeconds)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5 text-right">
              {summary.events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/75 border border-slate-800 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 truncate">
                    <span className="text-amber-300 font-bold">{ev.killerName}</span>
                    <span className="mx-1.5 text-slate-500">←</span>
                    <span className={ev.isDroneVictim ? 'text-slate-300' : 'text-red-300 font-medium'}>
                      {ev.victimName}
                    </span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-950/80 border border-slate-700/70 text-slate-300 font-display shrink-0">
                    {getWeaponLabel(ev.weapon)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Compact Footer */}
        <div className="shrink-0 border-t border-slate-800 bg-slate-950/60 px-3 py-2.5 sm:px-5 sm:py-3 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="text-[10px] sm:text-[11px] text-emerald-300 flex items-center gap-1.5 text-center sm:text-right">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>تم تحرير جميع الطائرات للحظيرة</span>
          </p>

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto sm:min-w-[190px] h-10 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 font-display font-extrabold text-sm shadow-lg"
          >
            العودة لحظيرة الطيارين
          </button>
        </div>
      </div>
    </div>
  );
}
