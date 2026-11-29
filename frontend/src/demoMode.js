const STORAGE_KEY = "sirius_guided_demo";
export const DEMO_EVENT = "sirius:demo-changed";
export const DEMO_START_EVENT = "sirius:demo-start";
let current = null;
let starting = null;

export function demoSession() {
  return current;
}

export function isDemoActive() {
  return current !== null;
}

export function restoreDemoSession() {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  let saved;
  try { saved = JSON.parse(raw); }
  catch (failure) {
    if (!(failure instanceof SyntaxError)) throw failure;
    throw new Error("Session de démonstration illisible. Démarrez une nouvelle démo ; les exemples abandonnés expirent automatiquement.");
  }
  if (!saved || typeof saved.token !== "string" || !saved.token || typeof saved.id !== "string" || saved.is_demo !== true) {
    throw new Error("Session de démonstration invalide. Réessayez de démarrer la démo.");
  }
  current = saved;
  return saved;
}

export function demoRequestUrl(url, backend) {
  if (!current || typeof url !== "string") return url;
  const prefix = `${backend}/api/`;
  if (!url.startsWith(`${backend}/`)) return url;
  const normalized = new URL(url).toString();
  if (!normalized.startsWith(prefix) || normalized.startsWith(`${prefix}demo/`)) return normalized;
  return `${prefix}demo/${normalized.slice(prefix.length)}`;
}

export function requestDemoStart() {
  window.dispatchEvent(new Event(DEMO_START_EVENT));
}

async function checked(response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || "Démonstration indisponible.");
  return data;
}

async function createDemoSession() {
  const headers = current ? { "X-Sirius-Demo-Session": current.token } : {};
  const data = await checked(await fetch("/api/demo/start", { method: "POST", headers }));
  if (typeof data.token !== "string" || !data.token || typeof data.id !== "string" || data.is_demo !== true) {
    throw new Error("Le serveur n’a pas confirmé la session de démonstration.");
  }
  current = data;
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
  catch (failure) {
    throw new Error("La démo est ouverte mais le navigateur refuse de mémoriser sa session. Quittez-la avec le bouton de nettoyage avant de fermer cette page.");
  }
  window.dispatchEvent(new Event(DEMO_EVENT));
  return data;
}

export function startDemo() {
  if (!starting) starting = createDemoSession().finally(() => { starting = null; });
  return starting;
}

export async function exitDemo() {
  if (!current) throw new Error("Aucune démonstration active à nettoyer.");
  const data = await checked(await fetch("/api/demo/exit", {
    method: "POST", headers: { "X-Sirius-Demo-Session": current.token },
  }));
  if (data.ok !== true || data.cleaned !== true) {
    throw new Error("Le nettoyage n’est pas confirmé. Réessayez avant de configurer vos clés.");
  }
  sessionStorage.removeItem(STORAGE_KEY);
  current = null;
  window.dispatchEvent(new Event(DEMO_EVENT));
}
