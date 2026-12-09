import React from 'react';
import { CheckCircle2, RotateCcw, X } from 'lucide-react';

export interface ToastItem {
  id: number;
  message: string;
  onUndo?: () => void;
}

interface ToastUndoProps {
  toast: ToastItem | null;
  onDismiss: () => void;
}

export const ToastUndo: React.FC<ToastUndoProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[80] px-4 w-full max-w-md pointer-events-none">
      <div className="pointer-events-auto bg-slate-900/95 backdrop-blur-md border border-emerald-500/45 rounded-2xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-extrabold text-white truncate">{toast.message}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.();
                onDismiss();
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 transition"
            >
              <RotateCcw className="w-3 h-3" />
              <span>تراجع</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="p-1 text-slate-400 hover:text-white"
            aria-label="إغلاق"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
