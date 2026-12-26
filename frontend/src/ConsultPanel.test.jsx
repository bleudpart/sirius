import { act } from "react";
import { createRoot } from "react-dom/client";
import ConsultPanel from "./ConsultPanel";
import PrometheePanel from "./PrometheePanel";
import { BACKEND_BASE_URL } from "./lib/api";

jest.mock("./MythosBackdrop", () => () => null);
jest.mock("./voice", () => ({
  speakAsCharacter: jest.fn(),
  cancelSpeech: jest.fn(),
}));
jest.mock("./apiKeyStorage", () => ({ loadApiKeys: () => ({}), assertSecureKeyTransport: jest.fn() }));

const originalFetch = global.fetch;
let host;
let root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ history: [] }),
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  global.fetch = originalFetch;
});

test.each([["SOLON#", "solon"], ["PROMÉTHÉE#", "promethee"]])(
  "%s loads its portrait from the backend rather than the Android WebView",
  async (module, slug) => {
    await act(async () => root.render(<ConsultPanel module={module} onClose={() => {}} />));
    expect(host.querySelector(`[data-testid="${slug}-portrait"]`).getAttribute("src")).toBe(
      `${BACKEND_BASE_URL}/api/mythos/img/${slug}.jpg`,
    );
    expect(global.fetch).toHaveBeenCalledWith(
      `${BACKEND_BASE_URL}/api/mythos/consult/history?module=${encodeURIComponent(module)}`,
    );
  },
);

