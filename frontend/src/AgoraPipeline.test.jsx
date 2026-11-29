import React, { act } from "react";
import { createRoot } from "react-dom/client";
import AgoraPipeline from "./AgoraPipeline";

jest.mock("@/voice", () => ({ speakAsCharacter: jest.fn(), cancelSpeech: jest.fn() }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const DEAL = { id: "deal-1", nom: "Jeanne", entreprise: "Bistrot Azur", valeur: 1200, etape: "PROPOSITION", note: "" };
let host;
let root;
let pdfReply;

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, headers: new Headers() });

beforeEach(() => {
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
    "agora-prev-deal-1", "agora-next-deal-1", "agora-export-csv"]) {
    expect(host.querySelector(`[data-testid="${name}"]`)).toBeNull();
  }
  expect(global.fetch.mock.calls.some(([url]) => url.includes("/payments"))).toBe(false);
});
