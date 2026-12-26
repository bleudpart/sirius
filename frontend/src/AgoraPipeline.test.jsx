import React, { act } from "react";
import { createRoot } from "react-dom/client";
import AgoraPipeline from "./AgoraPipeline";

jest.mock("@/voice", () => ({ speakAsCharacter: jest.fn(), cancelSpeech: jest.fn() }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const DEAL = { id: "deal-1", nom: "Jeanne", entreprise: "Bistrot Azur", valeur: 1200, etape: "PROPOSITION", note: "", relance: "2020-01-01" };
let host;
let root;
let pdfReply;

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, headers: new Headers() });

beforeEach(() => {
  localStorage.clear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  URL.createObjectURL = jest.fn(() => "blob:proposition");
  URL.revokeObjectURL = jest.fn();
  global.fetch = jest.fn(async (url) => {
    if (url.endsWith("/agora/deals")) return json({ deals: [DEAL], stages: ["PROSPECTION", "PROPOSITION", "GAGNÉ", "PERDU"] });
    if (url.endsWith("/agora/deals/deal-1/pdf")) return pdfReply();
    if (url.endsWith("/agora/objectif")) return json({ montant: 0 });
    return json({});
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

test("télécharge la proposition PDF du deal, avec repli HTML imprimable et message d'erreur", async () => {
  const names = [];
  const clickLink = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function record() { names.push(this.download); });
  await act(async () => root.render(<AgoraPipeline onClose={() => {}} />));
  const button = () => host.querySelector('[data-testid="agora-proposal-pdf-deal-1"]');

  pdfReply = () => ({ ok: true, headers: new Headers({ "content-type": "application/pdf" }), blob: async () => new Blob(["%PDF"]) });
  await act(async () => button().click());
  pdfReply = () => ({ ok: true, headers: new Headers({ "content-type": "text/html; charset=utf-8" }), blob: async () => new Blob(["<html>"]) });
  await act(async () => button().click());
  expect(names).toEqual(["proposition-Bistrot Azur.pdf", "proposition-Bistrot Azur.html"]);

  pdfReply = () => json({ detail: "Deal introuvable." }, 404);
  await act(async () => button().click());
  expect(host.querySelector('[data-testid="agora-error"]').textContent).toBe("Deal introuvable.");
  clickLink.mockRestore();
});

test("la démo montre directement la proposition et masque les mutations et appels payants", async () => {
  await act(async () => root.render(<AgoraPipeline guidedDemo />));
  expect(host.querySelectorAll(".ag-col")).toHaveLength(1);
  expect(host.querySelector('[data-testid="agora-proposal-pdf-deal-1"]')).not.toBeNull();
  for (const name of ["agora-view-coach", "agora-view-paiements", "agora-add-form", "agora-del-deal-1",
    "agora-prev-deal-1", "agora-next-deal-1", "agora-export-csv", "agora-relancer-deal-1"]) {
    expect(host.querySelector(`[data-testid="${name}"]`)).toBeNull();
  }
  expect(global.fetch.mock.calls.some(([url]) => url.includes("/payments"))).toBe(false);
});

test("les relances d'impayés utilisent Thémis et restent uniquement manuelles", async () => {
  localStorage.setItem("themis_keys", JSON.stringify({ smtp_host: "smtp.example.test", smtp_user: "test@example.test", smtp_pass: "test-password" }));
  const originalFetch = global.fetch;
  let finishReminder;
  const pendingReminder = new Promise((resolve) => { finishReminder = resolve; });
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url.endsWith("/payments/transactions")) return json({ transactions: [{
      session_id: "session-12345678", payment_status: "pending", deal_nom: "Jeanne",
      deal_email: "client@example.test", amount: 1200, percent: 100, created_at: "2020-01-01",
    }] });
    if (url.endsWith("/payments/remind")) return pendingReminder;
    return originalFetch(url, options);
  });
  await act(async () => root.render(<AgoraPipeline onClose={() => {}} />));
  await act(async () => host.querySelector('[data-testid="agora-view-paiements"]').click());
  expect(host.querySelector('[data-testid="agora-payments-view"]').textContent).toContain("uniquement lorsque vous cliquez");
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith("/payments/remind"))).toBe(false);
  await act(async () => host.querySelector('[data-testid="agora-remind-12345678"]').click());
  expect(host.querySelector('[data-testid="agora-remind-12345678"]').disabled).toBe(true);
  await act(async () => host.querySelector('[data-testid="agora-remind-12345678"]').click());
  expect(global.fetch.mock.calls.filter(([url]) => url.endsWith("/payments/remind"))).toHaveLength(1);
  const [, options] = global.fetch.mock.calls.find(([url]) => url.endsWith("/payments/remind"));
  expect(JSON.parse(options.body)).toMatchObject({
    session_id: "session-12345678",
    smtp: { host: "smtp.example.test", port: 587, user: "test@example.test", password: "test-password" },
  });
  await act(async () => finishReminder(json({ to: "client@example.test" })));
  expect(host.querySelector('[data-testid="agora-remind-12345678"]').disabled).toBe(false);
  expect(host.querySelector('[data-testid="agora-tx-msg"]').textContent).toContain("Relance envoyée");
});