test("Prométhée signale un historique indisponible et permet de le recharger", async () => {
  let available = false;
  global.fetch = jest.fn(async () => available
    ? { ok: true, json: async () => ({ history: [{ id: "1", q: "Projet test", a: "Plan test", date: "2026-01-01" }] }) }
    : { ok: false, json: async () => ({ detail: "Indisponible" }) });
  await act(async () => root.render(<PrometheePanel onClose={() => {}} />));
  const history = host.querySelector('[data-testid="promethee-history"]');
  expect(history.textContent).toContain("Impossible de charger l’historique");
  expect(history.textContent).not.toContain("Aucune consultation enregistrée");
  available = true;
  await act(async () => [...history.querySelectorAll("button")].find((button) => button.textContent === "Réessayer").click());
  const load = host.querySelector('[data-testid="promethee-history-load"]');
  expect(load.tagName).toBe("BUTTON");
  await act(async () => load.click());
  expect(host.querySelector('[data-testid="promethee-consult-input"]').value).toBe("Projet test");
  expect(host.querySelector('[data-testid="promethee-consult-answer"]').textContent).toBe("Plan test");
  expect(global.fetch.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
});

test("Prométhée signale un échec de suppression sans faire disparaître l'entrée", async () => {
  global.fetch = jest.fn(async (url, options = {}) => options.method === "DELETE"
    ? { ok: false }
    : { ok: true, json: async () => ({ history: [{ id: "1", q: "Projet test", a: "Plan test", date: "2026-01-01" }] }) });
  await act(async () => root.render(<PrometheePanel onClose={() => {}} />));
  const remove = host.querySelector('[data-testid="promethee-history-del"]');
  await act(async () => remove.click());
  await act(async () => remove.click());
  expect(host.querySelector('[data-testid="promethee-notice"]').textContent).toContain("Impossible de supprimer");
  expect(host.querySelector('[data-testid="promethee-history-row"]')).not.toBeNull();
});

test("une erreur ne devient pas un plan et le PDF garde la question associée au résultat", async () => {
  let fail = true;
  global.fetch = jest.fn(async (url, options = {}) => {
    if (String(url).endsWith("/mythos/consult/pdf")) return { ok: true, blob: async () => new Blob(["pdf"]) };
    if (String(url).endsWith("/mythos/consult") && options.method === "POST") {
      return fail
        ? { ok: false, json: async () => ({ detail: "Consultation indisponible." }) }
        : { ok: true, json: async () => ({ reponse: "Plan vérifié par l’utilisateur" }) };
    }
    return { ok: true, json: async () => ({ history: [] }) };
  });

  const createObjectURL = URL.createObjectURL;
  const revokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => "blob:test");
  URL.revokeObjectURL = jest.fn();
  const clickLink = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  jest.useFakeTimers();
  try {
    await act(async () => root.render(<PrometheePanel onClose={() => {}} />));
    const input = host.querySelector('[data-testid="promethee-consult-input"]');
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
    await act(async () => { setValue.call(input, "Projet initial"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => host.querySelector('[data-testid="promethee-consult-btn"]').click());
    expect(host.querySelector('[role="alert"]').textContent).toContain("Consultation indisponible");
    expect(host.querySelector('[data-testid="promethee-export-pdf-btn"]')).toBeNull();
    fail = false;
    await act(async () => host.querySelector('[data-testid="promethee-consult-btn"]').click());
    await act(async () => { setValue.call(input, "Projet modifié"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(host.querySelector('[data-testid="promethee-result-question"]').textContent).toContain("Projet initial");
    await act(async () => host.querySelector('[data-testid="promethee-export-pdf-btn"]').click());
    const [, options] = global.fetch.mock.calls.find(([url]) => String(url).endsWith("/mythos/consult/pdf"));
    expect(JSON.parse(options.body)).toMatchObject({ question: "Projet initial", reponse: "Plan vérifié par l’utilisateur" });
    expect(clickLink).toHaveBeenCalledTimes(1);
    jest.runOnlyPendingTimers();
  } finally {
    jest.useRealTimers();
    clickLink.mockRestore();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  }
});

test.each([
  ["SOLON#", "solon", () => <ConsultPanel module="SOLON#" onClose={() => {}} />],
  ["PROMÉTHÉE#", "promethee", () => <PrometheePanel onClose={() => {}} />],
])("%s envoie la consultation avec les réglages SMTP enregistrés dans Thémis", async (module, slug, panel) => {
  localStorage.setItem("themis_keys", JSON.stringify({
    smtp_host: " smtp.example.test ", smtp_port: "465", smtp_user: "user@example.test",
    smtp_pass: "test-password", smtp_from: "sender@example.test", smtp_name: "Atelier test",
  }));
  global.fetch = jest.fn(async (url, options = {}) => {
    if (options.method === "POST") return { ok: true, json: async () => ({}) };
    return { ok: true, json: async () => ({ history: [{ id: "1", q: "Question initiale", a: "Réponse test", date: "2026-01-01" }] }) };
  });
  await act(async () => root.render(panel()));
  await act(async () => host.querySelector(`[data-testid="${slug}-history-mail"]`).click());
  const to = host.querySelector(`[data-testid="${slug}-mail-to"]`);
  const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  await act(async () => { setValue.call(to, "destinataire@example.test"); to.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => host.querySelector(`[data-testid="${slug}-mail-send-btn"]`).click());
  const [, options] = global.fetch.mock.calls.find(([url]) => String(url).endsWith("/mythos/consult/email"));
  expect(JSON.parse(options.body)).toMatchObject({
    module, question: "Question initiale", reponse: "Réponse test", to: "destinataire@example.test",
    smtp: { host: "smtp.example.test", port: 465, user: "user@example.test", password: "test-password",
      from_email: "sender@example.test", from_name: "Atelier test" },
  });
});

test("Prométhée signale une configuration absente ou modifiée avant l'envoi", async () => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({
    history: [{ id: "1", q: "Projet", a: "Plan", date: "2026-01-01" }],
  }) }));
  await act(async () => root.render(<PrometheePanel onClose={() => {}} />));
  const open = () => host.querySelector('[data-testid="promethee-history-mail"]').click();
  await act(async () => open());
  expect(host.querySelector('[data-testid="promethee-notice"]').textContent).toContain("THÉMIS");
  expect(host.querySelector('[data-testid="promethee-mail-form"]')).toBeNull();
  localStorage.setItem("themis_keys", JSON.stringify({ smtp_host: "smtp.example.test" }));
  await act(async () => open());
  const to = host.querySelector('[data-testid="promethee-mail-to"]');
  const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  await act(async () => { setValue.call(to, "destinataire@example.test"); to.dispatchEvent(new Event("input", { bubbles: true })); });
  localStorage.setItem("themis_keys", "{");
  await act(async () => host.querySelector('[data-testid="promethee-mail-send-btn"]').click());
  expect(host.querySelector('[data-testid="promethee-notice"]').textContent).toContain("Impossible de lire les réglages SMTP");
  expect(global.fetch.mock.calls.some(([url]) => String(url).endsWith("/mythos/consult/email"))).toBe(false);
});
