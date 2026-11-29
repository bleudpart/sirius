import React, { act } from "react";
import { createRoot } from "react-dom/client";
import GuidedDemo from "./GuidedDemo";
import { speakFr } from "./voice";

jest.mock("./voice", () => ({ speakFr: jest.fn(), cancelSpeech: jest.fn() }));
jest.mock("./CompanyFinanceDashboard", () => ({ __esModule: true, default: ({ guidedDemo }) => <div>Finance {String(guidedDemo)}</div> }));
jest.mock("./HaccpWorkspace", () => ({ __esModule: true, default: ({ guidedDemo, initialTab }) => <div>HACCP {String(guidedDemo)} {initialTab}</div> }));
jest.mock("./AgoraPipeline", () => ({ __esModule: true, default: ({ guidedDemo }) => <div>AGORA {String(guidedDemo)}</div> }));
jest.mock("./companyFinance", () => ({
  fetchEntries: async ({ kind }) => ({ entries: [{ id: 1, kind, values: {
    amount_ht: kind === "revenues" ? "420.00" : "180.00", business_reference: "DEMO-LOT-001",
  } }] }),
}));

const originalFetch = global.fetch;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { global.fetch = originalFetch; jest.clearAllMocks(); });

test("the guide uses local commands and spoken help, with a visible failed-cleanup retry", async () => {
  global.fetch = jest.fn(async (url) => ({
    ok: true,
    json: async () => url.endsWith("/sentinel") ? { events: [
      { event_id: "one", module: "finance", text: "Achat fictif", valid_at: "2026-01-01T12:00:00Z",
        links: [{ event_id: "two", module: "haccp", via: [{ name: "DEMO-LOT-001" }] }] },
    ] } : { company: { id: "demo_test" } },
  }));
  const onExit = jest.fn().mockRejectedValueOnce(new Error("Nettoyage indisponible")).mockResolvedValueOnce();
  const container = document.createElement("div");
  const root = createRoot(container);
  const button = (label) => Array.from(container.querySelectorAll("button")).find((item) => item.textContent === label);
  try {
    await act(async () => root.render(<GuidedDemo onExit={onExit} />));
    expect(container.textContent).toContain("Vente : 420.00");
    expect(container.textContent).toContain("Achat : 180.00");
    await act(async () => {
      const input = container.querySelector("#demo-command");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "ouvre HACCP");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(container.textContent).toContain("HACCP true registre");
    expect(speakFr).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls.some(([url]) => /\/(chat|stt|tts|support)$/.test(url))).toBe(false);
    await act(async () => button("4. Sentinelle").click());
    expect(container.textContent).toContain("Relié à haccp par DEMO-LOT-001");
    await act(async () => button("Quitter la démo et nettoyer les données").click());
    expect(container.querySelector('[role="alert"]').textContent).toBe("Nettoyage indisponible");
    await act(async () => button("Quitter la démo et nettoyer les données").click());
    expect(onExit).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
