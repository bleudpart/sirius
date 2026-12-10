// Journal structuré d'une commande : texte entendu -> route HERMES -> statut réel d'exécution.
// Le journal ne bloque jamais la commande : un échec d'écriture est seulement signalé en console.
import { withBackendResponse } from "./backendRequest";

export const COMMAND_STATUSES = Object.freeze([
  "received", "routed", "needs_clarification", "awaiting_confirmation", "running",
  "accepted", "succeeded", "failed", "cancelled", "unknown",
]);

export function logCommand(event) {
  if (!event?.command_id || !COMMAND_STATUSES.includes(event.status)) return Promise.resolve(false);
  const body = {
    command_id: event.command_id,
    status: event.status,
    ...(event.text !== undefined ? { text: String(event.text).slice(0, 2000) } : {}),
    ...(event.route ? { route: { module: event.route.module, action: event.route.action, params: event.route.params || {} } } : {}),
    ...(event.source ? { source: String(event.source).slice(0, 40) } : {}),
    ...(event.detail ? { detail: String(event.detail).slice(0, 500) } : {}),
  };
  return withBackendResponse("/commands/log", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }, (response) => response.ok, { timeoutMs: 5000 }).catch((failure) => {
    console.warn("[ΣIRIUS HERMES] Journal non écrit :", failure?.message || failure);
    return false;
  });
}
