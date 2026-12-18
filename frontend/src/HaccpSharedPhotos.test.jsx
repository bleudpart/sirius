import { act } from "react";
import { createRoot } from "react-dom/client";
import { TextEncoder } from "util";
import HaccpSharedPhotos from "./HaccpSharedPhotos";
import * as store from "./haccpSharedPhotoStore";

jest.mock("./haccpSharedPhotoStore", () => ({
  listSharedPhotos: jest.fn(), importNativePhotos: jest.fn(), putSharedPhoto: jest.fn(),
  setSharedPhotoType: jest.fn(), bindSharedPhoto: jest.fn(), deleteSharedPhoto: jest.fn(),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;
let host, root, entries, previousCrypto, previousEncoder, previousFetch, previousIndexedDb;
const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];

beforeEach(() => {
  previousCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  previousIndexedDb = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  previousEncoder = globalThis.TextEncoder;
  previousFetch = globalThis.fetch;
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: {
    subtle: { digest: jest.fn().mockResolvedValue(new Uint8Array([1, 2, 3]).buffer) },
  } });
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: {} });
  globalThis.TextEncoder = TextEncoder;
  URL.createObjectURL = jest.fn(() => "blob:photo");
  URL.revokeObjectURL = jest.fn();
  entries = ids.map((id, index) => ({ id, created: index, file: new File(["x"], `${index}.jpg`, { type: "image/jpeg" }) }));
  store.importNativePhotos.mockResolvedValue();
  store.listSharedPhotos.mockImplementation(async () => entries.map((entry) => ({ ...entry })));
  store.setSharedPhotoType.mockImplementation(async (id, type) => { entries = entries.map((entry) => entry.id === id ? { ...entry, type } : entry); });
  store.bindSharedPhoto.mockImplementation(async (id, type, restaurant, owner) => {
    const photo = entries.find((entry) => entry.id === id);
    if (photo.binding && (photo.binding.restaurant !== restaurant || photo.binding.owner !== owner)) throw new Error("Autre établissement");
    const bound = { ...photo, binding: { type, restaurant, owner } };
    entries = entries.map((entry) => entry.id === id ? bound : entry);
    return bound;
  });
  store.putSharedPhoto.mockImplementation(async (photo) => { entries = entries.map((entry) => entry.id === photo.id ? photo : entry); });
  store.deleteSharedPhoto.mockImplementation(async (id) => { entries = entries.filter((entry) => entry.id !== id); });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  if (previousCrypto) Object.defineProperty(globalThis, "crypto", previousCrypto);
  if (previousIndexedDb) Object.defineProperty(globalThis, "indexedDB", previousIndexedDb);
  else delete globalThis.indexedDB;
  globalThis.TextEncoder = previousEncoder;
  globalThis.fetch = previousFetch;
  jest.clearAllMocks();
});

async function choose(index, value) {
  const select = host.querySelectorAll("select")[index];
  select.value = value;
  await act(async () => select.dispatchEvent(new Event("change", { bubbles: true })));
}

test("each shared photo gets its own type and is sent only on request", async () => {
  globalThis.fetch = jest.fn(async (url) => ({
    ok: true, json: async () => url.endsWith("/documents")
      ? { id: ids[1], type_document: "bon_livraison", restaurant_name: "Restaurant A", lignes: [], incertitudes: [], reference: "BL42" }
      : { id: 12, nom_produit: "Lait", conforme_reception: true },
  }));
  await act(async () => root.render(<HaccpSharedPhotos establishmentName="Restaurant A" kitchenToken="secret-qr" />));
  await choose(0, "etiquette");
  await choose(1, "document");
  expect(globalThis.fetch).not.toHaveBeenCalled();
  await act(async () => host.querySelectorAll("li")[0].querySelector("button").click());
  await act(async () => host.querySelectorAll("li")[1].querySelector("button").click());
  expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  expect(globalThis.fetch.mock.calls[0][0]).toMatch(/etiquettes\/scan$/);
  expect(globalThis.fetch.mock.calls[1][0]).toMatch(/receptions\/documents$/);
  expect(globalThis.fetch.mock.calls.map(([, options]) => options.body.get("capture_id"))).toEqual(ids);
  expect(globalThis.fetch.mock.calls[0][1].headers["X-Sirius-Cuisine"]).toBe("secret-qr");
  expect(entries.every((entry) => entry.file === null && entry.result)).toBe(true);
  expect(host.textContent).toContain("Lait");
  expect(host.textContent).toContain("BL42");
});

test("a failed request retains its photo and retry identity; another establishment is refused", async () => {
  globalThis.fetch = jest.fn().mockRejectedValueOnce(new Error("réseau")).mockResolvedValue({
    ok: true, json: async () => ({ id: 12, nom_produit: "Lait", conforme_reception: true }),
  });
  await act(async () => root.render(<HaccpSharedPhotos establishmentName="Restaurant A" kitchenToken="qr" />));
  await choose(0, "etiquette");
  await act(async () => host.querySelectorAll("li")[0].querySelector("button").click());
  expect(host.textContent).toContain("réseau");
  expect(entries[0].file).not.toBeNull();
  expect(host.querySelector("select").disabled).toBe(true);
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
  await act(async () => host.querySelectorAll("li")[0].querySelectorAll("button")[1].click());
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("doublon"));
  confirm.mockRestore();
  await act(async () => root.render(<HaccpSharedPhotos establishmentName="Restaurant B" kitchenToken="qr" />));
  await act(async () => host.querySelectorAll("li")[0].querySelector("button").click());
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  await act(async () => root.render(<HaccpSharedPhotos establishmentName="Restaurant A" kitchenToken="qr" />));
  await act(async () => host.querySelectorAll("li")[0].querySelector("button").click());
  expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  expect(globalThis.fetch.mock.calls.map(([, options]) => options.body.get("capture_id"))).toEqual([ids[0], ids[0]]);
  expect(entries[0].file).toBeNull();
});

test("already imported photos remain usable when importing the rest fails", async () => {
  store.importNativePhotos.mockRejectedValueOnce(new Error("espace insuffisant"));
  await act(async () => root.render(<HaccpSharedPhotos establishmentName="Restaurant A" kitchenToken="qr" />));
  expect(host.textContent).toContain("espace insuffisant");
  expect(host.querySelectorAll("select")).toHaveLength(2);
});
