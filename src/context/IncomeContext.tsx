import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  DEMO_USER_ID,
  getActiveDb,
  getDataMode,
  getDbForMode,
  isDemoMode,
  registerPreSwitchHook,
  syncWithFirebase,
  trackModeOperation,
} from '../config/db';
import { AppState, YearData } from '../types';
import { generateDefaultYear } from '../lib/helpers';
import { DEFAULT_TAX_BRACKETS } from '../lib/constants';
import { logger } from '../lib/logger';
import { useAuthSync } from './AuthSyncContext';
import { useDataMode } from './DataModeContext';

interface IncomeContextType {
  state: AppState;
  setState: (newState: AppState | ((prevState: AppState) => AppState)) => void;
  isInitialized: boolean;
  hasLocalRecord: boolean;
}

const IncomeContext = createContext<IncomeContextType | null>(null);

const getInitialState = (): AppState => {
  const currentYear = new Date().getFullYear();
  const years: Record<number, YearData> = {
    [currentYear - 1]: generateDefaultYear(currentYear - 1),
    [currentYear]: generateDefaultYear(currentYear),
  };
  return {
    years,
    activeYear: currentYear,
    taxBrackets: DEFAULT_TAX_BRACKETS
  };
};

/**
 * Normalize incoming Dexie state — ensure required fields exist.
 * Runs on EVERY dbState update, not just the first one.
 * Existing valid data is preserved; only missing/invalid fields are filled.
 */
const normalizeIncomeState = (data: any): AppState => {
  const result = { ...data } as AppState;

  // activeYear must be a valid number
  if (!result.activeYear || typeof result.activeYear !== 'number') {
    result.activeYear = new Date().getFullYear();
  }

  // years must be a non-null object
  if (!result.years || typeof result.years !== 'object') {
    result.years = {};
  }

  // Ensure the active year has data
  if (!result.years[result.activeYear]) {
    result.years[result.activeYear] = generateDefaultYear(result.activeYear);
  }

  // taxBrackets fallback (preserving any user-customized brackets)
  if (!result.taxBrackets) {
    result.taxBrackets = DEFAULT_TAX_BRACKETS;
  } else if (!result.taxBrackets[2027]) {
    result.taxBrackets = {
      ...result.taxBrackets,
      2027: DEFAULT_TAX_BRACKETS[2027].map((b) => ({ ...b })),
    };
  }

  return result;
};

export const IncomeProvider = ({ children }: { children: ReactNode }) => {
  const { mode, epoch, isDemo } = useDataMode();
  const [optimisticState, setOptimisticState] = useState<(AppState & { updatedAt?: number; userId?: string }) | null>(null);
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const { user } = useAuthSync();
  const userUid = user?.uid || null;
  const prevUserUid = useRef<string | null>(userUid);

  // Read immediately from Dexie on cold start without waiting for Firebase Auth to resolve.
  // Returns `undefined` while Dexie is reading IndexedDB, `null` if no record exists, or the record object.
  const dbState = useLiveQuery(
    () => getActiveDb().incomeState.get('main').then((record) => record ?? null),
    [mode, epoch]
  );

  // Reset optimistic state and pending debounce timer on mode/epoch switch
  useEffect(() => {
    setOptimisticState(null);
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }
  }, [mode, epoch]);

  // Reset optimistic state only when switching between actual authenticated accounts or logging out
  useEffect(() => {
    if (prevUserUid.current !== null && userUid !== prevUserUid.current) {
      setOptimisticState(null);
    }
    prevUserUid.current = userUid;
  }, [userUid]);

  const isInitialized = dbState !== undefined;
  const hasLocalRecord = dbState !== undefined && dbState !== null;

  // Compute effective state synchronously during render so there is zero frame gap
  // between Dexie resolving `dbState` and `state` containing the full salary/income data.
  const state = React.useMemo<AppState>(() => {
    if (dbState === undefined || dbState === null) {
      return optimisticState ? normalizeIncomeState(optimisticState) : getInitialState();
    }

    // Verify record does not belong to a different authenticated user (skipped in demo sandbox)
    if (!isDemo && userUid !== null && dbState.userId && dbState.userId !== 'guest' && dbState.userId !== userUid) {
      return optimisticState ? normalizeIncomeState(optimisticState) : getInitialState();
    }

    const localUpdated = optimisticState?.updatedAt || 0;
    const dbUpdated = (dbState as AppState & { updatedAt?: number }).updatedAt || 0;

    if (optimisticState && localUpdated > 0 && localUpdated >= dbUpdated) {
      return normalizeIncomeState(optimisticState);
    }

    return normalizeIncomeState(dbState);
  }, [dbState, optimisticState, userUid, isDemo]);

  // Keep refs synchronized with the latest state and auth user so rapid consecutive updates
  // or memoized handlers never read a stale closure and overwrite previous edits.
  const latestStateRef = useRef<AppState>(state);
  latestStateRef.current = state;

  const userUidRef = useRef<string | null>(userUid);
  userUidRef.current = userUid;

  const hasPendingSyncRef = useRef(false);

  useEffect(() => {
    const flushPendingSync = async () => {
      if (isDemoMode() || !hasPendingSyncRef.current || !userUidRef.current) return;
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
      hasPendingSyncRef.current = false;
      try {
        await syncWithFirebase();
      } catch (e) {
        logger.error('Flush sync failed', e);
      }
    };

    const unregisterPreSwitch = registerPreSwitchHook(async (fromMode) => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
      if (fromMode === 'live' && hasPendingSyncRef.current && userUidRef.current) {
        hasPendingSyncRef.current = false;
        try {
          await syncWithFirebase();
        } catch (e) {
          logger.error('Pre-switch income flush sync failed', e);
        }
      } else {
        hasPendingSyncRef.current = false;
      }
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingSync();
      }
    };

    const handlePageHide = () => {
      void flushPendingSync();
    };

    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      unregisterPreSwitch();
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
    };
  }, []);

  const setState = React.useCallback((newStateOrUpdater: AppState | ((prevState: AppState) => AppState)) => {
    const activeMode = getDataMode();
    const targetDb = getDbForMode(activeMode);
    const baseState = latestStateRef.current;
    const newState = typeof newStateOrUpdater === 'function' ? newStateOrUpdater(baseState) : newStateOrUpdater;
    const activeUid = activeMode === 'demo' ? DEMO_USER_ID : (userUidRef.current || 'guest');
    const stateWithTime = { ...newState, updatedAt: Date.now(), userId: activeUid };

    latestStateRef.current = newState;
    setOptimisticState(stateWithTime);

    trackModeOperation(activeMode, targetDb.incomeState.put({ ...stateWithTime, id: 'main' })).then(() => {
      if (activeMode === 'live' && userUidRef.current && !isDemoMode()) {
        hasPendingSyncRef.current = true;
        if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = setTimeout(() => {
          syncTimeoutRef.current = null;
          hasPendingSyncRef.current = false;
          if (!isDemoMode()) {
            syncWithFirebase().catch((e) => logger.error('Sync failed', e));
          }
        }, 5000);
      }
    }).catch((e) => {
      logger.error('Failed to update db state', e);
    });
  }, []);

  const contextValue = React.useMemo(
    () => ({ state, setState, isInitialized, hasLocalRecord }),
    [state, setState, isInitialized, hasLocalRecord]
  );

  return (
    <IncomeContext.Provider value={contextValue}>
      {children}
    </IncomeContext.Provider>
  );
};

export const useIncome = () => {
  const context = useContext(IncomeContext);
  if (!context) throw new Error('useIncome must be used within a IncomeProvider');
  return context;
};
