import { demoDb, liveDb, initDB } from './schema';
import {
  DEMO_SEED_VERSION,
  enqueueModeTransition,
  getDataMode,
  getDepositDraftStorageKey,
  runPreSwitchHooks,
  setDataMode,
  setSwitchingState,
  waitForInFlightOperations,
} from './mode';
import { stopRealTimeSync, startRealTimeSync, waitForActiveSync } from './full-sync';
import { buildDemoSeedBundle } from '../../data/demoSeed';
import { applyThemeToDom, getInitialTheme, hasSavedThemePreference, Theme } from '../../lib/theme';
import { syncCustomBanksCache } from '../../lib/banks';
import { auth } from '../firebase';
import { logger } from '../../lib/logger';

function clearDemoDepositDraft(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(getDepositDraftStorageKey('demo'));
    }
  } catch {
    // Ignore storage errors
  }
}

async function resolveLiveTheme(): Promise<{ theme: Theme; isManual: boolean }> {
  try {
    if (!liveDb.isOpen()) {
      await liveDb.open();
    }
    const liveSettings = await liveDb.appSettings.get('main');
    if (
      liveSettings?.themeSource === 'manual' &&
      (liveSettings.theme === 'light' || liveSettings.theme === 'dark')
    ) {
      return { theme: liveSettings.theme, isManual: true };
    }
  } catch (err) {
    logger.warn('Could not read live theme, falling back to localStorage/system:', err);
  }
  return { theme: getInitialTheme(), isManual: hasSavedThemePreference() };
}

export async function populateDemoDb(options: { theme?: Theme; referenceDate?: Date } = {}): Promise<Theme> {
  if (!demoDb.isOpen()) {
    await demoDb.open();
  }
  const theme = options.theme ?? (await resolveLiveTheme()).theme;
  const bundle = buildDemoSeedBundle({
    referenceDate: options.referenceDate ?? new Date(),
    theme,
  });

  await demoDb.transaction(
    'rw',
    [
      demoDb.appSettings,
      demoDb.taxYearSettings,
      demoDb.calendarData,
      demoDb.banks,
      demoDb.deposits,
      demoDb.cashAssets,
      demoDb.investmentAssets,
      demoDb.cryptoAssets,
      demoDb.incomeState,
      demoDb.deletedQueue,
    ],
    async () => {
      await demoDb.deposits.clear();
      await demoDb.cashAssets.clear();
      await demoDb.investmentAssets.clear();
      await demoDb.cryptoAssets.clear();
      await demoDb.banks.clear();
      await demoDb.taxYearSettings.clear();
      await demoDb.calendarData.clear();
      await demoDb.incomeState.clear();
      await demoDb.appSettings.clear();
      await demoDb.deletedQueue.clear();

      await demoDb.appSettings.put(bundle.appSettings);
      await demoDb.taxYearSettings.bulkPut(bundle.taxYearSettings);
      await demoDb.calendarData.bulkPut(bundle.calendarData);
      await demoDb.banks.bulkPut(bundle.banks);
      await demoDb.deposits.bulkPut(bundle.deposits);
      await demoDb.cashAssets.bulkPut(bundle.cashAssets);
      await demoDb.investmentAssets.bulkPut(bundle.investmentAssets);
      await demoDb.cryptoAssets.bulkPut(bundle.cryptoAssets);
      await demoDb.incomeState.put(bundle.incomeState);
    }
  );

  clearDemoDepositDraft();
  return theme;
}

async function clearDemoDb(): Promise<void> {
  if (!demoDb.isOpen()) {
    await demoDb.open();
  }
  await demoDb.transaction(
    'rw',
    [
      demoDb.appSettings,
      demoDb.taxYearSettings,
      demoDb.calendarData,
      demoDb.banks,
      demoDb.deposits,
      demoDb.cashAssets,
      demoDb.investmentAssets,
      demoDb.cryptoAssets,
      demoDb.incomeState,
      demoDb.deletedQueue,
    ],
    async () => {
      await demoDb.deposits.clear();
      await demoDb.cashAssets.clear();
      await demoDb.investmentAssets.clear();
      await demoDb.cryptoAssets.clear();
      await demoDb.banks.clear();
      await demoDb.taxYearSettings.clear();
      await demoDb.calendarData.clear();
      await demoDb.incomeState.clear();
      await demoDb.appSettings.clear();
      await demoDb.deletedQueue.clear();
    }
  );
  clearDemoDepositDraft();
}

