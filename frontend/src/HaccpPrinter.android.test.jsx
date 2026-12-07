import { act } from "react";
import { createRoot } from "react-dom/client";
import { Capacitor, registerPlugin } from "@capacitor/core";
import HaccpPrinter, { AndroidHaccpPrinter, printHaccpLabel, printKitchenAndroidLabel } from "./HaccpPrinter";

jest.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: jest.fn(() => "android"), isPluginAvailable: jest.fn(() => true) },
  registerPlugin: jest.fn(() => ({ getConfig: jest.fn(), configure: jest.fn(), printTest: jest.fn(), printJob: jest.fn(), checkStatus: jest.fn(), requestNetworkAccess: jest.fn() })),
}));
global.IS_REACT_ACT_ENVIRONMENT = true;
const plugin = registerPlugin.mock.results[0].value;
const config = { deviceId: "phone", ip: "192.168.1.50", enabled: true, model: "QL-820NWB", roll: "DK-22205", widthMm: 62, heightMm: 50, statusCheck: true };
let host, root, oldFetch;
beforeEach(() => {
  jest.clearAllMocks();
  Capacitor.getPlatform.mockReturnValue("android");
  Capacitor.isPluginAvailable.mockReturnValue(true);
  plugin.getConfig.mockResolvedValue(config);
  plugin.configure.mockImplementation(async (value) => value);
  plugin.requestNetworkAccess.mockResolvedValue({ granted: true });
  plugin.printTest.mockResolvedValue({ accepted: true });
  plugin.checkStatus.mockResolvedValue({ connected: true });
  oldFetch = global.fetch; global.fetch = jest.fn();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove(); global.fetch = oldFetch;
});

test("one connection action activates, saves and checks the Brother without printing or assigning a Windows station", async () => {
  plugin.getConfig.mockResolvedValue({ ...config, enabled: false });
  await act(async () => root.render(<HaccpPrinter />));
  expect(host.textContent).toContain("DK-22205");
  expect(host.querySelector('input[inputmode="decimal"]').value).toBe(config.ip);
  await act(async () => host.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(plugin.configure).toHaveBeenCalledWith(config);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(plugin.requestNetworkAccess).toHaveBeenCalledTimes(1);
  expect(plugin.checkStatus).toHaveBeenCalledTimes(1);
  expect(plugin.configure.mock.invocationCallOrder[0]).toBeLessThan(plugin.checkStatus.mock.invocationCallOrder[0]);
  expect(plugin.printTest).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Brother connectée. Vous pouvez imprimer.");
  expect(host.textContent).not.toContain("Vérifier la connexion");
});

test("TEST is explicit, out of registry and does not create any server label or job", async () => {
  await act(async () => root.render(<HaccpPrinter />));
  await act(async () => [...host.querySelectorAll("button")].find((item) => item.textContent.includes("TEST")).click());
  expect(plugin.printTest).toHaveBeenCalledTimes(1);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(host.textContent).toContain("TEST hors registre");
  expect(host.textContent).toContain("Vérifiez le papier");
});

test("test errors are not disguised as success or retried", async () => {
  plugin.printTest.mockResolvedValueOnce({ accepted: false, detail: "Papier absent" });
  await act(async () => root.render(<HaccpPrinter />));
  await act(async () => [...host.querySelectorAll("button")].find((item) => item.textContent.includes("TEST")).click());
  expect(host.querySelector('[role="alert"]').textContent).toBe("Papier absent");
  expect(plugin.printTest).toHaveBeenCalledTimes(1);
});

test("refused local network permission does not activate the printer", async () => {
  plugin.requestNetworkAccess.mockResolvedValueOnce({ granted: false });
  await act(async () => root.render(<HaccpPrinter />));
  await act(async () => host.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(plugin.configure).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]').textContent).toContain("Permission réseau local refusée");
});

test("older native APK does not pretend the Brother SDK exists", async () => {
  Capacitor.isPluginAvailable.mockReturnValue(false);
  await act(async () => root.render(<HaccpPrinter />));
  expect(host.querySelector('[role="alert"]').textContent).toContain("nouvelle compilation Android");
  expect(plugin.getConfig).not.toHaveBeenCalled();
  expect(host.querySelector("form")).toBeNull();
});

test.each([false, true])("Windows remains available before opting into native printing (plugin missing: %s)", async (missing) => {
  Capacitor.isPluginAvailable.mockReturnValue(!missing);
  plugin.getConfig.mockResolvedValue({ ...config, enabled: false });
  global.fetch.mockResolvedValue({ ok: true, json: async () => ({ status: "pending", transport: "windows" }) });
  expect((await printHaccpLabel(8)).transport).toBe("windows");
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch.mock.calls[0][0]).toMatch(/\/impression\/demandes$/);
});

