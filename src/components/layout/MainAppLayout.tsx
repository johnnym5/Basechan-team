'use client';

import { useUser, useDoc, useMemoFirebase, useFirestore, useCollection, useAuth } from '@/firebase';
import { useState, useEffect, Suspense, useMemo, useRef, useCallback } from 'react';
import { doc, collection, query, where, limit, updateDoc, onSnapshot, orderBy } from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { useStorage } from '@/firebase';
import { ref as storageRef, uploadString } from 'firebase/storage';
import type { UserProfile, Attendance, Announcement } from '@/lib/types';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import AppHeader from '@/components/layout/AppHeader';
import { PanelSwitcher } from '@/components/layout/PanelSwitcher';
import { usePermissions } from '@/hooks/usePermissions';
import { useImpersonation } from '@/context/ImpersonationProvider';
import { format } from 'date-fns';
import { useIdleTimer } from '@/hooks/useIdleTimer';
import { useRobustIdleTracker } from '@/hooks/useRobustIdleTracker';
import { hexToHslString, cn } from '@/lib/utils';
import dynamic from 'next/dynamic';
import { BottomNavBar } from './BottomNavBar';
import { useShiftReminders } from '@/hooks/useShiftReminders';
import { DebriefModal } from '@/components/dashboard/DebriefModal';
import { PulseCheckDialog } from '@/components/shared/PulseCheckDialog';
import { Button } from '@/components/ui/button';
import { LogOut, MonitorPlay, ShieldAlert, Loader2, Signal } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { telemetryService } from '@/services/telemetry-service';
import { uiEmitter } from '@/lib/ui-emitter';
import { authService } from '@/services/auth-service';

const GlobalDialogs = dynamic(() => import('@/components/layout/GlobalDialogs').then(m => m.GlobalDialogs), { 
  ssr: false,
  loading: () => null
});

import { AppShellContainer } from './shell/AppShellContainer';
import { SidebarDock } from './shell/SidebarDock';
import { GlobalCommandPalette } from './GlobalCommandPalette';
import { GlobalBroadcastTicker } from './GlobalBroadcastTicker';
import { OfflineStatusBanner } from './OfflineStatusBanner';

