const fs = require("fs");
const path = require("path");
const vm = require("vm");

function worker() {
  const saved = [];
  const listeners = {};
  const database = {
    createObjectStore: jest.fn(), close: jest.fn(),
    transaction: () => {
      const tx = { objectStore: () => ({ add: (value) => saved.push(value) }) };
      setTimeout(() => tx.oncomplete(), 0);
      return tx;
    },
  };
  const indexedDB = { open: jest.fn(() => {
    const request = { result: database };
    setTimeout(() => { request.onupgradeneeded(); request.onsuccess(); }, 0);
    return request;
  }) };
  const self = { location: { origin: "https://sirius-assistant.fr" }, addEventListener: (name, fn) => { listeners[name] = fn; } };
  const context = {
    self, indexedDB, File, URL,
    crypto: { randomUUID: jest.fn().mockReturnValueOnce("first").mockReturnValueOnce("second") },
    Response: { redirect: (url, status) => ({ url, status }) },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../public/sw.js"), "utf8"), context);
  return { listeners, saved, indexedDB };
}

test("the Cuisine share target stores all photos before redirecting", async () => {
  const { listeners, saved } = worker();
  const files = [new File(["x"], "a.jpg", { type: "image/jpeg" }), new File(["y"], "b.png", { type: "image/png" })];
  let response;
  listeners.fetch({
    request: { method: "POST", url: "https://sirius-assistant.fr/cuisine/share-target",
      formData: async () => ({ getAll: () => files }) },
    respondWith: (promise) => { response = promise; },
  });
  expect(await response).toEqual({ url: "https://sirius-assistant.fr/cuisine?partage=ok", status: 303 });
  expect(saved.map((entry) => entry.file)).toEqual(files);
  expect(saved.map((entry) => entry.id)).toEqual(["first", "second"]);
});

test("invalid or oversized batches are rejected without saving any photos", async () => {
  const { listeners, indexedDB } = worker();
  let response;
  listeners.fetch({
    request: { method: "POST", url: "https://sirius-assistant.fr/cuisine/share-target",
      formData: async () => ({ getAll: () => [new File(["x"], "a.pdf", { type: "application/pdf" })] }) },
    respondWith: (promise) => { response = promise; },
  });
  expect((await response).url).toContain("partage=erreur");
  expect(indexedDB.open).not.toHaveBeenCalled();
});
