import { useRef, useState } from 'react';
import { ArrowUp, Camera, Crosshair, Flame, RotateCw, Zap } from 'lucide-react';
import { POWER_UPS, type CameraViewMode, type PowerUpType } from '../../shared/gameData';
import { PowerUpIcon } from './PowerUpIcon';

interface Props {
  equippedItem: PowerUpType | null;
  aiming: boolean;
  inSpace: boolean;
  cameraMode: CameraViewMode;
  phase: 'runway' | 'flight';
  onStick: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onFire: (active: boolean) => void;
  onAim: (active: boolean) => void;
  onBoost: (active: boolean) => void;
  onClimb: (active: boolean) => void;
  onDescend: (active: boolean) => void;
  onUseItem: () => void;
  onLaunchSpace: () => void;
  onToggleCamera: () => void;
  onLevelOut: () => void;
}

export function TouchControls({
  equippedItem,
  aiming,
  inSpace,
  cameraMode,
  phase,
  onStick,
  onLookDelta,
  onFire,
  onAim,
  onBoost,
  onClimb,
  onDescend,
  onUseItem,
  onLaunchSpace,
  onToggleCamera,
  onLevelOut,
}: Props) {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const lastLookRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [firing, setFiring] = useState(false);

  const updateStickFromEvent = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    onStick(dx / maxR, dy / maxR);
  };

  const resetStick = () => {
    stickPointerId.current = null;
    setKnob({ x: 0, y: 0 });
    onStick(0, 0);
  };

  const itemMeta = equippedItem ? POWER_UPS[equippedItem] : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Upper drag-to-aim area for effortless touch steering */}
      {phase === 'flight' && (
        <div
          className="pointer-events-auto absolute inset-x-0 top-14 bottom-44 touch-joystick-zone"
          onPointerDown={(e) => {
            if (lookPointerId.current !== null) return;
            lookPointerId.current = e.pointerId;
            lastLookRef.current = { x: e.clientX, y: e.clientY };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (lookPointerId.current !== e.pointerId) return;
            const dx = e.clientX - lastLookRef.current.x;
            const dy = e.clientY - lastLookRef.current.y;
            lastLookRef.current = { x: e.clientX, y: e.clientY };
            onLookDelta(dx, dy);
          }}
          onPointerUp={(e) => {
            if (lookPointerId.current === e.pointerId) lookPointerId.current = null;
          }}
          onPointerCancel={() => {
            lookPointerId.current = null;
          }}
        />
      )}

      {/* Left-hand Virtual Flight Stick + Altitude + Camera buttons */}
      <div className="pointer-events-auto fixed bottom-5 left-4 sm:bottom-8 sm:left-7 flex flex-col items-center gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onClimb(true);
            }}
            onPointerUp={() => onClimb(false)}
            onPointerCancel={() => onClimb(false)}
            className="touch-joystick-zone h-10 px-2.5 rounded-full bg-slate-900/90 border border-sky-400/60 text-sky-200 text-[11px] font-display font-bold flex items-center gap-0.5 shadow-md active:scale-90"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>ارتفاع</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onDescend(true);
            }}
            onPointerUp={() => onDescend(false)}
            onPointerCancel={() => onDescend(false)}
            className="touch-joystick-zone h-10 px-2.5 rounded-full bg-slate-900/90 border border-slate-500/70 text-slate-200 text-[11px] font-display font-bold flex items-center gap-0.5 shadow-md active:scale-90"
          >
            <ArrowUp className="w-3.5 h-3.5 rotate-180" />
            <span>نزول</span>
          </button>

          <button
            type="button"
            onClick={onToggleCamera}
            className={`touch-joystick-zone h-10 px-2.5 rounded-full border text-[11px] font-display font-bold flex items-center gap-1 shadow-md ${
              cameraMode === 'front'
                ? 'bg-sky-400 text-slate-950 border-white'
                : 'bg-[#081224]/85 text-white border-white/25'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onLevelOut}
            className="touch-joystick-zone h-10 w-10 rounded-full bg-[#081224]/85 text-slate-200 border border-white/25 flex items-center justify-center shadow-md"
            aria-label="توازن"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div
          ref={stickRef}
          className="touch-joystick-zone relative w-28 h-28 sm:w-32 sm:h-32 rounded-full border-2 border-white/25 bg-[#07101f]/75 flex items-center justify-center shadow-lg"
          onPointerDown={(e) => {
            stickPointerId.current = e.pointerId;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            updateStickFromEvent(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (stickPointerId.current !== e.pointerId) return;
            updateStickFromEvent(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (stickPointerId.current === e.pointerId) resetStick();
          }}
          onPointerCancel={resetStick}
        >
          <div className="w-20 h-20 rounded-full border border-white/10" />
          <div
            className="absolute w-12 h-12 rounded-full bg-amber-400/95 border-2 border-white/80 shadow-md"
            style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
          />
        </div>
        <span className="text-[11px] font-medium text-slate-200/80">توجيه</span>
      </div>

      {/* Right-hand Ergonomic Combat Cluster */}
      <div className="pointer-events-auto fixed bottom-5 right-4 sm:bottom-8 sm:right-7 flex flex-col items-end gap-2.5">
        <div className="flex items-center gap-2">
          {!inSpace && (
            <button
              type="button"
              onClick={onLaunchSpace}
              className="touch-joystick-zone h-12 px-3.5 rounded-full bg-sky-500/95 text-slate-950 font-display font-bold text-xs flex items-center gap-1 shadow-lg active:scale-95"
            >
              <ArrowUp className="w-4 h-4" />
              <span>للفضاء</span>
            </button>
          )}

          {itemMeta && (
            <button
              type="button"
              onClick={onUseItem}
              className="touch-joystick-zone w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-white/80 text-white flex flex-col items-center justify-center shadow-lg active:scale-90"
              style={{ backgroundColor: itemMeta.color }}
              aria-label={itemMeta.label}
            >
              <PowerUpIcon type={itemMeta.id} className="w-6 h-6" />
              <span className="text-[10px] font-bold leading-none mt-0.5">{itemMeta.shortLabel}</span>
            </button>
          )}
        </div>

        <div className="flex items-end gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onBoost(true);
            }}
            onPointerUp={() => onBoost(false)}
            onPointerCancel={() => onBoost(false)}
            className="touch-joystick-zone w-14 h-14 rounded-full bg-amber-500/95 text-slate-950 border border-amber-200/80 flex flex-col items-center justify-center shadow-lg active:scale-90"
            aria-label="تيربو"
          >
            <Zap className="w-5 h-5" />
            <span className="text-[10px] font-bold">تيربو</span>
          </button>

          <button
            type="button"
            onClick={() => onAim(!aiming)}
            className={`touch-joystick-zone w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center shadow-lg active:scale-90 ${
              aiming
                ? 'bg-red-500 text-white border-white'
                : 'bg-[#0a1324]/90 text-sky-300 border-sky-400/60'
            }`}
            aria-label="تصويب"
          >
            <Crosshair className="w-5 h-5" />
            <span className="text-[10px] font-bold">تصويب</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              setFiring(true);
              onFire(true);
            }}
            onPointerUp={() => {
              setFiring(false);
              onFire(false);
            }}
            onPointerCancel={() => {
              setFiring(false);
              onFire(false);
            }}
            className={`touch-joystick-zone w-20 h-20 sm:w-22 sm:h-22 rounded-full border-2 border-white/85 flex flex-col items-center justify-center shadow-xl transition-transform ${
              firing ? 'bg-red-500 scale-90' : 'bg-red-600/95'
            } text-white`}
            aria-label="إطلاق"
          >
            <Flame className="w-7 h-7" />
            <span className="text-xs font-display font-bold">إطلاق</span>
          </button>
        </div>
      </div>
    </div>
  );
}
