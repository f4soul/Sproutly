import { logger } from '../../lib/logger';
import { liveDb, getDbForMode } from './schema';
import { getDataMode, isDemoMode, trackModeOperation } from './mode';
import { auth, db as firestore } from '../firebase';
import { collection, doc, setDoc, getDocs, query, where, getDoc, deleteField, onSnapshot, deleteDoc } from 'firebase/firestore';
import { CashAsset, InvestmentAsset, CryptoAsset, AppSettings } from '../../types';
import { handleFirestoreError, OperationType, stripUndefined, parseLocalId } from './transformers';

const TOMBSTONE_COLLECTIONS = ['cryptoAssets', 'cashAssets', 'investmentAssets', 'deposits', 'banks', 'taxYearSettings'] as const;
const TOMBSTONE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 дней
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // не чаще раза в сутки

async function cleanupDeletedTombstones(userId: string) {
  if (isDemoMode()) return;
  const settings = await liveDb.appSettings.get('main');
  const lastCleanup = settings?.lastTombstoneCleanup || 0;
  if (Date.now() - lastCleanup < CLEANUP_INTERVAL_MS) return;

  for (const col of TOMBSTONE_COLLECTIONS) {
    try {
      const snap = await getDocs(query(
        collection(firestore, col),
        where('userId', '==', userId),
        where('isDeleted', '==', true)
      ));
      const staleDocs = snap.docs.filter(d => {
        const updatedAt = d.data().updatedAt || 0;
        return Date.now() - updatedAt > TOMBSTONE_MAX_AGE_MS;
      });
      for (const d of staleDocs) {
        await deleteDoc(d.ref);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, col);
          
      // Не прерывать очистку остальных коллекций из-за ошибки в одной
    }
  }

  if (settings && !isDemoMode()) {
    await liveDb.appSettings.update('main', { lastTombstoneCleanup: Date.now() });
  }
}

export const emitSyncEvent = (status: 'syncing' | 'success' | 'error', error?: any) => {
  window.dispatchEvent(new CustomEvent('app:sync', { detail: { status, error } }));
};

export function buildFirestoreDocId(userId: string | null | undefined, id: string | number): string {
  if (!userId) return String(id);
  if (typeof id === 'number') {
    return `${userId}_${id}`;
  }
  if (typeof id === 'string' && !id.startsWith(userId) && !Number.isNaN(Number(id))) {
    return `${userId}_${id}`;
  }
  return String(id);
}

export async function enqueueDeletionIfLive(
  collectionName: 'deposits' | 'banks' | 'taxYearSettings' | 'cashAssets' | 'investmentAssets' | 'cryptoAssets',
  id: string | number
): Promise<void> {
  if (isDemoMode()) return;
  const user = auth.currentUser;
  if (!user) return;
  const firestoreDocId = buildFirestoreDocId(user.uid, id);
  await trackModeOperation(
    'live',
    liveDb.deletedQueue.add({
      collection: collectionName,
      docId: firestoreDocId,
      timestamp: Date.now(),
    })
  );
}

export async function deleteSyncedAsset(
  collectionName: 'cashAssets' | 'investmentAssets' | 'cryptoAssets',
  id: string | number
): Promise<void> {
  const activeMode = getDataMode();
  const targetDb = getDbForMode(activeMode);
  await trackModeOperation(activeMode, targetDb[collectionName].delete(id));
  if (activeMode === 'demo') {
    return;
  }
  const user = auth.currentUser;
  const firestoreDocId = buildFirestoreDocId(user?.uid, id);
  await trackModeOperation(
    'live',
    liveDb.deletedQueue.add({
      collection: collectionName,
      docId: firestoreDocId,
      timestamp: Date.now(),
    })
  );
  emitSyncEvent('syncing');
  syncWithFirebase().catch(logger.error);
}

let activeUnsubscribers: (() => void)[] = [];

export function stopRealTimeSync() {
  activeUnsubscribers.forEach(unsub => {
    try {
      unsub();
    } catch (e) {
      logger.error("Unsubscribe error:", e);
    }
  });
  activeUnsubscribers = [];
}