export function MainAppLayout({ children }: { children: React.ReactNode }) {
  const { user, isUserLoading } = useUser();
  const auth = useAuth();
  const firestore = useFirestore();
  const storage = useStorage();
  const { toast } = useToast();
  const [today, setToday] = useState('');
  const [mounted, setMounted] = useState(false);
  const [isAnyDialogOpen, setIsAnyDialogOpen] = useState(false);

  // Live Telemetry States
  const activePeerConnection = useRef<RTCPeerConnection | null>(null);
  const [isLiveActive, setIsLiveActive] = useState(false);
  const activeStream = useRef<MediaStream | null>(null);
  const signalingCleanup = useRef<(() => void) | null>(null);



  const { isImpersonating, impersonatedUserId } = useImpersonation();

  const handleLogout = useCallback(async () => {
    if (auth && user?.uid) {
        try {
            const userRef = doc(firestore!, 'users', user.uid);
            await updateDoc(userRef, { activeSessionId: null, status: 'OFFLINE' });
            handleTerminateLiveStream();
            localStorage.removeItem('basechan-active-session');
            await signOut(auth);
            window.location.href = '/';
        } catch (error) {
            console.error("Logout failed:", error);
        }
    }
  }, [auth, user?.uid, firestore]);

  // Listen for Service Worker messages
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const handleMessage = (event: MessageEvent) => {
        if (event.data?.type === 'TRIGGER_ACTION') {
            const action = event.data.action;
            if (action === 'trigger-clock-in') {
                uiEmitter.emit('open-attendance-dialog');
            } else if (action === 'trigger-signout') {
                handleLogout();
            }
        }
    };

    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage);
  }, [handleLogout]);

  useEffect(() => {
    setToday(format(new Date(), 'yyyy-MM-dd'));
    setMounted(true);

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => console.log('[PWA] Service Worker registered with scope:', reg.scope))
        .catch((err) => console.warn('[PWA] Service Worker registration failed:', err));
    }
  }, []);

  const userProfileRef = useMemoFirebase(() => {
    if (!firestore || !user?.uid) return null;
    const targetId = (isImpersonating && impersonatedUserId) ? impersonatedUserId : user.uid;
    return doc(firestore, 'users', targetId);
  }, [firestore, user?.uid, isImpersonating, impersonatedUserId]);
  const { data: userProfile } = useDoc<UserProfile>(userProfileRef);

  // AUTH LOCKDOWN: Check if user is disabled or archived
  useEffect(() => {
    if (userProfile && (userProfile.status === 'DISABLED' || userProfile.isArchived)) {
      handleLogout();
      toast({
        variant: 'destructive',
        title: 'Access Revoked',
        description: 'Your account has been disabled or removed by an administrator.'
      });
    }
  }, [userProfile?.status, userProfile?.isArchived, handleLogout, toast]);

  const announcementsQuery = useMemoFirebase(() =>
    firestore && userProfile ? query(
        collection(firestore, 'announcements'),
        where('orgId', '==', userProfile.orgId),
        orderBy('createdAt', 'desc'),
        limit(10)
    ) : null
  , [firestore, userProfile]);
  const { data: announcements } = useCollection<Announcement>(announcementsQuery);

  const stableProfile = useMemo(() => {
    if (!user) return null;
    const effectiveUserId = userProfile?.mergedInto || user.uid;
    const targetId = (isImpersonating && impersonatedUserId) ? impersonatedUserId : effectiveUserId;
    return {
        id: targetId,
        orgId: userProfile?.orgId || 'basechan-international',
        email: userProfile?.email || user.email || '',
        fullName: userProfile?.fullName || user.displayName || 'Staff Member',
        role: userProfile?.role || 'STAFF',
        position: userProfile?.position || 'Staff',
        joinedDate: userProfile?.joinedDate || new Date().toISOString(),
        ...userProfile
    } as UserProfile;
  }, [user, userProfile, isImpersonating, impersonatedUserId]);

  // ATTENDANCE-STREAM SYNCHRONIZATION
  const attendanceQuery = useMemoFirebase(() => {
    if (!user?.uid || !firestore || !today || !userProfile?.orgId) return null;
    const targetId = (isImpersonating && impersonatedUserId) ? impersonatedUserId : user.uid;
    return query(
        collection(firestore, 'attendance'), 
        where('orgId', '==', userProfile.orgId),
        where('userId', '==', targetId),
        where('date', '==', today), 
        limit(1)
    );
  }, [user?.uid, firestore, today, userProfile?.orgId, isImpersonating, impersonatedUserId]);
  const { data: attendanceData } = useCollection<Attendance>(attendanceQuery);
  const attendanceRecord = attendanceData?.[0] || null;

  // Listen for stream from ClockControl
  useEffect(() => {
    const handleSetStream = (payload: { stream: MediaStream | null }) => {
        activeStream.current = payload.stream;
        if (payload.stream) {
            payload.stream.getVideoTracks()[0].onended = () => {
                activeStream.current = null;
                setIsLiveActive(false);
            };
        }
    };
    uiEmitter.on('set-active-stream', handleSetStream);
    return () => uiEmitter.off('set-active-stream', handleSetStream);
  }, []);

  // CRITICAL CLEANUP REGISTRY: Ensures ca9 assertion is never triggered by orphaned listeners
  const handleTerminateLiveStream = () => {
    if (activePeerConnection.current) {
        activePeerConnection.current.close();
        activePeerConnection.current = null;
    }
    if (activeStream.current) {
        activeStream.current.getTracks().forEach(t => t.stop());
        activeStream.current = null;
    }
    // Execution of captured unsubscribe command
    if (signalingCleanup.current) {
        try { 
            signalingCleanup.current(); 
        } catch (e) {
            console.warn("[SYSTEM] Suppressed signaling cleanup failure.");
        }
        signalingCleanup.current = null;
    }
    setIsLiveActive(false);
  };

  // AUTO-HANDSHAKE ON APPROVAL
  useEffect(() => {
    if (!user?.uid || !firestore || !attendanceRecord || !activeStream.current) return;

    if (attendanceRecord.status === 'APPROVED' && !isLiveActive && !attendanceRecord.clockOut) {
        initializeLiveStream(activeStream.current);
    }

    if (attendanceRecord.clockOut && isLiveActive) {
        handleTerminateLiveStream();
    }
  }, [attendanceRecord?.status, attendanceRecord?.clockOut, user?.uid, firestore, isLiveActive]);

  const initializeLiveStream = async (stream: MediaStream) => {
    if (!user?.uid || !firestore) return;
    
    handleTerminateLiveStream();
    setIsLiveActive(true);

    try {
        const configuration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
        const pc = new RTCPeerConnection(configuration);
        activePeerConnection.current = pc;

        stream.getTracks().forEach(track => pc.addTrack(track, stream));

        pc.onicecandidate = (event) => {
            if (event.candidate) {
                telemetryService.sendIceCandidate(firestore, user.uid, 'callee', event.candidate);
            }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await telemetryService.setupSignaling(firestore, user.uid);
        await telemetryService.sendSdp(firestore, user.uid, offer);

        // SYNC Cleanup: Ensure listeners are registered for disposal
        const unsubSdp = telemetryService.onSdp(firestore, user.uid, 'answer', async (answer) => {
            if (pc.signalingState !== 'closed') {
                await pc.setRemoteDescription(new RTCSessionDescription(answer));
            }
        });

        const unsubIce = telemetryService.onIceCandidate(firestore, user.uid, 'caller', (candidate) => {
            if (pc.signalingState !== 'closed') {
                pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            }
        });

        signalingCleanup.current = () => {
            unsubSdp();
            unsubIce();
        };

    } catch (e) {
        setIsLiveActive(false);
    }
  };

  // REMOTE COMMAND LISTENER (SCREENSHOT)
  useEffect(() => {
    if (!userProfile || !user?.uid || !firestore || !mounted) return;

    if (userProfile.pendingCommand === 'SCREENSHOT' && userProfile.deviceType === 'PC') {
        const triggerCapture = async () => {
            try {
                const userRef = doc(firestore, 'users', user.uid);
                await updateDoc(userRef, { pendingCommand: 'NONE' });
                
                if (!activeStream.current) return;

                const video = document.createElement('video');
                video.srcObject = activeStream.current;
                await video.play();
                const canvas = document.createElement('canvas');
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                canvas.getContext('2d')?.drawImage(video, 0, 0);
                const dataUrl = canvas.toDataURL('image/png');
                
                if (storage) {
                    const path = `telemetry/${userProfile.orgId}/${user.uid}/${Date.now()}_screenshot.png`;
                    await uploadString(storageRef(storage, path), dataUrl, 'data_url');
                    toast({ title: "Capture Dispatched", description: "Workstation snapshot archived." });
                }
            } catch (e: any) {
                console.warn("[SYSTEM] Command execution interrupted.");
            }
        };
        triggerCapture();
    }
  }, [userProfile?.pendingCommand, userProfile?.deviceType, user?.uid, firestore, mounted, storage, toast]);

  useEffect(() => {
    if (!user?.uid || !firestore || !mounted) return;
    const heartbeatInterval = setInterval(() => {
        updateDoc(doc(firestore, 'users', user.uid), { lastHeartbeat: new Date().toISOString() });
    }, 60000);
    return () => clearInterval(heartbeatInterval);
  }, [user?.uid, firestore, mounted]);

  const { isIdle } = useIdleTimer(attendanceRecord);
  const { hasNotified, hasAutoLogged } = useRobustIdleTracker(attendanceRecord);
  const permissions = usePermissions(stableProfile);

  // GLOBAL RADIX FIX: Reset body pointer-events if no dialogs are present
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.body.style.pointerEvents === 'none' && !document.querySelector('[role="dialog"], [data-radix-popper-content-wrapper]')) {
        document.body.style.pointerEvents = "";
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);
  const { config } = useSystemConfig(stableProfile?.orgId);

  // AUTH SYNC: Ensure permissions are cached and up-to-date
  useEffect(() => {
    if (firestore && user?.uid) {
        authService.syncUserPermissions(firestore, user.uid);
    }
  }, [firestore, user?.uid]);

  useShiftReminders(stableProfile, config || null, attendanceRecord);

  useEffect(() => {
    if (!mounted || !config) return;
    const root = document.documentElement;
    if (config.branding_color) {
      const hsl = hexToHslString(config.branding_color);
      if (hsl) root.style.setProperty('--primary', hsl);
    }
  }, [config, mounted]);

  useEffect(() => {
      return () => {
          handleTerminateLiveStream();
      };
  }, []);

  if (!mounted) return <div className="min-h-screen bg-background flex items-center justify-center"><div className="animate-pulse w-12 h-12 rounded-full bg-primary/20" /></div>;

  return (
    <div className="flex flex-col md:flex-row h-screen w-full bg-background overflow-x-hidden md:overflow-hidden">
        {isLiveActive && (
            <div className="fixed top-0 left-0 right-0 z-[2000] bg-emerald-600 text-white py-2 px-4 flex items-center justify-center gap-4 shadow-2xl animate-in slide-in-from-top duration-500">
                <div className="flex items-center gap-2">
                    <Signal className="h-4 w-4 animate-pulse" />
                    <span className="text-[8px] md:text-[10px] font-black uppercase tracking-[0.3em]">Monitoring Active</span>
                </div>
            </div>
        )}

        {/* Left Navigation Sidebar Rail */}
        <SidebarDock isLoggedIn={!!user} isAuthLoading={isUserLoading} />

        {/* Main Content Viewport Container */}
        <div className="flex-1 flex flex-col min-w-0 h-full bg-secondary/10 overflow-x-hidden md:overflow-hidden">
          <OfflineStatusBanner />
          <GlobalBroadcastTicker broadcasts={announcements || []} userProfile={stableProfile} />
          <AppHeader
              userProfile={stableProfile}
              onMenuClick={() => {}}
              isLoggedIn={!!user}
              attendanceRecord={attendanceRecord}
              systemConfig={config || null}
              isVertical={false}
          />
          <main className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden overscroll-y-contain px-3 pt-3 pb-28 md:p-6 lg:p-8 max-w-[1600px] mx-auto custom-scrollbar">
              <div className="flex flex-col gap-4 md:gap-6 w-full min-w-0">
                {children}
              </div>
          </main>
        </div>

        {/* Mobile Bottom Navigation Bar */}
        <BottomNavBar />

      {user && stableProfile && (
        <>
            <GlobalCommandPalette />
            <DebriefModal userProfile={stableProfile} />
            <PulseCheckDialog userProfile={stableProfile} />
            <Suspense fallback={null}>
                <GlobalDialogs userProfile={stableProfile} permissions={permissions} onAnyDialogOpenChange={setIsAnyDialogOpen} />
            </Suspense>
        </>
      )}
    </div>
  );
}
