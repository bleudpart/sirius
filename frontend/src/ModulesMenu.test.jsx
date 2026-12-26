import { act } from "react";
import { createRoot } from "react-dom/client";
import { BookOpen } from "lucide-react";
import ModulesMenu from "./ModulesMenu";
import { createModuleRegistry } from "./moduleRegistry";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const items = [
  { id: "prime", label: "ΣIRIUS PRIME — mémoire", group: "OUTILS", Icon: BookOpen, run: jest.fn() },
  { id: "odysseia", label: "ODYSSEIA — récits", group: "OUTILS", Icon: BookOpen, run: jest.fn() },
];

test("la recherche « sirius » retrouve les modules dont le nom commence par Σ", async () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ModulesMenu open onClose={jest.fn()} items={items} />));
    const search = document.querySelector('[data-testid="modules-menu-search"]');
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    await act(async () => { setValue.call(search, "sirius"); search.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(document.querySelector('[data-testid="modules-menu-item-prime"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="modules-menu-item-odysseia"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("le catalogue complet et les filtres conservent les modules et leurs actions", async () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const onClose = jest.fn();
  const run = jest.fn();
  const entries = [
    { id: "themis", label: "THÉMIS — gestion", group: "PANTHÉON", Icon: BookOpen, run },
    { id: "planning", label: "CHRONOS — planning", group: "OUTILS", Icon: BookOpen, run },
    { id: "new", label: "Nouvelle fonction", group: "LABO", Icon: BookOpen, run },
  ];
  const item = (id) => document.querySelector(`[data-testid="modules-menu-item-${id}"]`);
  try {
    await act(async () => root.render(<ModulesMenu open onClose={onClose} items={entries} />));
    expect(document.querySelectorAll(".module-discovery-card")).toHaveLength(3);
    await act(async () => document.querySelector('[data-testid="modules-menu-direction-organiser"]').click());
    expect(item("planning")).not.toBeNull();
    expect(item("themis")).toBeNull();
    const search = document.querySelector('[data-testid="modules-menu-search"]');
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    await act(async () => { setValue.call(search, "themis"); search.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(item("themis")).not.toBeNull();
    await act(async () => document.querySelector(".module-discovery-catalogue").click());
    expect(document.querySelectorAll(".module-discovery-card")).toHaveLength(3);
    await act(async () => document.querySelector('[data-testid="modules-menu-direction-autres"]').click());
    expect(item("new")).not.toBeNull();
    await act(async () => item("new").click());
    expect(run).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("le catalogue respecte les restrictions en largeur compacte", async () => {
  const width = window.innerWidth;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 700 });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ModulesMenu open onClose={jest.fn()} items={[
      ...items,
      { id: "desktop", label: "PC uniquement", group: "SYSTÈME", Icon: BookOpen, run: jest.fn(), mobile: false },
    ]} />));
    expect(document.querySelector('[data-testid="modules-menu-item-desktop"]')).toBeNull();
    expect(document.querySelectorAll(".module-discovery-card")).toHaveLength(2);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  }
});

test("chaque entrée du registre reste accessible par une direction et dans le catalogue", async () => {
  const width = window.innerWidth;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const registry = createModuleRegistry({
    icons: new Proxy({}, { get: () => BookOpen }),
    actions: new Proxy({}, { get: () => jest.fn() }),
    state: {}, user: { role: "admin" }, platform: "web",
  });
  try {
    await act(async () => root.render(<ModulesMenu open onClose={jest.fn()} items={registry} />));
    const listed = () => [...document.querySelectorAll(".module-discovery-card")].map((card) => card.dataset.testid.replace("modules-menu-item-", ""));
    expect(listed().sort()).toEqual(registry.map((item) => item.id).sort());
    const directions = [...document.querySelectorAll('[data-testid^="modules-menu-direction-"]')].slice(1);
    const discovered = [];
    for (const direction of directions) {
      await act(async () => direction.click());
      discovered.push(...listed());
    }
    expect(discovered.sort()).toEqual(registry.map((item) => item.id).sort());
  } finally {
    await act(async () => root.unmount());
    host.remove();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  }
});