function subscribeToCollection<T>(
  collectionName: string,
  userId: string,
  table: any,
  customMapper?: (data: any, localId: string | number) => T
) {
  const q = query(collection(firestore, collectionName), where('userId', '==', userId));
  const unsub = onSnapshot(q, (snapshot) => {
    (async () => {
      if (isDemoMode()) return;
      try {
        const pendingDeletes = await liveDb.deletedQueue.toArray();
        if (isDemoMode()) return;
        await liveDb.transaction('rw', table, async () => {
          for (const change of snapshot.docChanges()) {
          const docId = change.doc.id;
          const remoteData = change.doc.data() as any;

          let localId: string | number = parseLocalId(docId, userId);

          const isPendingDelete = pendingDeletes.some(d => d.collection === collectionName && d.docId === docId);
          if (isPendingDelete) {
            continue;
          }

          if (change.type === 'removed' || remoteData.isDeleted) {
            await table.delete(localId as any);
          } else {
            const localData = await table.get(localId as any);
            if (!localData || ((remoteData.updatedAt || 0) > (localData.updatedAt || 0))) {
              const objToSave = customMapper ? customMapper(remoteData, localId) : { ...remoteData, id: localId };
              if (!objToSave.userId) objToSave.userId = userId;
              await table.put(objToSave);
            }
          }
        }
        }); // end transaction
      } catch (err) {
        logger.error(`Real-time ${collectionName} sync error:`, err);
      }
    })();
  }, (error) => {
    handleFirestoreError(error, OperationType.GET, collectionName);
          
  });
  activeUnsubscribers.push(unsub);
}

function subscribeToDoc<T>(
  collectionName: string,
  docId: string,
  userId: string,
  table: any,
  customMapper?: (data: any) => T
) {
  const unsub = onSnapshot(doc(firestore, collectionName, docId), (snapshot) => {
    (async () => {
      if (isDemoMode()) return;
      try {
        if (snapshot.exists()) {
          const remoteData = snapshot.data();
          const localData = await table.get('main');
          if (!localData || ((remoteData.updatedAt || 0) > (localData.updatedAt || 0))) {
            const objToSave = customMapper ? customMapper(remoteData) : { ...remoteData, id: 'main', userId };
            await table.put(objToSave);
          }
        }
      } catch (err) {
        logger.error(`Real-time ${collectionName} sync error:`, err);
      }
    })();
  }, (error) => {
    handleFirestoreError(error, OperationType.GET, collectionName);
          
  });
  activeUnsubscribers.push(unsub);
}

export function startRealTimeSync(user: { uid: string }) {
  stopRealTimeSync();
  if (isDemoMode()) return;

  const parseDate = (val: any) => {
    if (val && typeof val.toDate === 'function') return val.toDate();
    if (val && (typeof val === 'string' || typeof val === 'number' || val instanceof Date)) return new Date(val);
    return val;
  };

  subscribeToCollection('deposits', user.uid, liveDb.deposits, (remoteData: any, localId: string | number) => ({
    ...remoteData,
    id: localId,
    startDate: parseDate(remoteData.startDate),
    endDate: parseDate(remoteData.endDate)
  }));

  subscribeToCollection('banks', user.uid, liveDb.banks);
  subscribeToCollection('cashAssets', user.uid, liveDb.cashAssets);
  
  subscribeToCollection('investmentAssets', user.uid, liveDb.investmentAssets, (remoteData: any, localId: string | number) => ({
    ...remoteData,
    id: localId,
    startDate: parseDate(remoteData.startDate)
  }));
  
  subscribeToCollection('cryptoAssets', user.uid, liveDb.cryptoAssets);
  
  subscribeToCollection('taxYearSettings', user.uid, liveDb.taxYearSettings, (remoteData) => ({
    ...remoteData
  }));
  
  subscribeToDoc('userSettings', user.uid, user.uid, liveDb.appSettings);
  subscribeToDoc('income', user.uid, user.uid, liveDb.incomeState);
}

let pendingSync = false;
let syncPromise: Promise<void> | null = null;

