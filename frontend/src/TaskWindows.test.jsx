import React, { act } from "react";
import { createRoot } from "react-dom/client";
import TaskWindows from "./TaskWindows";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host;
let root;
let onClose;

const task = { id: "task-1", titre: "Diagnostic", status: "running", steps: [], result: null };
const find = (id) => host.querySelector(`[data-testid="${id}"]`);
const renderTasks = async (tasks) => act(async () => root.render(<TaskWindows tasks={tasks} onClose={onClose} />));
const advance = async (ms) => act(async () => jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  onClose = jest.fn();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  jest.useRealTimers();
});

test("masque après 30 secondes même si une tâche progresse, sans la retirer", async () => {
  await renderTasks([task]);
  expect(find("task-console")).not.toBeNull();
  await advance(20000);
  await renderTasks([{ ...task, steps: [{ label: "Analyse", state: "active" }] }]);
  await advance(9999);
  expect(find("task-console")).not.toBeNull();
  await advance(1);
  expect(find("task-console")).toBeNull();
  expect(find("task-console-reopen")).not.toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  await renderTasks([{ ...task, steps: [{ label: "Analyse suivante", state: "active" }] }]);
  expect(find("task-console")).toBeNull();
});

test("réaffiche un résultat pendant 30 secondes et conserve le suivi lors de la fermeture", async () => {
  await renderTasks([task]);
  await advance(30000);
  await renderTasks([{ ...task, status: "error", steps: [{ label: "Erreur", state: "error" }] }]);
  expect(find("task-window-status-task-1").textContent).toContain("ERREUR");
  await advance(29999);
  expect(find("task-console")).not.toBeNull();
  await advance(1);
  await act(async () => find("task-console-reopen").click());
  expect(find("task-window-status-task-1").textContent).toContain("ERREUR");
  await act(async () => find("task-console-close").click());
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => find("task-console-reopen").click());
  await act(async () => find("task-window-close-task-1").click());
  expect(onClose).toHaveBeenCalledWith("task-1");
});

test("une interaction prolonge la lecture et une nouvelle tâche réaffiche le panneau", async () => {
  await renderTasks([task]);
  await advance(20000);
  await act(async () => find("task-console").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
  await advance(10000);
  expect(find("task-console")).not.toBeNull();
  await advance(20000);
  expect(find("task-console")).toBeNull();
  await renderTasks([task, { ...task, id: "task-2", titre: "Deuxième diagnostic" }]);
  expect(find("task-window-task-2")).not.toBeNull();
  await renderTasks([]);
  expect(find("task-console")).toBeNull();
  expect(find("task-console-reopen")).toBeNull();
});

test("le délai reste actif lorsque React rejoue les effets", async () => {
  await act(async () => root.render(<React.StrictMode><TaskWindows tasks={[task]} onClose={onClose} /></React.StrictMode>));
  await advance(30000);
  expect(find("task-console")).toBeNull();
  expect(find("task-console-reopen")).not.toBeNull();
});
