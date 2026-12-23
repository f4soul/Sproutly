import { logger } from '../lib/logger';
import { Bank } from '../types';
import { db } from '../config/db';
import { BANKS, DEFAULT_BANK_ICON, resolveBankDetails } from './banksCatalog';

export { BANKS, DEFAULT_BANK_ICON };

export const getAllBanks = async (): Promise<Bank[]> => {
  const customBanks = await db.banks.toArray();
  // Also update our RAM cache
  cachedCustomBanks = customBanks;
  return [...BANKS, ...customBanks];
};

let cachedCustomBanks: Bank[] = [];

export const syncCustomBanksCache = async () => {
  try {
    const custom = await db.banks.toArray();
    cachedCustomBanks = custom;
  } catch (e) {
    logger.error('Error syncing custom banks cache:', e);
  }
};

// Initial trigger
syncCustomBanksCache();

export const getBankDetails = (
  bankId: string,
  allBanks: Bank[] = [...BANKS, ...cachedCustomBanks],
): Bank => resolveBankDetails(bankId, allBanks);

