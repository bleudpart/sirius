import { act } from "react";
import { createRoot } from "react-dom/client";
import HeraclesPanel from "./HeraclesPanel";

global.IS_REACT_ACT_ENVIRONMENT = true;
let host;
let root;
let oldFetch;
let openWindow;

beforeEach(() => {
  oldFetch = global.fetch;
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ characters: [] }) }));
  openWindow = jest.spyOn(window, "open").mockImplementation(() => null);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  global.fetch = oldFetch;
  jest.restoreAllMocks();
});

async function setValue(input, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

test("opens only explicitly authorized passive searches and never calls the stub analysis API", async () => {
  await act(async () => root.render(<HeraclesPanel initialInput="domain:example.com" />));
  expect(host.querySelector('[data-testid="heracles-domain-input"]').value).toBe("example.com");
  expect(host.querySelector('[data-testid="heracles-domain-open"]').disabled).toBe(true);

  await act(async () => host.querySelector('[data-testid="heracles-domain-authorized"]').click());
  await act(async () => host.querySelector('[data-testid="heracles-domain-open"]').click());

  expect(openWindow).toHaveBeenCalledTimes(3);
  expect(openWindow).toHaveBeenCalledWith(
    "https://crt.sh/?q=%25.example.com", "_blank", "noopener,noreferrer",
  );
  expect(openWindow).toHaveBeenCalledWith(
    "https://www.shodan.io/search?query=hostname%3Aexample.com", "_blank", "noopener,noreferrer",
  );
  expect(host.querySelectorAll(".her-domain-links a")).toHaveLength(3);
  expect(global.fetch).not.toHaveBeenCalledWith(
    expect.stringContaining("/heracles/check"), expect.anything(),
  );
});

test("does not open searches for an invalid target", async () => {
  await act(async () => root.render(<HeraclesPanel initialInput="domain:" />));
  await setValue(host.querySelector('[data-testid="heracles-domain-input"]'), "127.0.0.1");
  await act(async () => host.querySelector('[data-testid="heracles-domain-authorized"]').click());
  await act(async () => host.querySelector('[data-testid="heracles-domain-open"]').click());

  expect(openWindow).not.toHaveBeenCalled();
  expect(host.querySelector('[data-testid="heracles-domain-error"]').textContent).toContain("domaine public valide");
});

test("a voice-requested username waits for the legitimate-purpose confirmation", async () => {
  await act(async () => root.render(<HeraclesPanel initialInput="johndoe" />));
  const scanCalls = () => global.fetch.mock.calls.filter(([url]) => String(url).endsWith("/heracles/check"));
  expect(host.querySelector('[data-testid="heracles-input"]').value).toBe("johndoe");
  expect(host.querySelector('[data-testid="heracles-check-btn"]').disabled).toBe(true);
  expect(scanCalls()).toHaveLength(0);

  await act(async () => host.querySelector('[data-testid="heracles-authorized"]').click());
  await act(async () => host.querySelector('[data-testid="heracles-check-btn"]').click());

  expect(scanCalls()).toHaveLength(1);
  expect(JSON.parse(scanCalls()[0][1].body)).toEqual({ input: "johndoe", authorized: true });
});

test("the PDF report is requested by its server id and saved as printable HTML when no PDF engine exists", async () => {
  const scan = {
    ok: true, intent: "heracles.check", responseText: "Enquête terminée.", disclaimer: "Données publiques.",
    parameters: { input: "johndoe", inputType: "username" },
    result: { type: "username", summary: "ok", report_id: "a".repeat(32), results: [] },
  };
  global.fetch = jest.fn(async (url) => {
    if (String(url).endsWith("/heracles/check")) return { ok: true, json: async () => scan };
    if (String(url).endsWith("/heracles/pdf")) {
      return { ok: true, headers: new Headers({ "Content-Type": "text/html; charset=utf-8" }), blob: async () => new Blob(["<p>r</p>"]) };
    }
    return { ok: true, json: async () => ({ characters: [] }) };
  });
  URL.createObjectURL = jest.fn(() => "blob:rapport");
  URL.revokeObjectURL = jest.fn();
  const downloads = [];
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click() { downloads.push(this.download); });

  await act(async () => root.render(<HeraclesPanel initialInput="johndoe" />));
  await act(async () => host.querySelector('[data-testid="heracles-authorized"]').click());
  await act(async () => host.querySelector('[data-testid="heracles-check-btn"]').click());
  await act(async () => host.querySelector('[data-testid="heracles-pdf-btn"]').click());

  const pdfCall = global.fetch.mock.calls.find(([url]) => String(url).endsWith("/heracles/pdf"));
  expect(JSON.parse(pdfCall[1].body)).toEqual({ report_id: "a".repeat(32) });
  expect(downloads).toEqual(["OSINT_johndoe.html"]);
});
