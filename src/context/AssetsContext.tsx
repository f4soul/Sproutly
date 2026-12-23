import React, { createContext, useContext, ReactNode, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getActiveDb } from '../config/db';
import { CashAsset, InvestmentAsset, CryptoAsset } from '../types';
import { useDataMode } from './DataModeContext';

interface AssetsContextType {
  cashAssets: CashAsset[];
  investmentAssets: InvestmentAsset[];
  cryptoAssets: CryptoAsset[];
  isAssetsLoading: boolean;
}

const AssetsContext = createContext<AssetsContextType | null>(null);

const EMPTY_ARRAY: never[] = [];

export const AssetsProvider = ({ children }: { children: ReactNode }) => {
  const { mode, epoch, isSwitching } = useDataMode();
  const cashData = useLiveQuery(() => getActiveDb().cashAssets.toArray(), [mode, epoch]);
  const investData = useLiveQuery(() => getActiveDb().investmentAssets.toArray(), [mode, epoch]);
  const cryptoData = useLiveQuery(() => getActiveDb().cryptoAssets.toArray(), [mode, epoch]);

  const cashAssets = useMemo(() => cashData ?? EMPTY_ARRAY, [cashData]);
  const investmentAssets = useMemo(() => investData ?? EMPTY_ARRAY, [investData]);
  const cryptoAssets = useMemo(() => cryptoData ?? EMPTY_ARRAY, [cryptoData]);
  const isAssetsLoading = isSwitching || cashData === undefined || investData === undefined || cryptoData === undefined;

  return (
    <AssetsContext.Provider value={{ cashAssets, investmentAssets, cryptoAssets, isAssetsLoading }}>
      {children}
    </AssetsContext.Provider>
  );
};

export const useAssets = () => {
  const context = useContext(AssetsContext);
  if (!context) throw new Error('useAssets must be used within a AssetsProvider');
  return context;
};
