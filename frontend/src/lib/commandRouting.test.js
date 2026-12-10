import { extractRoute, newCommandId, routeNeedsConfirmation, validateRoute } from "./intentContract";
import { createCommandDispatcher } from "./commandDispatcher";
import { detectReflex } from "./commandReflexes";

test("le contrat HERMES rejette les routes hors catalogue ou mal typées", () => {
  expect(validateRoute({ module: "haccp", action: "PRINT_DLC", params: { produit: "Sauce tomate", quantite: 2 } }).ok).toBe(true);
  expect(validateRoute({ module: "haccp", action: "PRINT_DLC", params: { quantite: "2" } }).ok).toBe(false);
  expect(validateRoute({ module: "haccp", action: "PRINT_DLC", params: { imprimante: "x" } }).ok).toBe(false);
  expect(validateRoute({ module: "haccp", action: "PRINT_DLC", params: {}, extra: 1 }).ok).toBe(false);
  expect(validateRoute({ module: "shell", action: "RUN", params: {} }).ok).toBe(false);
  expect(validateRoute({ module: "agenda", action: "OUTLOOK_CREATE", params: { title: "Dentiste", start: "2026-12-01T09:00:00" } }).ok).toBe(false);
  expect(routeNeedsConfirmation({ module: "memory", action: "FORGET_ALL", params: {} })).toBe(true);
  expect(extractRoute({ route: { module: "voice", action: "STOP_SPEAKING", params: {} } })).toBeNull();
  expect(extractRoute({ protocol: 2, route: { module: "voice", action: "STOP_SPEAKING", params: {} } })).toEqual(
    { module: "voice", action: "STOP_SPEAKING", params: {} },
  );
  expect(newCommandId()).toMatch(/^cmd_[A-Za-z0-9_-]{8,36}$/);
});

test("le dispatcher trace chaque route et signale les routes non gérées pour le secours hors ligne", async () => {
  const log = jest.fn();
  const handlers = {
    "voice.STOP_SPEAKING": jest.fn(() => "succeeded"),
    "work.*": jest.fn(),
    "ui.MINIMIZE_ALL": () => { throw new Error("fenêtres introuvables"); },
  };
  const dispatcher = createCommandDispatcher(() => handlers, { log });

  await expect(dispatcher.dispatch({ module: "voice", action: "STOP_SPEAKING", params: {} }, { commandId: "cmd_1" }))
    .resolves.toEqual({ status: "succeeded" });
  expect(log.mock.calls.map(([event]) => event.status)).toEqual(["running", "succeeded"]);

  await expect(dispatcher.dispatch({ module: "work", action: "DAY", params: {} }, { commandId: "cmd_2", text: "ma journée" }))
    .resolves.toEqual({ status: "accepted" });
  expect(handlers["work.*"]).toHaveBeenCalledWith({}, expect.objectContaining({ text: "ma journée", commandId: "cmd_2" }));

  await expect(dispatcher.dispatch({ module: "ui", action: "MINIMIZE_ALL", params: {} }, { commandId: "cmd_3" }))
    .resolves.toMatchObject({ status: "failed", thrown: true, detail: "fenêtres introuvables" });
  await expect(dispatcher.dispatch({ module: "maps", action: "OPEN", params: {} }, { commandId: "cmd_4" }))
    .resolves.toMatchObject({ status: "unhandled" });
  await expect(dispatcher.dispatch({ module: "maps", action: "OPEN", params: { x: 1 } }, { commandId: "cmd_5" }))
    .resolves.toMatchObject({ status: "unhandled" });
});

test.each([
  ["Stop", "stop"],
  ["Sirius, tais-toi", "stop"],
  ["annule", "cancel"],
  ["réimprime l'étiquette", "reprint"],
  ["Zirius réimprime", "reprint"],
  ["réimprime deux étiquettes sauce tomate pour demain midi s'il te plaît", null],
  ["arrête la musique", null],
  ["imprime une étiquette sauce tomate", null],
])("réflexe local pour « %s »", (text, expected) => {
  expect(detectReflex(text)).toBe(expected);
});
