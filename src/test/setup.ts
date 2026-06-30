import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";

Object.defineProperty(globalThis, "navigator", {
  value: {
    storage: {
      estimate: async () => ({ usage: 0, quota: 1024 * 1024 * 100 })
    }
  },
  configurable: true
});
