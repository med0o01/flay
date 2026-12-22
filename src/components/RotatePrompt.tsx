import { useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';

interface Props {
  onDismiss: () => void;
}

type IOSNavigator = Navigator & {
  standalone?: boolean;
};

function isIOSDevice(): boolean {
  return /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void>;
};

export function RotatePrompt({ onDismiss }: Props) {
  const [locking, setLocking] = useState(false);
  const ios = isIOSDevice();
  const standalone = Boolean((navigator as IOSNavigator).standalone);

  const handleEnterLandscape = async () => {
    setLocking(true);
    try {
      const fullDocument = document as FullscreenDocument;
      const root = document.documentElement as FullscreenElement;
      if (!fullDocument.fullscreenElement && !fullDocument.webkitFullscreenElement) {
        if (root.requestFullscreen) await root.requestFullscreen();
        else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by browser policy
    }

    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: 'landscape' | 'portrait' | 'any') => Promise<void>;
      };
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock not supported on all mobile browsers (e.g. iOS Safari)
    } finally {
      setLocking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050912]/96 backdrop-blur-md p-4 ow-safe-top ow-safe-bottom ow-safe-x text-center">
      <div className="max-w-xs w-full max-h-[92dvh] overflow-y-auto ow-panel-strong rounded-2xl p-5 sm:p-6 shadow-2xl border border-amber-400/35 flex flex-col items-center gap-4">
        <div className="relative w-20 h-20 rounded-2xl bg-sky-500/10 border border-sky-400/30 flex items-center justify-center">
          <Smartphone className="w-11 h-11 text-amber-300 animate-ow-rotate" />
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-xl font-extrabold text-white">
            أدر الهاتف للوضع الأفقي
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            اللعب بالعرض يمنحك رؤية أوسع للفضاء وتحكماً أسهل وأوضح بالأزرار.
          </p>
          {ios && !standalone && (
            <p className="text-[11px] text-sky-200/90 leading-relaxed">
              على سفاري: اضغط مشاركة ← «إضافة إلى الشاشة الرئيسية» لفتح اللعبة بدون شريط المتصفح.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleEnterLandscape()}
          disabled={locking}
          className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] disabled:opacity-70 text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition"
        >
          <Maximize2 className="w-4 h-4" />
          <span>تشغيل بالعرض وملء الشاشة</span>
        </button>

        <button
          type="button"
          onClick={onDismiss}
          className="text-xs text-slate-400 hover:text-slate-200 underline underline-offset-4 transition"
        >
          المتابعة بالوضع الرأسي مؤقتاً
        </button>
      </div>
    </div>
  );
}
