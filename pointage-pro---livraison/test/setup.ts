import { vi } from 'vitest';

// Mock localStorage
const storage = new Map<string, string>();

Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: vi.fn((key: string) => storage.get(key) ?? null),
    setItem: vi.fn((key: string, val: string) => storage.set(key, val)),
    removeItem: vi.fn((key: string) => storage.delete(key)),
    clear: vi.fn(() => storage.clear()),
    length: 0,
    key: vi.fn(() => null),
  },
  writable: true,
  configurable: true,
});

Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: true },
  writable: true,
  configurable: true,
});

(globalThis as any).window = globalThis;
(globalThis as any).window.addEventListener = vi.fn();
(globalThis as any).window.removeEventListener = vi.fn();

beforeEach(() => {
  storage.clear();
});
