import { useState } from 'react';
import { Check, Copy, DoorOpen, Eye, Maximize2, Minimize2, Mouse, PlaneTakeoff, Users, X } from 'lucide-react';
import { PILOTS, type PilotId, type PilotProfile, type RoomSummary } from '../../shared/gameData';

interface Props {
  selectedPilotId: PilotId;
  playerName: string;
  roomId: string;
  onlineCount: number;
  activeRooms: RoomSummary[];
  onSelectPilot: (id: PilotId) => void;
  onNameChange: (name: string) => void;
  onRoomChange: (roomId: string, title?: string) => void;
  onOpenRooms: () => void;
  onEnterAirport: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  occupiedPilotIds: PilotId[];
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
  roomId,
  onlineCount,
  activeRooms,
  onSelectPilot,
  onNameChange,
  onRoomChange,
  onOpenRooms,
  onEnterAirport,
  isFullscreen,
  onToggleFullscreen,
  occupiedPilotIds,
}: Props) {
  const [sheetPilot, setSheetPilot] = useState<PilotProfile | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedPilot = PILOTS.find((p) => p.id === selectedPilotId) ?? PILOTS[0];

  const handleCopyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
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
      {/* Top-left floating brand header & live room count (leaves full 3D aircraft stage unobstructed) */}
      <header className="pointer-events-none fixed top-0 left-0 right-[176px] sm:right-[224px] md:right-[264px] lg:right-[306px] z-20 flex items-start justify-between gap-2 px-3 sm:px-5 py-2.5 sm:py-3.5 ow-safe-top ow-safe-left [@media(max-height:500px)]:py-2">
        <div className="pointer-events-auto min-w-0">
          <h1 className="font-display text-base sm:text-2xl lg:text-3xl [@media(max-height:500px)]:text-lg font-extrabold tracking-tight text-white drop-shadow truncate">
            أجنحة المدار
          </h1>
          <p className="hidden sm:block [@media(max-height:500px)]:hidden text-xs sm:text-sm text-amber-200/95 truncate">
            اختر طيارك من القائمة الرأسية لمشاهدته داخل طائرته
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
            onClick={onOpenRooms}
            className="ow-panel hover:bg-slate-800 rounded-lg h-8 sm:h-9 px-2 sm:px-3 text-[11px] sm:text-xs font-display font-bold text-white flex items-center gap-1.5"
          >
            <DoorOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
            <span className="hidden sm:inline [@media(max-height:500px)]:hidden">الغرف</span>
            <span className="font-hud-mono text-amber-300">({activeRooms.length})</span>
          </button>

          <div className="ow-panel rounded-lg h-8 sm:h-9 px-2 sm:px-2.5 text-[11px] sm:text-xs text-slate-100 flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-sky-400" />
            <span className="font-hud-mono">{onlineCount}</span>
          </div>
        </div>
      </header>

      {/* ALWAYS-VERTICAL PILOT SELECTION RAIL ON RIGHT EDGE (desktop, tablet, landscape phone & mobile) */}
      <aside className="hangar-pilot-rail fixed top-2 bottom-2 right-2 sm:top-3 sm:bottom-3 sm:right-3 w-[166px] sm:w-[212px] md:w-[250px] lg:w-[292px] z-25 ow-panel-strong rounded-2xl p-2 sm:p-3 [@media(max-height:500px)]:p-2 shadow-2xl flex flex-col gap-1.5 sm:gap-2.5 [@media(max-height:500px)]:gap-1.5 ow-safe-top ow-safe-bottom ow-safe-right">
        <div className="flex items-center justify-between border-b border-slate-700/70 pb-1">
          <span className="font-display font-bold text-[11px] sm:text-sm lg:text-base [@media(max-height:500px)]:text-xs text-white">
            قائمة الطيارين
          </span>
          <span className="text-[10px] sm:text-[11px] font-hud-mono text-amber-300">
            {PILOTS.findIndex((p) => p.id === selectedPilotId) + 1}/{PILOTS.length}
          </span>
        </div>

        {/* Strictly vertical scrollable column of all 5 pilots */}
        <div className="flex-1 overflow-y-auto space-y-1.5 sm:space-y-2 [@media(max-height:500px)]:space-y-1 pl-0.5 ow-scroll">
          {PILOTS.map((pilot) => {
            const active = pilot.id === selectedPilotId;
            const occupied = occupiedPilotIds.includes(pilot.id) && !active;
            return (
              <button
                key={pilot.id}
                type="button"
                onClick={() => onSelectPilot(pilot.id)}
                disabled={occupied}
                className={`group relative w-full flex flex-row items-center gap-2 rounded-xl p-1.5 sm:p-2 [@media(max-height:500px)]:p-1 text-right transition-all border ${
                  occupied
                    ? 'opacity-45 cursor-not-allowed bg-slate-950/70 border-slate-800'
                    :
                  active
                    ? 'bg-slate-800/95 border-amber-400 shadow-lg sm:-translate-x-0.5'
                    : 'bg-slate-900/75 border-slate-700/70 hover:border-slate-500 hover:bg-slate-800/70'
                }`}
              >
                {active && (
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
                    className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-display font-bold text-[11px] sm:text-xs lg:text-sm text-white truncate">
                      {pilot.callsign}
                    </span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0 border border-white/50"
                      style={{ backgroundColor: pilot.primaryColor }}
                      title="لون الطائرة"
                    />
                  </div>
                  <div className="hidden sm:block [@media(max-height:500px)]:hidden text-[10px] lg:text-[11px] text-slate-400 truncate mt-0.5">
                    {pilot.title}
                  </div>
                  <div className="hidden md:flex [@media(max-height:500px)]:hidden items-center gap-2 mt-1 text-[10px] font-hud-mono text-slate-300">
                    <span className="text-amber-300">س {pilot.speedStat}</span>
                    <span className="text-sky-300">ر {pilot.agilityStat}</span>
                    <span className="text-emerald-300">د {pilot.armorStat}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Name + Room + Launch CTA anchored at bottom of the vertical column */}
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

          <div className="flex items-center gap-1.5">
            <div
              className="flex-1 min-w-0 h-8 sm:h-9 [@media(max-height:500px)]:h-7 rounded-lg bg-slate-900 border border-slate-700 px-2 flex items-center justify-center text-xs sm:text-sm text-amber-300"
              title="الغرفة الوحيدة"
            >
              الميدان الرئيسي
            </div>
            <button
              type="button"
              onClick={handleCopyLink}
              title="نسخ رابط الدعوة للأصدقاء"
              className="h-8 sm:h-9 [@media(max-height:500px)]:h-7 px-2 sm:px-2.5 rounded-lg bg-slate-800 border border-slate-700 hover:border-slate-500 text-slate-200 flex items-center gap-1 text-[11px] whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline [@media(max-height:500px)]:hidden">{copied ? 'نُسخ' : 'دعوة'}</span>
            </button>
          </div>

          {activeRooms.length > 0 && (
            <div className="hidden sm:flex [@media(max-height:500px)]:hidden items-center gap-1 overflow-x-auto pb-0.5 ow-scroll text-[10px]">
              {activeRooms.slice(0, 3).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onRoomChange(r.id, r.title)}
                  className={`px-2 py-0.5 rounded border whitespace-nowrap ${
                    r.id === roomId
                      ? 'border-amber-400/80 text-amber-300 bg-amber-500/15'
                      : 'border-slate-700 text-slate-300 hover:border-slate-500 bg-slate-900/70'
                  }`}
                >
                  {r.title} ({r.players})
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={onEnterAirport}
            className="w-full h-9 sm:h-11 [@media(max-height:500px)]:h-8 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-display font-extrabold text-xs sm:text-sm [@media(max-height:500px)]:text-xs flex items-center justify-center gap-1.5 shadow-lg transition-all"
          >
            <PlaneTakeoff className="w-4 h-4 sm:w-5 sm:h-5 [@media(max-height:500px)]:w-4 [@media(max-height:500px)]:h-4" />
            <span>انطلق للمطار</span>
          </button>
        </div>
      </aside>

      {/* CREATIVE SELECTED-PILOT HERO SHOWCASE CARD (bottom-left of open 3D stage; sleek compact pill on short landscape phones) */}
      <div
        key={selectedPilot.id}
        className="hidden sm:flex fixed bottom-3 left-3 sm:bottom-4 sm:left-4 [@media(max-height:500px)]:bottom-2.5 [@media(max-height:500px)]:left-2.5 z-20 w-[235px] md:w-[290px] lg:w-[330px] [@media(max-height:500px)]:w-auto [@media(max-height:500px)]:max-w-[230px] ow-panel-strong rounded-2xl p-2.5 sm:p-3 [@media(max-height:500px)]:p-2 shadow-2xl gap-2.5 sm:gap-3 items-center border ow-safe-left ow-safe-bottom"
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

      {/* Optional 360° reference sheet viewer showing exact attached turnaround artwork */}
      {sheetPilot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setSheetPilot(null)}
        >
          <div
            className="w-full max-w-4xl ow-panel-strong rounded-xl p-4 shadow-2xl"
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
