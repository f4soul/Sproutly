import Dexie, { type Table } from 'dexie';
import { logger } from '../../lib/logger';
import { Deposit, CashAsset, InvestmentAsset, CryptoAsset, TaxYearSettings, AppSettings, Bank, DeletedRecord, ProductionCalendar } from '../../types';
import { getDefaultDepositTaxSettings } from '../../lib/constants';
import { getInitialTheme } from '../../lib/theme';
import { DataMode, createRoutedDbProxy, getDataMode } from './mode';

export class MyDepositsDB extends Dexie {
  deposits!: Table<Deposit, string | number>;
  cashAssets!: Table<CashAsset, string | number>;
  investmentAssets!: Table<InvestmentAsset, string | number>;
  cryptoAssets!: Table<CryptoAsset, string | number>;
  taxYearSettings!: Table<TaxYearSettings, number>;
  appSettings!: Table<AppSettings, string>;
  banks!: Table<Bank, string | number>;
  incomeState!: Table<any, string>;
  calendarData!: Table<ProductionCalendar, number>;
  deletedQueue!: Table<DeletedRecord, number>;

  constructor(dbName = 'MyDepositsDB') {
    super(dbName);
    this.version(10).stores({
      deposits: '++id, userId, bank, startDate, endDate, isClosed, isArchived',
      cashAssets: '++id, userId, name, isArchived',
      investmentAssets: '++id, userId, type, isArchived',
      cryptoAssets: '++id, userId, ticker, isArchived',
      taxYearSettings: 'year',
      appSettings: 'id',
      banks: '++id, userId, name',
      incomeState: 'id',
      calendarData: 'year',
      deletedQueue: '++id, collection, docId'
    }).upgrade(tx => {
      return tx.table('cashAssets').toCollection().modify(record => {
        try {
          record.name = record.currency;
          if (!record.purchaseDate) {
            record.purchaseDate = new Date(record.updatedAt || Date.now()).toISOString().split('T')[0];
          }
          record.updatedAt = Date.now();
        } catch (e) {
          logger.error("Migration error in cashAssets v10:", e);
        }
      });
    });
    this.version(9).stores({
      deposits: '++id, userId, bank, startDate, endDate, isClosed, isArchived',
      cashAssets: '++id, userId, name, isArchived',
      investmentAssets: '++id, userId, type, isArchived',
      cryptoAssets: '++id, userId, ticker, isArchived',
      taxYearSettings: 'year',
      appSettings: 'id',
      banks: '++id, userId, name',
      incomeState: 'id',
      calendarData: 'year',
      deletedQueue: '++id, collection, docId'
    });
    this.version(8).stores({
      deposits: '++id, userId, bank, startDate, endDate, isClosed, isArchived',
      cashAssets: '++id, userId, name, isArchived',
      investmentAssets: '++id, userId, type, isArchived',
      taxYearSettings: 'year',
      appSettings: 'id',
      banks: '++id, userId, name',
      incomeState: 'id',
      calendarData: 'year',
      deletedQueue: '++id, collection, docId'
    });
    this.version(7).stores({
      deposits: '++id, userId, bank, startDate, endDate, isClosed, isArchived',
      cashAssets: '++id, userId, name, isArchived',
      taxYearSettings: 'year',
      appSettings: 'id',
      banks: '++id, userId, name',
      incomeState: 'id',
      calendarData: 'year',
      deletedQueue: '++id, collection, docId'
    });
    this.version(6).stores({
      deposits: '++id, userId, bank, startDate, endDate, isClosed, isArchived',
      cashAssets: '++id, userId, name, isArchived',
      taxYearSettings: 'year',
      appSettings: 'id',
      banks: '++id, userId, name',
      incomeState: 'id',
      deletedQueue: '++id, collection, docId'
    });
    this.version(5).stores({
      deposits: '++id, userId, bank, startDate, endDate, isClosed, isArchived',
      taxYearSettings: 'year',
      appSettings: 'id',
      banks: '++id, userId, name',
      incomeState: 'id',
      deletedQueue: '++id, collection, docId'
    });
    this.version(4).stores({
      deposits: '++id, userId, bank, startDate, endDate, isClosed, isArchived',
      taxYearSettings: 'year',
      appSettings: 'id',
      banks: '++id, userId, name',
      incomeState: 'id'
    });
  }
}

export const liveDb = new MyDepositsDB('MyDepositsDB');
export const demoDb = new MyDepositsDB('MyDepositsDemoDB');

export function getDbForMode(mode: DataMode): MyDepositsDB {
  return mode === 'demo' ? demoDb : liveDb;
}

export function getActiveDb(): MyDepositsDB {
  return getDbForMode(getDataMode());
}

/**
 * Race-safe proxy routing every table/transaction call strictly to the Dexie DB
 * active at the moment of invocation, pinning handles and tracking in-flight writes.
 */
export const db: MyDepositsDB = createRoutedDbProxy<MyDepositsDB>(getDbForMode);

export async function clearLocalData(targetDb: MyDepositsDB = liveDb) {
  try {
    if (!targetDb.isOpen()) {
      await targetDb.open();
    }
    await targetDb.deposits.clear();
    await targetDb.banks.clear();
    await targetDb.appSettings.clear();
    await targetDb.incomeState.clear();
    await targetDb.cashAssets.clear();
    await targetDb.investmentAssets.clear();
    await targetDb.cryptoAssets.clear();
    await targetDb.deletedQueue.clear();
    await targetDb.taxYearSettings.clear();
    await initDB(targetDb);
  } catch (error: any) {
    if (error?.name === 'DatabaseClosedError') {
      logger.warn("Database closed while clearing local data.");
      return;
    }
    logger.error("Failed to clear local data:", error);
    throw error;
  }
}

export async function initDB(targetDb: MyDepositsDB = liveDb) {
  const settingsCount = await targetDb.appSettings.count();
  if (settingsCount === 0) {
    await targetDb.appSettings.put({
      id: 'main',
      theme: getInitialTheme(),
      themeSource: 'system',
      defaultNdflRate: 13,
      defaultLimit2025: 210000,
      incomeCalculationMode: 'salary',
      updatedAt: 0
    });
  }
  
  const taxSettingsCount = await targetDb.taxYearSettings.count();
  if (taxSettingsCount === 0) {
    const currentYear = new Date().getFullYear();
    await targetDb.taxYearSettings.bulkPut([
      getDefaultDepositTaxSettings(currentYear - 1),
      getDefaultDepositTaxSettings(currentYear),
    ]);
  }

  // Cleanup: Remove any "ghost" test deposits. Test data should stay in session only.
  const allDeposits = await targetDb.deposits.toArray();
  const testIds = allDeposits
    .filter(d => (d as any).isTest === true)
    .map(d => d.id)
    .filter((id): id is number => id !== undefined);

  if (testIds.length > 0) {
    await targetDb.deposits.bulkDelete(testIds);
  }
}