export async function bootstrapActiveDatabase(): Promise<void> {
  const mode = getDataMode();
  if (mode === 'demo') {
    if (!demoDb.isOpen()) {
      await demoDb.open();
    }
    const demoSettings = await demoDb.appSettings.get('main');
    const depositsCount = await demoDb.deposits.count();
    const isSeedValid =
      demoSettings &&
      demoSettings.demoSeedVersion === DEMO_SEED_VERSION &&
      depositsCount >= 0 &&
      demoSettings.id === 'main';

    if (!isSeedValid) {
      const inheritedTheme = await populateDemoDb();
      applyThemeToDom(inheritedTheme, { persist: false });
    } else if (demoSettings.theme === 'light' || demoSettings.theme === 'dark') {
      applyThemeToDom(demoSettings.theme, { persist: false });
    }
    await syncCustomBanksCache();
    return;
  }

  if (!liveDb.isOpen()) {
    await liveDb.open();
  }
  await initDB(liveDb);
  await syncCustomBanksCache();
}

export async function enterDemoMode(): Promise<void> {
  return enqueueModeTransition(async () => {
    const fromMode = getDataMode();
    if (fromMode === 'demo') {
      return;
    }

    setSwitchingState(true, 'enter');
    try {
      // 1. Flush debounced writes in live contexts (e.g., IncomeContext)
      await runPreSwitchHooks('live', 'demo');
      // 2. Drain pending live IndexedDB mutations
      await waitForInFlightOperations('live');
      // 3. Stop Firestore real-time listeners and await any running sync
      stopRealTimeSync();
      await waitForActiveSync();

      // 4. Inherit live theme cleanly without overwriting real localStorage.theme
      const { theme: inheritedTheme } = await resolveLiveTheme();
      // 5. Always populate a fresh sandbox seed on entering demo
      await populateDemoDb({ theme: inheritedTheme });

      // 6. Switch active mode & bump epoch to remount Layout and re-subscribe contexts
      setDataMode('demo', { persist: true, bumpEpoch: true });
      await syncCustomBanksCache();
      applyThemeToDom(inheritedTheme, { persist: false });
    } catch (err) {
      logger.error('Failed to enter demo mode:', err);
      throw err;
    } finally {
      setSwitchingState(false, null);
    }
  });
}

export async function resetDemoSandbox(): Promise<void> {
  return enqueueModeTransition(async () => {
    if (getDataMode() !== 'demo') return;

    setSwitchingState(true, 'reset');
    try {
      await runPreSwitchHooks('demo', 'demo');
      await waitForInFlightOperations('demo');

      const { theme: inheritedTheme } = await resolveLiveTheme();
      await populateDemoDb({ theme: inheritedTheme });

      setDataMode('demo', { persist: true, bumpEpoch: true });
      await syncCustomBanksCache();
      applyThemeToDom(inheritedTheme, { persist: false });
    } catch (err) {
      logger.error('Failed to reset demo sandbox:', err);
      throw err;
    } finally {
      setSwitchingState(false, null);
    }
  });
}

export async function exitDemoMode(): Promise<void> {
  return enqueueModeTransition(async () => {
    if (getDataMode() !== 'demo') return;

    setSwitchingState(true, 'exit');
    try {
      await runPreSwitchHooks('demo', 'live');
      await waitForInFlightOperations('demo');
      await clearDemoDb();

      // Ensure liveDb is initialized
      if (!liveDb.isOpen()) {
        await liveDb.open();
      }
      await initDB(liveDb);

      // Restore live mode & theme
      setDataMode('live', { persist: true, bumpEpoch: true });
      await syncCustomBanksCache();

      const { theme: liveTheme, isManual } = await resolveLiveTheme();
      applyThemeToDom(liveTheme, { persist: isManual });

      // Resume Firestore real-time sync if user is signed in
      const currentUser = auth.currentUser;
      if (currentUser) {
        startRealTimeSync(currentUser);
      }
    } catch (err) {
      logger.error('Failed to exit demo mode:', err);
      throw err;
    } finally {
      setSwitchingState(false, null);
    }
  });
}