test("native configuration read failure never silently switches to Windows", async () => {
  plugin.getConfig.mockRejectedValue(new Error("Configuration illisible"));
  await expect(printHaccpLabel(8)).rejects.toThrow("Configuration illisible");
  expect(global.fetch).not.toHaveBeenCalled();
});

test("enabled native printing does not fall back to Windows after a server error", async () => {
  global.fetch.mockRejectedValue(new Error("Serveur indisponible"));
  await expect(printHaccpLabel(8)).rejects.toThrow("Serveur indisponible");
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch.mock.calls[0][0]).toMatch(/\/android\/demandes$/);
});

test("kitchen connects in one action and reports failure instead of stale success", async () => {
  plugin.getConfig.mockResolvedValue({ ...config, statusCheck: true });
  plugin.checkStatus.mockResolvedValueOnce({ connected: true }).mockRejectedValueOnce(new Error("Hors ligne"));
  await act(async () => root.render(<AndroidHaccpPrinter kitchenMode />));
  const check = () => [...host.querySelectorAll("button")].find((item) => item.textContent.includes("Connecter la Brother"));
  await act(async () => check().click());
  expect(host.textContent).toContain("Brother connectée.");
  expect(plugin.printTest).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
  await act(async () => check().click());
  expect(host.textContent).not.toContain("Brother connectée.");
  expect(host.querySelector('[role="alert"]').textContent).toContain("Hors ligne");
});

test("older Android cannot report connected when the native status check is unavailable", async () => {
  plugin.getConfig.mockResolvedValue({ ...config, statusCheck: false });
  await act(async () => root.render(<AndroidHaccpPrinter kitchenMode />));
  await act(async () => host.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(host.querySelector('[role="alert"]').textContent).toContain("nouvelle version Android");
  expect(plugin.checkStatus).not.toHaveBeenCalled();
  expect(plugin.printTest).not.toHaveBeenCalled();
});

test("switching back to the relay explicitly disables native printing without printing", async () => {
  await act(async () => root.render(<AndroidHaccpPrinter />));
  await act(async () => [...host.querySelectorAll("button")].find((item) => item.textContent.includes("Utiliser le relais")).click());
  expect(plugin.configure).toHaveBeenCalledWith({ ...config, enabled: false });
  expect(plugin.checkStatus).not.toHaveBeenCalled();
  expect(plugin.printTest).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Impression directe désactivée");
});

test("QR Android printing sends the token at every step and never retries natively", async () => {
  const job = { id: "job-id", labelId: 8, operation: "preparation" };
  plugin.getConfig.mockResolvedValue({ ...config, preparationLabels: true, statusCheck: true });
  plugin.checkStatus.mockResolvedValue({ connected: true });
  plugin.printJob.mockResolvedValue({ accepted: true });
  const response = (value) => ({ ok: true, json: async () => value });
  global.fetch.mockResolvedValueOnce(response({ id: job.id, transport: "android", status: "pending" }))
    .mockResolvedValueOnce(response({ job }))
    .mockResolvedValueOnce(response({ id: job.id, transport: "android", status: "accepted" }));
  expect((await printKitchenAndroidLabel(8, "preparation", "qr-token")).status).toBe("accepted");
  expect(global.fetch).toHaveBeenCalledTimes(3);
  expect(global.fetch.mock.calls.every(([, options]) => options.headers["X-Sirius-Cuisine"] === "qr-token")).toBe(true);
  expect(plugin.printJob).toHaveBeenCalledTimes(1);
});

test("an inaccessible Brother is rejected before creating an Android job", async () => {
  plugin.getConfig.mockResolvedValue({ ...config, statusCheck: true });
  plugin.checkStatus.mockRejectedValue(new Error("Brother hors ligne"));
  await expect(printKitchenAndroidLabel(8, "ouverture", "qr-token"))
    .rejects.toMatchObject({ message: "Brother hors ligne", noPrintStarted: true });
  expect(global.fetch).not.toHaveBeenCalled();
  expect(plugin.printJob).not.toHaveBeenCalled();
});
