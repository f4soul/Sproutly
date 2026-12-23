import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type Dexie from 'dexie';
import {
  __resetModeControllerForTests,
  createRoutedDbProxy,
  enqueueModeTransition,
  getDataMode,
  getDepositDraftStorageKey,
  getInFlightCount,
  isDemoMode,
  registerPreSwitchHook,
  runPreSwitchHooks,
  setDataMode,
  waitForInFlightOperations,
} from '../config/db/mode';

interface FakeTable {
  name: string;
  items: unknown[];
  put(value: unknown): Promise<string>;
  get(id: string): Promise<unknown>;
}

function createFakeDb(dbLabel: string): Dexie {
  const makeTable = (tableName: string): FakeTable => {
    const items: unknown[] = [];
    return {
      name: `${dbLabel}.${tableName}`,
      items,
      put(value: unknown) {
        items.push(value);
        return Promise.resolve(`${dbLabel}:${items.length}`);
      },
      get() {
        return Promise.resolve(items[items.length - 1]);
      },
    };
  };

  return {
    name: dbLabel,
    deposits: makeTable('deposits'),
    cashAssets: makeTable('cashAssets'),
    investmentAssets: makeTable('investmentAssets'),
    cryptoAssets: makeTable('cryptoAssets'),
    taxYearSettings: makeTable('taxYearSettings'),
    appSettings: makeTable('appSettings'),
    banks: makeTable('banks'),
    incomeState: makeTable('incomeState'),
    calendarData: makeTable('calendarData'),
    deletedQueue: makeTable('deletedQueue'),
    transaction(_mode: string, _tables: unknown, fn: () => Promise<unknown>) {
      return fn();
    },
  } as unknown as Dexie;
}

describe('db mode controller & race-safe proxy', () => {
  beforeEach(() => {
    __resetModeControllerForTests('live');
  });

  it('pins table handles to the mode active when the handle was obtained', async () => {
    const liveDb = createFakeDb('LIVE');
    const demoDb = createFakeDb('DEMO');
    const routed = createRoutedDbProxy((mode) => (mode === 'demo' ? demoDb : liveDb));

    // Obtain live handle BEFORE switching to demo
    const liveDepositsHandle = (routed as unknown as { deposits: FakeTable }).deposits;
    setDataMode('demo', { persist: false });
    const demoDepositsHandle = (routed as unknown as { deposits: FakeTable }).deposits;

    await liveDepositsHandle.put({ id: 'live-1' });
    await demoDepositsHandle.put({ id: 'demo-1' });

    assert.deepEqual((liveDb as unknown as { deposits: FakeTable }).deposits.items, [{ id: 'live-1' }]);
    assert.deepEqual((demoDb as unknown as { deposits: FakeTable }).deposits.items, [{ id: 'demo-1' }]);
  });

  it('drains in-flight mutating operations per mode before completing wait', async () => {
    let resolveWrite!: (v: string) => void;
    const delayedLiveDb = {
      deposits: {
        put() {
          return new Promise<string>((resolve) => {
            resolveWrite = resolve;
          });
        },
      },
    } as unknown as Dexie;
    const demoDb = createFakeDb('DEMO');
    const routed = createRoutedDbProxy((mode) => (mode === 'demo' ? demoDb : delayedLiveDb));

    const liveWritePromise = (routed as unknown as { deposits: FakeTable }).deposits.put({ id: 'slow' });
    assert.equal(getInFlightCount('live'), 1);
    assert.equal(getInFlightCount('demo'), 0);

    let drained = false;
    const drainPromise = waitForInFlightOperations('live', 500).then(() => {
      drained = true;
    });

    await Promise.resolve();
    assert.equal(drained, false);

    resolveWrite('ok');
    await liveWritePromise;
    await drainPromise;

    assert.equal(drained, true);
    assert.equal(getInFlightCount('live'), 0);
  });

  it('serializes mode transitions in strict FIFO order even after a failure', async () => {
    const order: string[] = [];

    const first = enqueueModeTransition(async () => {
      order.push('first:start');
      await new Promise((r) => setTimeout(r, 20));
      order.push('first:end');
    });

    const failing = enqueueModeTransition(async () => {
      order.push('failing:start');
      throw new Error('simulated failure');
    });

    const third = enqueueModeTransition(async () => {
      order.push('third:start');
      order.push('third:end');
    });

    await first;
    await assert.rejects(() => failing, /simulated failure/);
    await third;

    assert.deepEqual(order, [
      'first:start',
      'first:end',
      'failing:start',
      'third:start',
      'third:end',
    ]);
  });

  it('isolates deposit draft storage keys and executes pre-switch hooks cleanly', async () => {
    assert.equal(getDepositDraftStorageKey('live'), 'new_deposit_draft');
    assert.equal(getDepositDraftStorageKey('demo'), 'demo_new_deposit_draft');

    setDataMode('demo', { persist: false });
    assert.equal(isDemoMode(), true);
    assert.equal(getDepositDraftStorageKey(), 'demo_new_deposit_draft');

    setDataMode('live', { persist: false });
    assert.equal(getDataMode(), 'live');
    assert.equal(getDepositDraftStorageKey(), 'new_deposit_draft');

    const hookCalls: string[] = [];
    const unregister = registerPreSwitchHook(async (from, to) => {
      hookCalls.push(`${from}->${to}`);
    });
    const unregisterBad = registerPreSwitchHook(async () => {
      throw new Error('hook boom');
    });

    await runPreSwitchHooks('live', 'demo');
    assert.deepEqual(hookCalls, ['live->demo']);

    unregister();
    unregisterBad();
    hookCalls.length = 0;
    await runPreSwitchHooks('demo', 'live');
    assert.deepEqual(hookCalls, []);
  });
});