export async function waitForActiveSync(timeoutMs = 4000): Promise<void> {
  if (!syncPromise) return;
  await Promise.race([
    syncPromise.catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export async function syncWithFirebase() {
  if (isDemoMode()) return;
  const user = auth.currentUser;
  if (!user) return;

  if (syncPromise) {
    pendingSync = true;
    return syncPromise;
  }

    const runSync = async () => {
    emitSyncEvent('syncing');

    try {
      let hasErrors = false;

      // 0. Process deleted queue first
      const pendingDeletes = await liveDb.deletedQueue.toArray();
      for (const delRecord of pendingDeletes) {
        if (isDemoMode()) return;
        try {
          await setDoc(doc(firestore, delRecord.collection, delRecord.docId), { 
            userId: user.uid,
            isDeleted: true, 
            updatedAt: delRecord.timestamp 
          }, { merge: true });
          if (delRecord.id) await liveDb.deletedQueue.delete(delRecord.id);
        } catch (error: any) {
          if (error && error.code === 'permission-denied') {
            if (delRecord.id) await liveDb.deletedQueue.delete(delRecord.id);
          } else {
            const errRes = handleFirestoreError(error, OperationType.DELETE, delRecord.collection);
            if (!errRes?.isOfflineError) hasErrors = true;
          }
        }
      }

      const syncCollection = async (
        collectionName: string, table: any, pathName: string, customMapper?: (data: any, localId: string | number) => any
      ) => {
        if (isDemoMode()) return;
        try {
          const q = query(collection(firestore, pathName), where('userId', '==', user.uid));
          const snapshot = await getDocs(q);
          if (isDemoMode()) return;
          
          await liveDb.transaction('rw', table, async () => {
            for (const docSnap of snapshot.docs) {
              const isPendingDelete = pendingDeletes.some(d => d.collection === collectionName && d.docId === docSnap.id);
              if (isPendingDelete) continue;
              
              const remoteData = docSnap.data();
              let localId = parseLocalId(docSnap.id, user.uid);
              
              const localData = await table.get(localId as any);
              if (remoteData.isDeleted) {
                if (localData) {
                  await table.delete(localId as any);
                }
                continue;
              }
              
              if (!localData || (remoteData.updatedAt || 0) > (localData.updatedAt || 0)) {
                const objToSave = customMapper ? customMapper(remoteData, localId) : { ...remoteData, id: localId };
                if (!objToSave.userId) objToSave.userId = user.uid;
                await table.put(objToSave);
              }
            }
          });
        } catch (error) {
          const errRes = handleFirestoreError(error, OperationType.GET, pathName);
            if (!errRes?.isOfflineError) hasErrors = true;
        }
      };

      const parseDate = (val: any) => {
        if (val && typeof val.toDate === 'function') return val.toDate();
        if (val && (typeof val === 'string' || typeof val === 'number' || val instanceof Date)) return new Date(val);
        return val;
      };

      const pushAndSyncAssetCollection = async <
        T extends { id?: string | number; userId?: string; updatedAt?: number }
      >(
        collectionName: 'cashAssets' | 'investmentAssets' | 'cryptoAssets',
        table: typeof liveDb.cashAssets | typeof liveDb.investmentAssets | typeof liveDb.cryptoAssets,
        buildPayload: (data: Omit<T, 'id'>, updatedAt: number) => Record<string, unknown>,
        customMapper?: (data: any, localId: string | number) => any
      ) => {
        if (isDemoMode()) return;
        const localItems = (await (table as any).toArray()) as T[];
        if (localItems.length > 0) {
          const remoteMap = new Map<string, any>();
          try {
            const snap = await getDocs(query(collection(firestore, collectionName), where('userId', '==', user.uid)));
            snap.forEach((d) => remoteMap.set(d.id, d.data()));
          } catch {
            // Ignore offline prefetch errors; individual writes below report non-offline failures
          }
          for (const item of localItems) {
            if (item.userId !== user.uid) {
              item.userId = user.uid;
              await (table as any).put({ ...item });
            }
            const { id, ...data } = item;
            const firestoreDocId =
              typeof id === 'number' ? `${user.uid}_${id}` : String(id || user.uid + '_' + Date.now());
            try {
              const remoteUpdate = remoteMap.get(firestoreDocId)?.updatedAt || 0;
              const localUpdate = item.updatedAt || 0;
              if (localUpdate > remoteUpdate || (localUpdate === 0 && !remoteMap.has(firestoreDocId))) {
                const effectiveUpdatedAt = localUpdate === 0 ? Date.now() : localUpdate;
                await setDoc(
                  doc(firestore, collectionName, firestoreDocId),
                  stripUndefined(buildPayload(data as Omit<T, 'id'>, effectiveUpdatedAt)),
                  { merge: true }
                );
              }
            } catch (error) {
              const errRes = handleFirestoreError(error, OperationType.SET, collectionName);
              if (!errRes?.isOfflineError) hasErrors = true;
            }
          }
        }
        await syncCollection(collectionName, table, collectionName, customMapper);
      };

      // Run syncs in parallel
      await Promise.allSettled([
        // Cash Assets
        pushAndSyncAssetCollection<CashAsset>(
          'cashAssets',
          liveDb.cashAssets,
          (data, updatedAt) => ({
            ...data,
            exchangeRateOnOpen: data.exchangeRateOnOpen ?? deleteField(),
            purchaseDate: data.purchaseDate ?? deleteField(),
            currency: data.currency || 'RUB',
            userId: user.uid,
            isDeleted: deleteField(),
            updatedAt,
          })
        ),

        // Investment Assets
        pushAndSyncAssetCollection<InvestmentAsset>(
          'investmentAssets',
          liveDb.investmentAssets,
          (data, updatedAt) => ({
            ...data,
            iisType: data.iisType ?? deleteField(),
            deductionsReceived: data.deductionsReceived ?? deleteField(),
            startDate: data.startDate ?? deleteField(),
            currency: data.currency || 'RUB',
            userId: user.uid,
            isDeleted: deleteField(),
            updatedAt,
          }),
          (remoteData, localId) => ({
            ...remoteData,
            id: localId,
            startDate: parseDate(remoteData.startDate),
          })
        ),

        // Crypto Assets
        pushAndSyncAssetCollection<CryptoAsset>(
          'cryptoAssets',
          liveDb.cryptoAssets,
          (data, updatedAt) => ({
            ...data,
            purchaseRate: data.purchaseRate ?? deleteField(),
            purchaseDate: data.purchaseDate ?? deleteField(),
            userId: user.uid,
            isDeleted: deleteField(),
            updatedAt,
          })
        ),

        // Deposits
        (async () => {
          if (isDemoMode()) return;
          const localDeposits = await liveDb.deposits.toArray();
          if (localDeposits.length > 0) {
            const remoteDepMap = new Map();
            try { const snap = await getDocs(query(collection(firestore, 'deposits'), where('userId', '==', user.uid))); snap.forEach((d) => remoteDepMap.set(d.id, d.data())); } catch {}
            for (const deposit of localDeposits) {
              if (deposit.isTest) continue;
              if (deposit.userId !== user.uid) {
                deposit.userId = user.uid;
                deposit.updatedAt = Date.now();
                await liveDb.deposits.put(deposit);
              }
              const { id, ...data } = deposit;
              const path = 'deposits';
              const firestoreDocId = typeof id === 'number' ? `${user.uid}_${id}` : String(id || user.uid + '_' + Date.now());
              try {
                const remoteDepUpdate = remoteDepMap.get(firestoreDocId)?.updatedAt || 0;
                if (!deposit.updatedAt && remoteDepUpdate > 0) continue;
                const localDepUpdate = deposit.updatedAt || Date.now();
                if (localDepUpdate > remoteDepUpdate) {
                  await setDoc(doc(firestore, path, firestoreDocId), stripUndefined({
                    ...data,
                    formula: data.formula || 'simple_days',
                    currency: (data.currency === '₽' ? 'RUB' : (data.currency || 'RUB')),
                    rate: data.rate || 0,
                    amount: data.amount || 0,
                    bank: data.bank || 'Unknown',
                    factIncome: data.factIncome ?? deleteField(),
                    withheldTax: data.withheldTax ?? deleteField(),
                    withheldTaxByYear: data.withheldTaxByYear && Object.keys(data.withheldTaxByYear).length > 0 ? data.withheldTaxByYear : deleteField(),
                    historicalIncome: data.historicalIncome ?? deleteField(),
                    lastAmountUpdate: data.lastAmountUpdate ?? deleteField(),
                    endDate: data.endDate ?? deleteField(),
                    userId: user.uid,
                    isDeleted: deleteField(),
                    updatedAt: localDepUpdate
                  }), { merge: true });
                }
              } catch (error) {
                const errRes = handleFirestoreError(error, OperationType.SET, path);
            if (!errRes?.isOfflineError) hasErrors = true;
              }
            }
          }
          await syncCollection('deposits', liveDb.deposits, 'deposits', (remoteData, localId) => ({
            ...remoteData, id: localId, startDate: parseDate(remoteData.startDate), endDate: parseDate(remoteData.endDate)
          }));
        })(),

        // Banks
        (async () => {
          if (isDemoMode()) return;
          const localBanks = await liveDb.banks.toArray();
          if (localBanks.length > 0) {
            const remoteBankMap = new Map();
            try { const snap = await getDocs(query(collection(firestore, 'banks'), where('userId', '==', user.uid))); snap.forEach((d) => remoteBankMap.set(d.id, d.data())); } catch {}
            for (const bank of localBanks) {
              if (bank.isTest) continue;
              if (bank.isCustom) {
                if (bank.userId !== user.uid) {
                  bank.userId = user.uid;
                  bank.updatedAt = Date.now();
                  await liveDb.banks.put(bank);
                }
                const { id, ...data } = bank;
                const path = 'banks';
                const firestoreDocId = typeof id === 'number' ? `${user.uid}_${id}` : String(id || user.uid + '_' + bank.name);
                try {
                  const remoteBankUpdate = remoteBankMap.get(firestoreDocId)?.updatedAt || 0;
                  if (!bank.updatedAt && remoteBankUpdate > 0) continue;
                  const localBankUpdate = bank.updatedAt || Date.now();
                  if (localBankUpdate > remoteBankUpdate) {
                    await setDoc(doc(firestore, path, firestoreDocId), stripUndefined({
                      ...data, userId: user.uid, isDeleted: deleteField(), updatedAt: localBankUpdate
                    }), { merge: true });
                  }
                } catch (error) {
                  const errRes = handleFirestoreError(error, OperationType.SET, path);
            if (!errRes?.isOfflineError) hasErrors = true;
                }
              }
            }
          }
          await syncCollection('banks', liveDb.banks, 'banks');
        })(),

        // Tax Year Settings
        (async () => {
          if (isDemoMode()) return;
          const localTax = await liveDb.taxYearSettings.toArray();
          if (localTax.length > 0) {
            const remoteTaxMap = new Map();
            try { const snap = await getDocs(query(collection(firestore, 'taxYearSettings'), where('userId', '==', user.uid))); snap.forEach((d) => remoteTaxMap.set(d.id, d.data())); } catch {}
            for (const tax of localTax) {
              if (tax.userId !== user.uid) {
                tax.userId = user.uid;
                tax.updatedAt = Date.now();
                await liveDb.taxYearSettings.put(tax);
              }
              const { ...data } = tax;
              const path = 'taxYearSettings';
              const firestoreDocId = `${user.uid}_${tax.year}`;
              try {
                const remoteTaxUpdate = remoteTaxMap.get(firestoreDocId)?.updatedAt || 0;
                const localTaxUpdate = tax.updatedAt || 0;
                if (localTaxUpdate > remoteTaxUpdate || (localTaxUpdate === 0 && !remoteTaxMap.has(firestoreDocId))) {
                  await setDoc(doc(firestore, path, firestoreDocId), stripUndefined({
                    ...data, userId: user.uid, isDeleted: deleteField(), updatedAt: localTaxUpdate === 0 ? Date.now() : localTaxUpdate
                  }), { merge: true });
                }
              } catch (error) {
                const errRes = handleFirestoreError(error, OperationType.SET, path);
                if (!errRes?.isOfflineError) hasErrors = true;
              }
            }
          }
          await syncCollection('taxYearSettings', liveDb.taxYearSettings, 'taxYearSettings', (remoteData) => ({ ...remoteData }));
        })(),

        // Settings
        (async () => {
          if (isDemoMode()) return;
          const settingsPath = 'userSettings';
          try {
            const settingsSnap = await getDoc(doc(firestore, settingsPath, user.uid));
            if (isDemoMode()) return;
            const localSettings = await liveDb.appSettings.get('main');
            const remoteSettings = settingsSnap.exists() ? settingsSnap.data() as AppSettings : null;
            
            const localUpdated = localSettings?.updatedAt || 0;
            const remoteUpdated = remoteSettings?.updatedAt || 1;
            const isLocalSettingsFromGuest = !localSettings || !localSettings.userId || localSettings.userId === 'guest' || localSettings.userId !== user.uid;

            if (remoteSettings && (isLocalSettingsFromGuest || localUpdated === 0 || remoteUpdated > localUpdated)) {
              await liveDb.appSettings.put({ ...remoteSettings, id: 'main', userId: user.uid });
            } else if (localSettings && (!remoteSettings || localUpdated > remoteUpdated)) {
              await setDoc(doc(firestore, settingsPath, user.uid), stripUndefined({
                ...localSettings, userId: user.uid, updatedAt: localUpdated === 0 ? Date.now() : localUpdated
              }));
              if (isLocalSettingsFromGuest) {
                await liveDb.appSettings.put({ ...localSettings, id: 'main', userId: user.uid });
              }
            }
          } catch (error) {
            const errRes = handleFirestoreError(error, OperationType.GET, settingsPath);
            if (!errRes?.isOfflineError) hasErrors = true;
          }
        })(),

        // Income State
        (async () => {
          if (isDemoMode()) return;
          const incomePath = 'income';
          try {
            const incomeSnap = await getDoc(doc(firestore, incomePath, user.uid));
            if (isDemoMode()) return;
            const localIncomeState = await liveDb.incomeState.get('main');
            let remoteIncome = incomeSnap.exists() ? incomeSnap.data() : null;

            const staleFields = ['appSettings', 'assetTabOrder', 'hiddenAssetTabs', 'privacyLock'];
            const hasStaleFields = staleFields.some(f => remoteIncome && f in remoteIncome);
            if (hasStaleFields && remoteIncome) {
              const cleaned = { ...remoteIncome };
              staleFields.forEach(f => delete cleaned[f]);
              await setDoc(doc(firestore, 'income', user.uid), cleaned);
              remoteIncome = cleaned;
            }

            const localUpdated = localIncomeState?.updatedAt || 0;
            const remoteUpdated = remoteIncome?.updatedAt || 1;
            const isLocalIncomeFromGuest = !localIncomeState || !localIncomeState.userId || localIncomeState.userId === 'guest' || localIncomeState.userId !== user.uid;

            if (remoteIncome && (isLocalIncomeFromGuest || localUpdated === 0 || remoteUpdated > localUpdated)) {
              await liveDb.incomeState.put({ ...remoteIncome, id: 'main', userId: user.uid });
            } else if (localIncomeState && (!remoteIncome || localUpdated > remoteUpdated)) {
              await setDoc(doc(firestore, incomePath, user.uid), stripUndefined({
                ...localIncomeState, userId: user.uid, updatedAt: localUpdated === 0 ? Date.now() : localUpdated
              }));
              if (isLocalIncomeFromGuest) {
                await liveDb.incomeState.put({ ...localIncomeState, id: 'main', userId: user.uid });
              }
            }
          } catch (error) {
            const errRes = handleFirestoreError(error, OperationType.GET, incomePath);
            if (!errRes?.isOfflineError) hasErrors = true;
          }
        })()
      ]);

      try {
        await cleanupDeletedTombstones(user.uid);
      } catch (error) {
        logger.error('Failed to cleanup tombstones:', error);
      }

      if (hasErrors) {
        emitSyncEvent('error', new Error('Partial sync failure'));
      } else {
        emitSyncEvent('success');
      }
    } catch (error) {
      emitSyncEvent('error', error);
      throw error;
    }
  };

  syncPromise = runSync();
  let success = false;
  try {
    await syncPromise;
    success = true;
  } catch (err) {
    logger.error("Sync failed, dropping pending sync to avoid endless loop", err);
  } finally {
    syncPromise = null;
    if (pendingSync) {
      pendingSync = false;
      if (success && !isDemoMode()) {
        syncWithFirebase();
      }
    }
  }
}

