import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, Crosshair, Flame, RotateCw, Zap } from 'lucide-react';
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
  onPinchZoom: (delta: number) => void;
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
  onPinchZoom,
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
  const lookPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);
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
      {/* Wide unobstructed center drag-to-aim & two-finger pinch-to-zoom zone */}
      <div
        className="pointer-events-auto absolute inset-x-0 top-14 bottom-32 touch-joystick-zone"
        onPointerDown={(e) => {
          lookPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          if (lookPointersRef.current.size === 2) {
            const pts = Array.from(lookPointersRef.current.values());
            pinchDistRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          }
        }}
        onPointerMove={(e) => {
          const prev = lookPointersRef.current.get(e.pointerId);
          if (!prev) return;
          const dx = e.clientX - prev.x;
          const dy = e.clientY - prev.y;
          lookPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

          if (lookPointersRef.current.size >= 2) {
            const pts = Array.from(lookPointersRef.current.values());
            const currDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            if (pinchDistRef.current !== null) {
              const delta = (pinchDistRef.current - currDist) * 0.095;
              onPinchZoom(delta);
            }
            pinchDistRef.current = currDist;
          } else if (phase === 'flight' && lookPointersRef.current.size === 1) {
            onLookDelta(dx, dy);
          }
        }}
        onPointerUp={(e) => {
          lookPointersRef.current.delete(e.pointerId);
          if (lookPointersRef.current.size < 2) {
            pinchDistRef.current = null;
          }
        }}
        onPointerCancel={(e) => {
          lookPointersRef.current.delete(e.pointerId);
          if (lookPointersRef.current.size < 2) {
            pinchDistRef.current = null;
          }
        }}
      />

      {/* Left side: movement only. Camera and balance stay here, clear of combat controls. */}
      <div
        className="touch-left-cluster pointer-events-auto flex flex-col items-start gap-1.5 z-20"
        style={{
          position: 'fixed',
          left: 'max(10px, env(safe-area-inset-left))',
          right: 'auto',
          bottom: 'max(12px, env(safe-area-inset-bottom))',
          direction: 'ltr',
        }}
      >
        {phase === 'flight' && (
          <div className="touch-utility-cluster flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCamera}
              aria-label="تبديل الكاميرا"
              className={`touch-utility touch-joystick-zone w-9 h-9 rounded-full border flex items-center justify-center shadow-md active:scale-90 transition ${
                cameraMode === 'front'
                  ? 'bg-sky-400 text-slate-950 border-white'
                  : 'bg-[#081224]/70 text-white border-white/25 backdrop-blur-xs'
              }`}
            >
              <Camera className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onLevelOut}
              aria-label="توازن الطائرة"
              className="touch-utility touch-joystick-zone w-9 h-9 rounded-full bg-[#081224]/70 text-slate-200 border border-white/25 backdrop-blur-xs flex items-center justify-center shadow-md active:scale-90 transition"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-2">
          <div
            ref={stickRef}
            className="touch-stick touch-joystick-zone relative w-[92px] h-[92px] md:w-28 md:h-28 rounded-full border border-white/25 bg-[#07101f]/55 backdrop-blur-xs flex items-center justify-center shadow-lg"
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
            <div className="touch-stick-ring w-[62px] h-[62px] md:w-20 md:h-20 rounded-full border border-white/10" />
            <div
              className="touch-stick-knob absolute w-10 h-10 md:w-12 md:h-12 rounded-full bg-amber-400/90 border-2 border-white/80 shadow-md"
              style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
            />
          </div>

          <div className="flex flex-col gap-1.5 mb-0.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
                onClimb(true);
              }}
              onPointerUp={() => onClimb(false)}
              onPointerLeave={() => onClimb(false)}
              onPointerCancel={() => onClimb(false)}
              onLostPointerCapture={() => onClimb(false)}
              aria-label="ارتفاع"
              className="touch-altitude touch-joystick-zone w-9 h-9 md:w-10 md:h-10 rounded-full bg-[#081224]/70 border border-sky-400/55 text-sky-200 flex items-center justify-center shadow-md active:scale-90 backdrop-blur-xs"
            >
              <ArrowUp className="w-4 h-4" />
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
                onDescend(true);
              }}
              onPointerUp={() => onDescend(false)}
              onPointerLeave={() => onDescend(false)}
              onPointerCancel={() => onDescend(false)}
              onLostPointerCapture={() => onDescend(false)}
              aria-label="نزول"
              className="touch-altitude touch-joystick-zone w-9 h-9 md:w-10 md:h-10 rounded-full bg-[#081224]/70 border border-white/25 text-slate-200 flex items-center justify-center shadow-md active:scale-90 backdrop-blur-xs"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Right side: aim, boost, power-up, and fire only. */}
      <div
        className="touch-right-cluster pointer-events-auto flex items-end gap-2 z-20"
        style={{
          position: 'fixed',
          left: 'auto',
          right: 'max(10px, env(safe-area-inset-right))',
          bottom: 'max(12px, env(safe-area-inset-bottom))',
          direction: 'ltr',
        }}
      >
        <div className="flex flex-col items-end gap-1.5 mb-0.5">
          {!inSpace && phase === 'flight' && (
            <button
              type="button"
              onClick={onLaunchSpace}
              className="touch-joystick-zone h-8 px-2.5 rounded-full bg-sky-500/90 text-slate-950 font-display font-bold text-[10px] flex items-center gap-1 shadow-md active:scale-90"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>للفضاء</span>
            </button>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
                onBoost(true);
              }}
              onPointerUp={() => onBoost(false)}
              onPointerLeave={() => onBoost(false)}
              onPointerCancel={() => onBoost(false)}
              onLostPointerCapture={() => onBoost(false)}
              aria-label="تيربو"
              className="touch-combat touch-joystick-zone w-11 h-11 md:w-12 md:h-12 rounded-full bg-amber-500/90 text-slate-950 border border-amber-200/80 flex items-center justify-center shadow-lg active:scale-90"
            >
              <Zap className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => onAim(!aiming)}
              aria-label="تصويب"
              className={`touch-combat touch-joystick-zone w-11 h-11 md:w-12 md:h-12 rounded-full border-2 flex items-center justify-center shadow-lg active:scale-90 backdrop-blur-xs ${
                aiming
                  ? 'bg-amber-400 text-slate-950 border-white'
                  : 'bg-[#0a1324]/75 text-sky-300 border-sky-400/60'
              }`}
            >
              <Crosshair className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Fire trigger + optional Power-up bubble directly above it */}
        <div className="flex flex-col items-center gap-2">
          {itemMeta && (
            <button
              type="button"
              onClick={onUseItem}
              className="touch-power touch-joystick-zone w-12 h-12 md:w-14 md:h-14 rounded-full border-2 border-white/85 text-white flex items-center justify-center shadow-lg active:scale-90"
              style={{ backgroundColor: itemMeta.color }}
              aria-label={itemMeta.label}
            >
              <PowerUpIcon type={itemMeta.id} className="w-5 h-5 md:w-6 md:h-6" />
            </button>
          )}

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
              setFiring(true);
              onFire(true);
            }}
            onPointerUp={() => {
              setFiring(false);
              onFire(false);
            }}
            onPointerLeave={() => {
              setFiring(false);
              onFire(false);
            }}
            onPointerCancel={() => {
              setFiring(false);
              onFire(false);
            }}
            onLostPointerCapture={() => {
              setFiring(false);
              onFire(false);
            }}
            className={`touch-fire touch-joystick-zone w-16 h-16 md:w-18 md:h-18 rounded-full border-2 border-white/85 flex items-center justify-center shadow-xl transition-transform ${
              firing ? 'bg-red-500 scale-90' : 'bg-red-600/90'
            } text-white`}
            aria-label="إطلاق"
          >
            <Flame className="w-7 h-7 md:w-8 md:h-8" />
          </button>
        </div>
      </div>
    </div>
  );
}
