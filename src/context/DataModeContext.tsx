import React, { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import {
  DataMode,
  ModeSnapshot,
  SwitchingAction,
  getModeSnapshot,
  subscribeDataMode,
} from '../config/db/mode';
import {
  enterDemoMode,
  exitDemoMode,
  resetDemoSandbox,
} from '../config/db/demo-manager';

interface DataModeContextValue extends ModeSnapshot {
  enterDemo: () => Promise<void>;
  resetDemo: () => Promise<void>;
  exitDemo: () => Promise<void>;
}

const DataModeContext = createContext<DataModeContextValue | null>(null);

export const DataModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const snapshot = useSyncExternalStore(
    subscribeDataMode,
    getModeSnapshot,
    getModeSnapshot
  );

  const value = useMemo<DataModeContextValue>(
    () => ({
      ...snapshot,
      enterDemo: enterDemoMode,
      resetDemo: resetDemoSandbox,
      exitDemo: exitDemoMode,
    }),
    [snapshot]
  );

  return (
    <DataModeContext.Provider value={value}>
      {children}
    </DataModeContext.Provider>
  );
};

export function useDataMode(): DataModeContextValue {
  const ctx = useContext(DataModeContext);
  if (!ctx) {
    throw new Error('useDataMode must be used within a DataModeProvider');
  }
  return ctx;
}

export type { DataMode, SwitchingAction };
