jest.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isPluginAvailable: () => true },
  registerPlugin: jest.fn(() => ({ list: jest.fn(), read: jest.fn(), remove: jest.fn() })),
}));

import { importNativePhotos } from "./haccpSharedPhotoStore";
import { registerPlugin } from "@capacitor/core";

const mockNative = registerPlugin.mock.results[0].value;

let originalIndexedDB, entries, failWrite;
beforeEach(() => {
  originalIndexedDB = Object.getOwnPropertyDescriptor(window, "indexedDB");
  entries = new Map();
  failWrite = false;
  const db = {
    close: jest.fn(),
    transaction: (name, mode) => {
      const tx = {
        objectStore: () => ({
          getAll: () => ({ result: [...entries.values()] }),
          put: (entry) => {
            if (!failWrite) entries.set(entry.id, entry);
            return { result: entry.id };
          },
        }),
      };
      setTimeout(() => {
        if (mode === "readwrite" && failWrite) {
          tx.error = new Error("quota");
          tx.onabort();
        } else tx.oncomplete();
      }, 0);
      return tx;
    },
  };
  Object.defineProperty(window, "indexedDB", { configurable: true, value: {
    open: () => {
      const request = { result: db };
      setTimeout(() => request.onsuccess(), 0);
      return request;
    },
  } });
  mockNative.list.mockResolvedValue({ photos: [{
    id: "11111111-1111-4111-8111-111111111111", type: "image/jpeg", extension: "jpg", size: 524292, created: 1,
  }] });
  mockNative.read.mockImplementation(async ({ length }) => ({ data: btoa("x".repeat(length)) }));
  mockNative.remove.mockResolvedValue();
});
afterEach(() => {
  if (originalIndexedDB) Object.defineProperty(window, "indexedDB", originalIndexedDB);
  else delete window.indexedDB;
  jest.clearAllMocks();
});

test("native images are transferred in bounded chunks before the private copy is removed", async () => {
  await importNativePhotos();
  expect(mockNative.read.mock.calls.map(([args]) => [args.offset, args.length])).toEqual([[0, 524288], [524288, 4]]);
  expect(entries.values().next().value.file.size).toBe(524292);
  expect(mockNative.remove).toHaveBeenCalledTimes(1);
});

test("a failed browser storage write keeps the native copy for retry", async () => {
  failWrite = true;
  await expect(importNativePhotos()).rejects.toThrow("quota");
  expect(mockNative.remove).not.toHaveBeenCalled();
});
