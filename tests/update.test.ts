import { beforeEach, expect, test, vi } from 'vitest';

interface Hooks {
  onNeedRefresh?: () => void;
  onRegisteredSW?: (url: string, reg: unknown) => void;
}
let hooks: Hooks = {};
const order: string[] = [];
const apply = vi.fn((reload?: boolean) => {
  order.push(`reload:${String(reload)}`);
  return Promise.resolve();
});
const flush = vi.fn(() => {
  order.push('flush');
  return Promise.resolve();
});
vi.mock('virtual:pwa-register', () => ({
  registerSW: (options: Hooks) => {
    hooks = options;
    return apply;
  },
}));
vi.mock('../src/save/device', () => ({ gameSave: () => Promise.resolve({ flush }) }));

type Update = typeof import('../src/platform/update');
let update: Update;

beforeEach(async () => {
  vi.resetModules();
  apply.mockClear();
  flush.mockClear();
  order.length = 0;
  hooks = {};
  update = await import('../src/platform/update');
});

test('a waiting version at a safe moment flushes the save, then reloads', async () => {
  update.startUpdates();
  update.setSafe(true);
  hooks.onNeedRefresh?.();
  await vi.waitFor(() => expect(apply).toHaveBeenCalledWith(true));
  expect(order).toEqual(['flush', 'reload:true']);
});

test('a waiting version that is not safe waits until setSafe(true)', async () => {
  update.startUpdates();
  update.setSafe(false);
  hooks.onNeedRefresh?.();
  await Promise.resolve();
  expect(apply).not.toHaveBeenCalled();
  expect(flush).not.toHaveBeenCalled();
  update.setSafe(true);
  await vi.waitFor(() => expect(apply).toHaveBeenCalledWith(true));
  expect(order).toEqual(['flush', 'reload:true']);
});

test('no waiting version means no reload', async () => {
  update.startUpdates();
  update.setSafe(true);
  update.setSafe(false);
  update.setSafe(true);
  await Promise.resolve();
  expect(apply).not.toHaveBeenCalled();
  expect(flush).not.toHaveBeenCalled();
});

test('checks for updates when the page shows again and every 10 minutes, ignoring failures', async () => {
  update.startUpdates();
  const listeners: Record<string, () => void> = {};
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener: (name: string, fn: () => void) => {
      listeners[name] = fn;
    },
  });
  vi.useFakeTimers();
  const reg = { update: vi.fn(() => Promise.reject(new Error('offline'))) };
  hooks.onRegisteredSW?.('sw.js', reg);
  listeners.visibilitychange?.();
  expect(reg.update).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(10 * 60 * 1000);
  expect(reg.update).toHaveBeenCalledTimes(2);
  await Promise.resolve();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
