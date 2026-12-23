import type Dexie from 'dexie';
import type { Table, Transaction } from 'dexie';
import { logger } from '../../lib/logger';

export type DataMode = 'live' | 'demo';
export type SwitchingAction = 'enter' | 'reset' | 'exit' | null;

export const DATA_MODE_STORAGE_KEY = 'sproutly_data_mode';
export const DEMO_SEED_VERSION = 2;
export const DEMO_USER_ID = 'demo';

export interface ModeSnapshot {
  mode: DataMode;
  isDemo: boolean;
  isSwitching: boolean;
  switchingAction: SwitchingAction;
  epoch: number;
}

type ModeListener = () => void;
type PreSwitchHook = (fromMode: DataMode, toMode: DataMode) => void | Promise<void>;

function readInitialMode(): DataMode {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(DATA_MODE_STORAGE_KEY) === 'demo' ? 'demo' : 'live';
    }
  } catch {
    // Storage unavailable
  }
  return 'live';
}

let currentMode: DataMode = readInitialMode();
let currentIsSwitching = false;
let currentSwitchingAction: SwitchingAction = null;
let currentEpoch = 0;

let cachedSnapshot: ModeSnapshot = {
  mode: currentMode,
  isDemo: currentMode === 'demo',
  isSwitching: false,
  switchingAction: null,
  epoch: 0,
};

const listeners = new Set<ModeListener>();
const preSwitchHooks = new Set<PreSwitchHook>();
const inFlightOpsByMode: Record<DataMode, Set<Promise<void>>> = {
  live: new Set<Promise<void>>(),
  demo: new Set<Promise<void>>(),
};

let transitionChain: Promise<void> = Promise.resolve();

function updateSnapshotAndNotify() {
  cachedSnapshot = {
    mode: currentMode,
    isDemo: currentMode === 'demo',
    isSwitching: currentIsSwitching,
    switchingAction: currentSwitchingAction,
    epoch: currentEpoch,
  };
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (err) {
      logger.error('Mode listener notification failed:', err);
    }
  });
}

export function getDataMode(): DataMode {
  return currentMode;
}

export function isDemoMode(): boolean {
  return currentMode === 'demo';
}

export function isModeSwitching(): boolean {
  return currentIsSwitching;
}

export function getModeEpoch(): number {
  return currentEpoch;
}

export function getModeSnapshot(): ModeSnapshot {
  return cachedSnapshot;
}

