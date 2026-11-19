'use client';

import { useEffect, useState } from 'react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { WifiOff, Wifi, RefreshCw, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export function OfflineStatusBanner() {
  const { isOnline, wasOffline, resetWasOffline } = useOnlineStatus();
  const [showSyncedNotice, setShowSyncedNotice] = useState(false);

  useEffect(() => {
    if (isOnline && wasOffline) {
      setShowSyncedNotice(true);
      const timer = setTimeout(() => {
        setShowSyncedNotice(false);
        resetWasOffline();
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [isOnline, wasOffline, resetWasOffline]);

  if (isOnline && !showSyncedNotice) {
    return null;
  }

  return (
    <div className="w-full bg-slate-900 border-b border-border text-xs z-50 transition-all duration-300">
      {!isOnline && (
        <div className="px-4 py-2 bg-amber-500/10 border-amber-500/20 text-amber-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
            <span className="font-semibold">Working Offline</span>
            <span className="opacity-80 hidden sm:inline">— Clock-in, debrief, and actions are saved locally and will sync automatically when connected.</span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/30 uppercase font-bold shrink-0">
            Local Cache Active
          </span>
        </div>
      )}

      {isOnline && showSyncedNotice && (
        <div className="px-4 py-2 bg-emerald-500/10 border-emerald-500/20 text-emerald-300 flex items-center justify-between gap-2 animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold">Connection Restored</span>
            <span className="opacity-80 hidden sm:inline">— All offline attendance records and pending actions synced successfully.</span>
          </div>
          <div className="flex items-center gap-1 text-[10px] font-mono text-emerald-400 font-bold shrink-0">
            <RefreshCw className="w-3 h-3 animate-spin" />
            SYNC COMPLETE
          </div>
        </div>
      )}
    </div>
  );
}
