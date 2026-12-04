import { act } from "react";
import { createRoot } from "react-dom/client";
import HaccpKitchenInstall from "./HaccpKitchenInstall";

global.IS_REACT_ACT_ENVIRONMENT = true;
let host, root, oldMatchMedia, oldStandalone, oldUserAgent, oldPlatform, oldTouchPoints;

beforeEach(() => {
  oldMatchMedia = window.matchMedia;
  oldStandalone = Object.getOwnPropertyDescriptor(navigator, "standalone");
  oldUserAgent = Object.getOwnPropertyDescriptor(navigator, "userAgent");
  oldPlatform = Object.getOwnPropertyDescriptor(navigator, "platform");
  oldTouchPoints = Object.getOwnPropertyDescriptor(navigator, "maxTouchPoints");
  delete window.matchMedia;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  jest.restoreAllMocks();
  if (oldMatchMedia) window.matchMedia = oldMatchMedia;
  else delete window.matchMedia;
  for (const [key, descriptor] of [
    ["standalone", oldStandalone],
    ["userAgent", oldUserAgent],
    ["platform", oldPlatform],
    ["maxTouchPoints", oldTouchPoints],
  ]) {
    if (descriptor) Object.defineProperty(navigator, key, descriptor);
    else delete navigator[key];
  }
});

test("uses the browser install prompt when available", async () => {
  const prompt = jest.fn().mockResolvedValue();
  const installEvent = new Event("beforeinstallprompt", { cancelable: true });
  Object.defineProperties(installEvent, {
    prompt: { value: prompt },
    userChoice: { value: Promise.resolve({ outcome: "accepted" }) },
  });
  await act(async () => root.render(<HaccpKitchenInstall />));
  await act(async () => window.dispatchEvent(installEvent));
  expect(installEvent.defaultPrevented).toBe(true);

  await act(async () => host.querySelector("button").click());
  expect(prompt).toHaveBeenCalledTimes(1);
  expect(host.querySelector("button")).toBeNull();
});

test("shows browser-menu instructions when no native install prompt exists", async () => {
  await act(async () => root.render(<HaccpKitchenInstall />));
  await act(async () => host.querySelector("button").click());
  expect(host.textContent).toContain("Installer l’application");
  expect(host.textContent).toContain("Ajouter à l’écran d’accueil");
});

test("shows Safari instructions for iPhone", async () => {
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "iPhone" });
  await act(async () => root.render(<HaccpKitchenInstall />));
  await act(async () => host.querySelector("button").click());
  expect(host.textContent).toContain("dans Safari");
  expect(host.textContent).toContain("Partager");
});

test("does not show an install action when already installed", async () => {
  window.matchMedia = jest.fn().mockReturnValue({ matches: true });
  await act(async () => root.render(<HaccpKitchenInstall />));
  expect(host.querySelector("button")).toBeNull();
});