export function subscribeDataMode(listener: ModeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function registerPreSwitchHook(hook: PreSwitchHook): () => void {
  preSwitchHooks.add(hook);
  return () => {
    preSwitchHooks.delete(hook);
  };
}

export async function runPreSwitchHooks(fromMode: DataMode, toMode: DataMode): Promise<void> {
  const hooks = Array.from(preSwitchHooks);
  if (hooks.length === 0) return;
  await Promise.allSettled(
    hooks.map(async (hook) => {
      try {
        await hook(fromMode, toMode);
      } catch (err) {
        logger.error('Pre-switch hook failed:', err);
      }
    })
  );
}

export function setDataMode(nextMode: DataMode, options: { persist?: boolean; bumpEpoch?: boolean } = {}): void {
  const { persist = true, bumpEpoch = true } = options;
  currentMode = nextMode;
  if (persist) {
    try {
      if (typeof localStorage !== 'undefined') {
        if (nextMode === 'demo') {
          localStorage.setItem(DATA_MODE_STORAGE_KEY, 'demo');
        } else {
          localStorage.removeItem(DATA_MODE_STORAGE_KEY);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  if (bumpEpoch) {
    currentEpoch += 1;
  }
  updateSnapshotAndNotify();
}

export function bumpModeEpoch(): void {
  currentEpoch += 1;
  updateSnapshotAndNotify();
}

export function setSwitchingState(isSwitching: boolean, action: SwitchingAction = null): void {
  currentIsSwitching = isSwitching;
  currentSwitchingAction = isSwitching ? action : null;
  updateSnapshotAndNotify();
}

export function getDepositDraftStorageKey(mode: DataMode = currentMode): string {
  return mode === 'demo' ? 'demo_new_deposit_draft' : 'new_deposit_draft';
}

export function trackModeOperation<P extends PromiseLike<unknown>>(mode: DataMode, op: P): P {
  const bucket = inFlightOpsByMode[mode];
  let settlement!: Promise<void>;
  settlement = new Promise<void>((resolve) => {
    const finish = () => {
      bucket.delete(settlement);
      resolve();
    };
    op.then(finish, finish);
  });
  bucket.add(settlement);
  // Return original promise/Dexie.Promise untouched to preserve Dexie PSD zones
  return op;
}

export function getInFlightCount(mode: DataMode): number {
  return inFlightOpsByMode[mode].size;
}

export async function waitForInFlightOperations(mode: DataMode, timeoutMs = 4000): Promise<void> {
  const bucket = inFlightOpsByMode[mode];
  if (bucket.size === 0) return;

  const deadline = Date.now() + timeoutMs;
  while (bucket.size > 0) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      logger.warn(`Timed out waiting for ${bucket.size} in-flight ${mode} DB operation(s).`);
      return;
    }
    const snapshot = Array.from(bucket);
    await Promise.race([
      Promise.allSettled(snapshot),
      new Promise<void>((resolve) => setTimeout(resolve, remaining)),
    ]);
  }
}

export function enqueueModeTransition<T>(task: () => Promise<T>): Promise<T> {
  const run = transitionChain.then(() => task(), () => task());
  transitionChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof (value as PromiseLike<unknown>).then === 'function'
  );
}

const MUTATING_TABLE_METHODS = new Set([
  'add',
  'put',
  'delete',
  'update',
  'clear',
  'bulkAdd',
  'bulkPut',
  'bulkDelete',
  'modify',
]);

const TABLE_PROPERTIES = new Set([
  'deposits',
  'cashAssets',
  'investmentAssets',
  'cryptoAssets',
  'taxYearSettings',
  'appSettings',
  'banks',
  'incomeState',
  'calendarData',
  'deletedQueue',
]);

/**
 * Wraps a concrete Dexie Table pinned to a specific DataMode.
 * Every method invoked on this handle executes strictly against the concrete
 * table from the mode active when the handle was obtained, and mutating calls
 * are registered in `inFlightOpsByMode[pinnedMode]` without wrapping Dexie.Promise.
 */
export function createModeBoundTableProxy<T, TKey>(
  table: Table<T, TKey>,
  pinnedMode: DataMode
): Table<T, TKey> {
  return new Proxy(table, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function') {
        return value;
      }
      const methodName = typeof prop === 'string' ? prop : '';
      return (...args: unknown[]) => {
        const result = (value as (...a: unknown[]) => unknown).apply(target, args);
        if (MUTATING_TABLE_METHODS.has(methodName) && isPromiseLike(result)) {
          return trackModeOperation(pinnedMode, result);
        }
        return result;
      };
    },
  });
}

/**
 * Creates a race-safe proxy routing `db.<tableName>` and `db.transaction(...)`
 * to whichever concrete Dexie instance is active at call start, pinning each
 * handle/transaction strictly to that instance so an in-flight async call never
 * crosses over between live and demo databases after a mode switch.
 */
export function createRoutedDbProxy<T extends Dexie>(
  getDb: (mode: DataMode) => T
): T {
  const placeholder = {} as T;
  return new Proxy(placeholder, {
    get(_target, prop) {
      const pinnedMode = currentMode;
      const targetDb = getDb(pinnedMode);

      if (typeof prop === 'string' && TABLE_PROPERTIES.has(prop)) {
        const concreteTable = (targetDb as Record<string, unknown>)[prop] as Table<unknown, unknown>;
        return createModeBoundTableProxy(concreteTable, pinnedMode);
      }

      if (prop === 'transaction') {
        return (...args: unknown[]) => {
          const result = (targetDb.transaction as (...a: unknown[]) => Promise<Transaction>).apply(
            targetDb,
            args
          );
          if (isPromiseLike(result)) {
            return trackModeOperation(pinnedMode, result);
          }
          return result;
        };
      }

      const value = Reflect.get(targetDb as object, prop, targetDb);
      if (typeof value === 'function') {
        return value.bind(targetDb);
      }
      return value;
    },
  });
}

/**
 * Test-only reset helper for deterministic unit tests.
 */
export function __resetModeControllerForTests(initialMode: DataMode = 'live'): void {
  currentMode = initialMode;
  currentIsSwitching = false;
  currentSwitchingAction = null;
  currentEpoch = 0;
  inFlightOpsByMode.live.clear();
  inFlightOpsByMode.demo.clear();
  preSwitchHooks.clear();
  transitionChain = Promise.resolve();
  updateSnapshotAndNotify();
}
