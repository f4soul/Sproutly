import React, { createContext, useContext, ReactNode, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getActiveDb } from '../config/db';
import { Deposit } from '../types';
import { useDataMode } from './DataModeContext';

interface DepositsContextType {
  deposits: Deposit[];
  isDepositsLoading: boolean;
}

const DepositsContext = createContext<DepositsContextType | null>(null);

export const DepositsProvider = ({ children }: { children: ReactNode }) => {
  const { mode, epoch, isSwitching } = useDataMode();
  const depositsData = useLiveQuery(() => getActiveDb().deposits.toArray(), [mode, epoch]);
  const deposits = useMemo(() => depositsData || [], [depositsData]);
  const isDepositsLoading = isSwitching || depositsData === undefined;

  return (
    <DepositsContext.Provider value={{ deposits, isDepositsLoading }}>
      {children}
    </DepositsContext.Provider>
  );
};

export const useDeposits = () => {
  const context = useContext(DepositsContext);
  if (!context) throw new Error('useDeposits must be used within a DepositsProvider');
  return context;
};
