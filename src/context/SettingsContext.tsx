import React, { createContext, useContext, ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getActiveDb } from '../config/db';
import { useDataMode } from './DataModeContext';

interface SettingsContextType {
  appSettings: any;
  taxSettings: any;
  isSettingsLoading: boolean;
}

const SettingsContext = createContext<SettingsContextType | null>(null);

export const SettingsProvider = ({ children }: { children: ReactNode }) => {
  const { mode, epoch, isSwitching } = useDataMode();
  const appSettings = useLiveQuery(() => getActiveDb().appSettings.get('main'), [mode, epoch]);
  const taxSettings = useLiveQuery(() => getActiveDb().taxYearSettings.toArray(), [mode, epoch]);
  const isSettingsLoading = isSwitching || appSettings === undefined || taxSettings === undefined;
  
  return (
    <SettingsContext.Provider value={{ appSettings, taxSettings: taxSettings || [], isSettingsLoading }}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used within a SettingsProvider');
  return context;
};
