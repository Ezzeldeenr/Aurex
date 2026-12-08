import React, { useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

interface PullToRefreshProps {
  onRefresh: () => Promise<void>;
  children: React.ReactNode;
}

const THRESHOLD = 68;

export const PullToRefresh: React.FC<PullToRefreshProps> = ({ onRefresh, children }) => {
  const startY = useRef<number | null>(null);
  const [pullDist, setPullDist] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (refreshing) return;
    if (window.scrollY <= 2) {
      startY.current = e.touches[0].clientY;
    } else {
      startY.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startY.current === null || refreshing) return;
    const diff = e.touches[0].clientY - startY.current;
    if (diff > 0 && window.scrollY <= 2) {
      setPullDist(Math.min(110, diff * 0.55));
    } else {
      setPullDist(0);
    }
  };

  const handleTouchEnd = async () => {
    if (startY.current === null) return;
    startY.current = null;
    if (pullDist >= THRESHOLD && !refreshing) {
      setRefreshing(true);
      setPullDist(52);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        setPullDist(0);
      }
    } else {
      setPullDist(0);
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="relative"
    >
      {(pullDist > 8 || refreshing) && (
        <div
          className="lg:hidden flex items-center justify-center overflow-hidden transition-all duration-150"
          style={{ height: `${Math.max(pullDist, refreshing ? 48 : 0)}px` }}
        >
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900 border border-amber-500/40 text-amber-300 text-xs font-extrabold shadow-lg">
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>
              {refreshing
                ? 'جاري التحديث وفحص المميزات الجديدة...'
                : pullDist >= THRESHOLD
                ? 'اترك الشاشة للتحديث الآن'
                : 'اسحب لتحت للتحديث'}
            </span>
          </div>
        </div>
      )}
      {children}
    </div>
  );
};