test("une relance commerciale demande un aperçu modifiable avant l'envoi", async () => {
  localStorage.setItem("themis_keys", JSON.stringify({ smtp_host: "smtp.example.test", smtp_from: "test@example.test" }));
  const originalFetch = global.fetch;
  let finishReminder;
  const pendingReminder = new Promise((resolve) => { finishReminder = resolve; });
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url.endsWith("/agora/deals")) return json({ deals: [{ ...DEAL, email: "client@example.test", relance: "2020-01-01" }], stages: ["PROPOSITION"] });
    if (url.endsWith("/agora/deals/deal-1/relance")) return pendingReminder;
    return originalFetch(url, options);
  });
  await act(async () => root.render(<AgoraPipeline onClose={() => {}} />));
  await act(async () => host.querySelector('[data-testid="agora-relancer-deal-1"]').click());
  expect(host.querySelector('[data-testid="agora-relance-preview"]').textContent).toContain("client@example.test");
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith("/agora/deals/deal-1/relance"))).toBe(false);
  const message = host.querySelector('[data-testid="agora-relance-message"]');
  const setValue = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
  await act(async () => { setValue.call(message, "Message vérifié"); message.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => host.querySelector('[data-testid="agora-relance-confirm"]').click());
  expect(host.querySelector('[data-testid="agora-relance-confirm"]').disabled).toBe(true);
  await act(async () => host.querySelector('[data-testid="agora-relance-confirm"]').click());
  expect(global.fetch.mock.calls.filter(([url]) => url.endsWith("/agora/deals/deal-1/relance"))).toHaveLength(1);
  const [, options] = global.fetch.mock.calls.find(([url]) => url.endsWith("/agora/deals/deal-1/relance"));
  expect(JSON.parse(options.body)).toMatchObject({
    smtp: { host: "smtp.example.test", from_email: "test@example.test" },
    to: "client@example.test", message: "Message vérifié", confirm: true,
  });
  await act(async () => finishReminder(json({ ok: true, sent_to: "client@example.test", tracking_saved: true })));
  expect(host.querySelector('[data-testid="agora-relance-preview"]')).toBeNull();
  expect(host.querySelector('[data-testid="agora-relance-notice"]').textContent).toContain("Relance envoyée");
});

test("une relance non confirmée n'est pas envoyée et un suivi non enregistré est signalé", async () => {
  localStorage.setItem("themis_keys", JSON.stringify({ smtp_host: "smtp.example.test", smtp_from: "test@example.test" }));
  const originalFetch = global.fetch;
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url.endsWith("/agora/deals")) return json({ deals: [{ ...DEAL, email: "client@example.test" }], stages: ["PROPOSITION"] });
    if (url.endsWith("/agora/deals/deal-1/relance")) return json({ ok: true, sent_to: "client@example.test", tracking_saved: false });
    return originalFetch(url, options);
  });
  await act(async () => root.render(<AgoraPipeline onClose={() => {}} />));
  await act(async () => host.querySelector('[data-testid="agora-relancer-deal-1"]').click());
  await act(async () => host.querySelector('[data-testid="agora-relance-cancel"]').click());
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith("/agora/deals/deal-1/relance"))).toBe(false);
  await act(async () => host.querySelector('[data-testid="agora-relancer-deal-1"]').click());
  await act(async () => host.querySelector('[data-testid="agora-relance-confirm"]').click());
  expect(host.querySelector('[data-testid="agora-relance-notice"]').textContent).toContain("Ne renvoyez pas");
});

test("une erreur de relance est affichée sans annoncer un envoi réussi", async () => {
  localStorage.setItem("themis_keys", JSON.stringify({ smtp_host: "smtp.example.test", smtp_from: "test@example.test" }));
  const originalFetch = global.fetch;
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url.endsWith("/agora/deals")) return json({ deals: [{ ...DEAL, email: "client@example.test" }], stages: ["PROPOSITION"] });
    if (url.endsWith("/agora/deals/deal-1/relance")) return json({ detail: "Authentification SMTP refusée." }, 400);
    return originalFetch(url, options);
  });
  await act(async () => root.render(<AgoraPipeline onClose={() => {}} />));
  await act(async () => host.querySelector('[data-testid="agora-relancer-deal-1"]').click());
  await act(async () => host.querySelector('[data-testid="agora-relance-confirm"]').click());
  expect(host.querySelector('[data-testid="agora-error"]').textContent).toContain("Authentification SMTP refusée");
  expect(host.querySelector('[data-testid="agora-relance-preview"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="agora-relance-notice"]')).toBeNull();
});
