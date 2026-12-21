import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, syncWithFirebase } from '../config/db';
import { AppState, YearData } from '../types';
import { generateDefaultYear } from '../lib/helpers';
import { DEFAULT_TAX_BRACKETS } from '../lib/constants';
import { logger } from '../lib/logger';
import { useAuthSync } from './AuthSyncContext';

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
    2024: generateDefaultYear(2024),
    2025: generateDefaultYear(2025),
    2026: generateDefaultYear(2026),
    2027: generateDefaultYear(2027),
  };
  if (!years[currentYear]) {
    years[currentYear] = generateDefaultYear(currentYear);
  }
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
  const [optimisticState, setOptimisticState] = useState<(AppState & { updatedAt?: number; userId?: string }) | null>(null);
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const { user } = useAuthSync();
  const userUid = user?.uid || null;
  const prevUserUid = useRef<string | null>(userUid);

  // Read immediately from Dexie on cold start without waiting for Firebase Auth to resolve.
  // Returns `undefined` while Dexie is reading IndexedDB, `null` if no record exists, or the record object.
  const dbState = useLiveQuery(
    () => db.incomeState.get('main').then((record) => record ?? null),
    []
  );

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

    // Verify record does not belong to a different authenticated user
    if (userUid !== null && dbState.userId && dbState.userId !== 'guest' && dbState.userId !== userUid) {
      return optimisticState ? normalizeIncomeState(optimisticState) : getInitialState();
    }

    const localUpdated = optimisticState?.updatedAt || 0;
    const dbUpdated = (dbState as AppState & { updatedAt?: number }).updatedAt || 0;

    if (optimisticState && localUpdated > 0 && localUpdated >= dbUpdated) {
      return normalizeIncomeState(optimisticState);
    }

    return normalizeIncomeState(dbState);
  }, [dbState, optimisticState, userUid]);

  // Keep refs synchronized with the latest state and auth user so rapid consecutive updates
  // or memoized handlers never read a stale closure and overwrite previous edits.
  const latestStateRef = useRef<AppState>(state);
  latestStateRef.current = state;

  const userUidRef = useRef<string | null>(userUid);
  userUidRef.current = userUid;

  const hasPendingSyncRef = useRef(false);

  useEffect(() => {
    const flushPendingSync = () => {
      if (!hasPendingSyncRef.current || !userUidRef.current) return;
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
      hasPendingSyncRef.current = false;
      syncWithFirebase().catch((e) => logger.error('Flush sync failed', e));
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSync();
      }
    };

    window.addEventListener('pagehide', flushPendingSync);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushPendingSync);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
    };
  }, []);

  const setState = React.useCallback((newStateOrUpdater: AppState | ((prevState: AppState) => AppState)) => {
    const baseState = latestStateRef.current;
    const newState = typeof newStateOrUpdater === 'function' ? newStateOrUpdater(baseState) : newStateOrUpdater;
    const activeUid = userUidRef.current;
    const stateWithTime = { ...newState, updatedAt: Date.now(), userId: activeUid || 'guest' };

    latestStateRef.current = newState;
    setOptimisticState(stateWithTime);

    db.incomeState.put({ ...stateWithTime, id: 'main' }).then(() => {
      if (userUidRef.current) {
        hasPendingSyncRef.current = true;
        if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = setTimeout(() => {
          syncTimeoutRef.current = null;
          hasPendingSyncRef.current = false;
          syncWithFirebase().catch((e) => logger.error('Sync failed', e));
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
