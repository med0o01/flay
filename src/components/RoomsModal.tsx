import { useState } from 'react';
import { Copy, Check, Plus, RefreshCw, Users, X, LogIn } from 'lucide-react';
import { getPilotById, type RoomSummary } from '../../shared/gameData';

interface Props {
  open: boolean;
  currentRoomId: string;
  rooms: RoomSummary[];
  onClose: () => void;
  onJoinRoom: (roomId: string, title?: string) => void;
  onRefresh: () => void;
}

export function RoomsModal({
  open,
  currentRoomId,
  rooms,
  onClose,
  onJoinRoom,
  onRefresh,
}: Props) {
  const [newCode, setNewCode] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const handleCreate = () => {
    const code =
      newCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12) ||
      `R${Math.floor(100 + Math.random() * 900)}`;
    const title = newTitle.trim() || `غرفة ${code}`;
    onJoinRoom(code, title);
    setNewCode('');
    setNewTitle('');
    onClose();
  };

  const handleCopy = async (id: string) => {
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl ow-panel-strong rounded-xl p-4 sm:p-5 shadow-2xl max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-700/80">
          <div>
            <h2 className="font-display font-bold text-lg sm:text-xl text-white">
              الغرف النشطة — التقِ مع أصدقائك
            </h2>
            <p className="text-xs text-slate-400">
              اختر أي غرفة مفتوحة للانضمام المباشر أو أنشئ غرفتك الخاصة وشارك رابطها
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              className="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 text-xs"
              title="تحديث القائمة"
            >
              <RefreshCw className="w-4 h-4" />
              <span className="hidden sm:inline">تحديث</span>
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

        {/* Create new room bar */}
        <div className="mt-3 flex flex-col sm:flex-row gap-2 pb-3 border-b border-slate-800">
          <input
            type="text"
            value={newTitle}
            maxLength={28}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="اسم الغرفة (مثال: سباق الفضاء)"
            className="flex-1 h-10 rounded-lg bg-slate-900 border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />
          <input
            type="text"
            value={newCode}
            maxLength={12}
            onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
            placeholder="رمز (اختياري)"
            className="sm:w-32 h-10 rounded-lg bg-slate-900 border border-slate-700 px-3 text-center font-hud-mono text-sm text-amber-300 focus:outline-none focus:border-amber-400"
          />
          <button
            type="button"
            onClick={handleCreate}
            className="h-10 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء ودخول</span>
          </button>
        </div>

        {/* Active rooms list */}
        <div className="mt-3 flex-1 overflow-y-auto ow-scroll space-y-2 pr-0.5">
          {rooms.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              لا توجد غرف أخرى مفتوحة حالياً. أنشئ غرفتك بالأعلى وشارك رابط الدعوة ليظهر أصدقاؤك هنا فوراً.
            </div>
          ) : (
            rooms.map((r) => {
              const isCurrent = r.id === currentRoomId;
              return (
                <div
                  key={r.id}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-lg p-3 border ${
                    isCurrent
                      ? 'bg-amber-500/10 border-amber-400/60'
                      : 'bg-slate-900/80 border-slate-700/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex -space-x-2 space-x-reverse shrink-0">
                      {r.pilots.slice(0, 4).map((pid, idx) => (
                        <img
                          key={`${r.id}_${pid}_${idx}`}
                          src={getPilotById(pid).portraitUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover object-top bg-slate-800 border-2 border-slate-900"
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-white truncate">
                          {r.title}
                        </span>
                        <span className="font-hud-mono text-xs text-amber-300">{r.id}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5 truncate">
                        <span className="flex items-center gap-1 text-sky-300">
                          <Users className="w-3 h-3" />
                          <span className="font-hud-mono">{r.players}</span>
                          <span>طيار</span>
                        </span>
                        <span>·</span>
                        <span className="truncate">
                          {r.playerNames.join('، ')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopy(r.id)}
                      className="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 text-xs"
                      title="نسخ رابط الغرفة"
                    >
                      {copiedId === r.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === r.id ? 'نُسخ' : 'رابط'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onJoinRoom(r.id, r.title);
                        onClose();
                      }}
                      className={`h-9 px-3.5 rounded-lg font-display font-bold text-xs flex items-center gap-1 whitespace-nowrap ${
                        isCurrent
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      }`}
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>{isCurrent ? 'أنت هنا' : 'انضمام'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
