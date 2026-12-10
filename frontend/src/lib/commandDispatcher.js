// Dispatcher central HERMES, commun Web / Electron / APK : une route validée -> un seul gestionnaire.
// Les gestionnaires reçoivent des paramètres typés et ne réinterprètent jamais le texte brut.
import { routeKey, validateRoute } from "./intentContract";
import { logCommand } from "./commandLog";

const FINAL = new Set(["accepted", "succeeded", "failed", "cancelled", "needs_clarification", "awaiting_confirmation", "unknown"]);

function normalizeOutcome(outcome) {
  if (typeof outcome === "string") return { status: outcome };
  if (outcome && typeof outcome === "object" && outcome.status) return outcome;
  // Un gestionnaire sans retour a déclenché l'action ; son résultat final est annoncé par le service lui-même.
  return { status: "accepted" };
}

export function createCommandDispatcher(handlers, { log = logCommand } = {}) {
  const dispatch = async (route, { commandId, text, source = "hermes" } = {}) => {
    const checked = validateRoute(route);
    if (!checked.ok) {
      log({ command_id: commandId, status: "failed", text, source, detail: checked.error });
      return { status: "unhandled", detail: checked.error };
    }
    const table = typeof handlers === "function" ? handlers() : handlers;
    const key = routeKey(checked.route);
    const handler = table[key] || table[`${checked.route.module}.*`];
    if (!handler) {
      log({ command_id: commandId, status: "failed", route: checked.route, source, detail: `aucun gestionnaire pour ${key}` });
      return { status: "unhandled", detail: key };
    }
    log({ command_id: commandId, status: "running", route: checked.route, source });
    let outcome;
    try {
      outcome = normalizeOutcome(await handler(checked.route.params, { route: checked.route, commandId, text }));
    } catch (failure) {
      outcome = { status: "failed", detail: failure?.message || String(failure), thrown: true };
    }
    if (!FINAL.has(outcome.status)) outcome = { ...outcome, status: "unknown" };
    log({ command_id: commandId, status: outcome.status, route: checked.route, source, detail: outcome.detail });
    return outcome;
  };
  return { dispatch };
}
