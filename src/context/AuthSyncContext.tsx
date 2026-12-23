import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { User, onAuthStateChanged, auth } from '../config/firebase';
import { startRealTimeSync, stopRealTimeSync, clearLocalData, syncWithFirebase, isDemoMode, liveDb } from '../config/db';
import { logger } from '../lib/logger';
import { useDataMode } from './DataModeContext';

interface AuthSyncContextType {
  user: User | null;
  isAuthReady: boolean;
  syncStatus: 'synced' | 'syncing' | 'error' | 'offline' | 'idle';
  setSyncStatus: React.Dispatch<React.SetStateAction<'synced' | 'syncing' | 'error' | 'offline' | 'idle'>>;
}

const AuthSyncContext = createContext<AuthSyncContextType | null>(null);

export const AuthSyncProvider = ({ children }: { children: ReactNode }) => {
  const { isDemo, mode, epoch } = useDataMode();
  const globalAuthInitialized = useRef(false);
  const globalLastUserUid = useRef<string | null>(null);
  const currentUserRef = useRef<User | null>(null);
  const prevModeRef = useRef(mode);

  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'error' | 'offline' | 'idle'>('idle');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      currentUserRef.current = currentUser;
      setUser(currentUser);
      setIsAuthReady(true);
      const uid = currentUser?.uid || null;

      if (currentUser) {
        if (isDemoMode()) {
          globalLastUserUid.current = uid;
          globalAuthInitialized.current = false;
          setSyncStatus('idle');
          return;
        }
        if (!globalAuthInitialized.current || globalLastUserUid.current !== uid) {
          globalAuthInitialized.current = true;
          globalLastUserUid.current = uid;
          setSyncStatus('syncing');
          startRealTimeSync(currentUser);
          syncWithFirebase().catch(logger.error);

          // Auto-sync device push token if notifications are already granted by browser
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            import('../services/notifications').then(({ syncFcmToken }) => {
              if (!isDemoMode()) {
                syncFcmToken().catch((err) => logger.warn("FCM auto-sync on login:", err));
              }
            });
          }
        }
      } else {
        setSyncStatus('offline');
        stopRealTimeSync();
        if (globalLastUserUid.current !== null) {
          globalLastUserUid.current = null;
          globalAuthInitialized.current = false;
          try {
            await clearLocalData(liveDb);
          } catch (e) {
            logger.error("Failed to clear local data on logout:", e);
          }
        }
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const prevMode = prevModeRef.current;
    prevModeRef.current = mode;

    if (isDemo) {
      stopRealTimeSync();
      setSyncStatus('idle');
      return;
    }

    if (prevMode === 'demo' && mode === 'live' && currentUserRef.current) {
      globalAuthInitialized.current = true;
      globalLastUserUid.current = currentUserRef.current.uid;
      setSyncStatus('syncing');
      startRealTimeSync(currentUserRef.current);
      syncWithFirebase().catch(logger.error);
    }
  }, [isDemo, mode, epoch]);

  return (
    <AuthSyncContext.Provider value={{ user, isAuthReady, syncStatus, setSyncStatus }}>
      {children}
    </AuthSyncContext.Provider>
  );
};

export const useAuthSync = () => {
  const context = useContext(AuthSyncContext);
  if (!context) throw new Error('useAuthSync must be used within an AuthSyncProvider');
  return context;
};
