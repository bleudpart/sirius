import { demoRequestUrl, demoSession, exitDemo, restoreDemoSession, startDemo } from "./demoMode";
import { savePersonalKeys } from "./apiKeyStorage";
import { persistPersonalKeys } from "./VaultControls";

const guest = { id: "a".repeat(32), token: "test-guest-token", is_demo: true, company_id: "demo_test" };
const originalFetch = global.fetch;
const response = (data, ok = true) => ({ ok, json: async () => data });

afterEach(async () => {
  if (demoSession()) {
    global.fetch = jest.fn().mockResolvedValue(response({ ok: true, cleaned: true }));
    await exitDemo();
  }
  sessionStorage.clear();
  global.fetch = originalFetch;
});

test("all backend requests stay in the sandbox and real key configuration waits for cleanup", async () => {
  global.fetch = jest.fn().mockResolvedValue(response(guest));
  localStorage.setItem("sirius.haccp.establishment", "Mon vrai établissement");
  await startDemo();
  expect(restoreDemoSession()).toEqual(guest);
  expect(demoRequestUrl("http://localhost:8001/api/chat", "http://localhost:8001")).toBe("http://localhost:8001/api/demo/chat");
  expect(demoRequestUrl("http://localhost:8001/api/demo/../chat", "http://localhost:8001")).toBe("http://localhost:8001/api/demo/chat");
  expect(demoRequestUrl("https://external.invalid/api/chat", "http://localhost:8001")).toBe("https://external.invalid/api/chat");
  const validate = jest.fn();
  await expect(persistPersonalKeys({ openai: "personal-key" }, validate)).rejects.toThrow("Quittez la démo");
  expect(validate).not.toHaveBeenCalled();
  await expect(savePersonalKeys({ openai: "personal-key" })).rejects.toThrow("Quittez la démo");
  global.fetch.mockResolvedValue(response({ ok: true, cleaned: true }));
  await exitDemo();
  expect(localStorage.getItem("sirius.haccp.establishment")).toBe("Mon vrai établissement");
  expect(demoSession()).toBeNull();
});

test("a failed or unconfirmed exit keeps the demo active and can be retried", async () => {
  global.fetch = jest.fn().mockResolvedValue(response(guest));
  await startDemo();
  global.fetch.mockResolvedValue(response({ detail: "Nettoyage indisponible" }, false));
  await expect(exitDemo()).rejects.toThrow("Nettoyage indisponible");
  expect(demoSession()).toEqual(guest);
  global.fetch.mockResolvedValue(response({ ok: true }));
  await expect(exitDemo()).rejects.toThrow("nettoyage n’est pas confirmé");
  expect(restoreDemoSession()).toEqual(guest);
  global.fetch.mockResolvedValue(response({ ok: true, cleaned: true }));
  await exitDemo();
  expect(sessionStorage.getItem("sirius_guided_demo")).toBeNull();
});

test("two simultaneous start clicks share one guest session", async () => {
  global.fetch = jest.fn().mockResolvedValue(response(guest));
  const sessions = await Promise.all([startDemo(), startDemo()]);
  expect(sessions).toEqual([guest, guest]);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});
