// Contrat HERMES { module, action, params } côté client : le serveur valide déjà chaque route ;
// cette vérification miroir protège le dispatcher contre une réponse ancienne ou altérée.
import catalog from "./intentCatalog.json";

export const INTENT_CATALOG = catalog;

function actionSpec(module, action) {
  return catalog.modules?.[module]?.actions?.[action] || null;
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function validValue(spec, value) {
  switch (spec.type) {
    case "string": {
      if (typeof value !== "string" || !value.trim()) return false;
      const clean = value.split(/\s+/).filter(Boolean).join(" ");
      return clean.length <= (spec.maxLength || 400) && (!spec.pattern || new RegExp(`^(?:${spec.pattern})$`).test(clean));
    }
    case "enum": return spec.enum.includes(value);
    case "boolean": return typeof value === "boolean";
    case "integer":
    case "number":
      return typeof value === "number" && Number.isFinite(value) && (spec.type === "number" || Number.isInteger(value))
        && !(spec.min !== undefined && value < spec.min) && !(spec.max !== undefined && value > spec.max);
    case "array": return Array.isArray(value) && value.length > 0 && value.length <= 10 && value.every((item) => validValue(spec.items, item));
    case "hex": return typeof value === "string" && new RegExp(`^[0-9a-f]{${spec.length}}$`).test(value);
    case "date": return validDate(value);
    case "datetime": return typeof value === "string" && Number.isFinite(Date.parse(value)) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
    case "email": return typeof value === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim());
    default: return false;
  }
}

// Retourne { ok: true, route } ou { ok: false, error }.
export function validateRoute(route) {
  if (!route || typeof route !== "object" || Array.isArray(route)) return { ok: false, error: "route absente" };
  if (Object.keys(route).some((key) => !["module", "action", "params"].includes(key))) return { ok: false, error: "clé inattendue" };
  const spec = actionSpec(route.module, route.action);
  if (!spec) return { ok: false, error: `route inconnue ${route.module}.${route.action}` };
  const params = route.params ?? {};
  if (typeof params !== "object" || Array.isArray(params)) return { ok: false, error: "params invalides" };
  const declared = spec.params || {};
  for (const [name, value] of Object.entries(params)) {
    if (!declared[name]) return { ok: false, error: `paramètre inattendu ${name}` };
    if (value !== null && !validValue(declared[name], value)) return { ok: false, error: `paramètre invalide ${name}` };
  }
  for (const [name, paramSpec] of Object.entries(declared)) {
    if (paramSpec.required && (params[name] === undefined || params[name] === null)) {
      return { ok: false, error: `paramètre manquant ${name}` };
    }
  }
  return { ok: true, route: { module: route.module, action: route.action, params } };
}

export function routeNeedsConfirmation(route) {
  return Boolean(actionSpec(route?.module, route?.action)?.confirm);
}

export const routeKey = (route) => `${route.module}.${route.action}`;

export function newCommandId() {
  const random = typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, "")
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `cmd_${random}`.slice(0, 40);
}

// Réponse du routeur : { route } en protocole 2. Tout autre format (ancien serveur, panne) déclenche le secours.
export function extractRoute(data) {
  if (!data || data.protocol !== 2 || !data.route) return null;
  const checked = validateRoute(data.route);
  return checked.ok ? checked.route : null;
}
