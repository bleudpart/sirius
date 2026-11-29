import { BACKEND_BASE_URL } from "@/lib/api";
import { validateVaultKeys } from "@/configurationVault";
import { openKeys, sealKeys } from "@/deviceKeyStore";
import { isDemoActive } from "@/demoMode";

const STORAGE_KEY = "sirius_keys";
let sessionKeys = {};
let accountId = "";
export const KEY_STORAGE_EVENT = "sirius-vault-changed";

export function loadApiKeys() {
  return { ...sessionKeys };
}

export function personalMarketHeaders() {
  const key = loadApiKeys().alphavantage;
  if (!key) return {};
  assertSecureKeyTransport();
  return { "X-Sirius-Alphavantage-Key": key };
}

// Routes de lecture photo (multipart) et relance d'une tâche Sentinelle : les clés Vision personnelles
// (OpenAI, Gemini AI Studio) partent en en-tête, uniquement vers elles.
const VISION_PATHS = ["api/haccp/etiquettes/scan", "api/haccp/receptions/documents", "api/cortex/tri/vision"];
const VISION_RETRY_PATH = /^api\/cortex\/tri\/jobs\/[0-9a-f-]{32,36}\/retry$/i;

export function personalVisionHeaders(path) {
  const keys = loadApiKeys();
  const clean = String(path || "").split(/[?#]/)[0].replace(/\/$/, "");
  if (!(keys.openai || keys.gemini_tts) || !(VISION_PATHS.includes(clean) || VISION_RETRY_PATH.test(clean))) return {};
  try {
    assertSecureKeyTransport();
  } catch {
    return {};
  }
  return {
    ...(keys.openai ? { "X-Sirius-OpenAI-Key": keys.openai } : {}),
    ...(keys.gemini_tts ? { "X-Sirius-Gemini-Key": keys.gemini_tts } : {}),
  };
}

export function saveApiKeys(keys) {
  if (Object.values(keys || {}).some(Boolean)) assertSecureKeyTransport();
  sessionKeys = { ...(keys || {}) };
  window.dispatchEvent(new Event(KEY_STORAGE_EVENT));
}

export function assertSecureKeyTransport() {
  const url = new URL(BACKEND_BASE_URL);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error("Les clés personnelles nécessitent un backend HTTPS ou local à cet appareil.");
  }
}

export function lockApiKeys() {
  saveApiKeys({});
}

export function setKeyAccount(id) {
  if (accountId === id) return;
  accountId = id || "";
  lockApiKeys();
  if (accountId) {
    restorePersonalKeys().catch((error) => console.warn("Clés personnelles non rechargées.", error));
  }
}

export function deviceKeysStorageKey() {
  if (!accountId) throw new Error("Connectez-vous avant d'enregistrer vos clés.");
  return `sirius_device_keys_v1:${accountId}`;
}

export function hasSavedPersonalKeys() {
  return !!accountId && !!localStorage.getItem(deviceKeysStorageKey());
}

export async function savePersonalKeys(keys, expectedStorageKey) {
  if (isDemoActive()) throw new Error("Quittez la démo et confirmez le nettoyage avant d’enregistrer vos clés.");
  const targetStorageKey = expectedStorageKey === undefined ? deviceKeysStorageKey() : expectedStorageKey;
  const filled = Object.fromEntries(Object.entries(validateVaultKeys(keys)).filter(([, value]) => value));
  if (!Object.keys(filled).length) {
    forgetPersonalKeys();
    return filled;
  }
  const envelope = await sealKeys(filled);
  if (deviceKeysStorageKey() !== targetStorageKey) {
    throw new Error("Le compte a changé. Enregistrez à nouveau vos clés.");
  }
  localStorage.setItem(targetStorageKey, JSON.stringify(envelope));
  saveApiKeys(filled);
  removeLegacyKeys();
  return filled;
}

export async function restorePersonalKeys() {
  if (!accountId) return false;
  const storageKey = deviceKeysStorageKey();
  const raw = localStorage.getItem(storageKey);
  if (!raw) return false;
  const keys = validateVaultKeys(await openKeys(JSON.parse(raw)));
  if (!accountId || deviceKeysStorageKey() !== storageKey) return false;
  saveApiKeys(keys);
  return true;
}

export function forgetPersonalKeys() {
  if (accountId) localStorage.removeItem(deviceKeysStorageKey());
  lockApiKeys();
}

export function removeStoredVault() {
  if (accountId) localStorage.removeItem(vaultStorageKey());
}

export function vaultStorageKey() {
  if (!accountId) throw new Error("Connectez-vous avant d'enregistrer vos clés.");
  return `sirius_vault_v1:${accountId}`;
}

export function readStoredVault() {
  return localStorage.getItem(vaultStorageKey());
}

export function assertKeyAccount(expectedStorageKey) {
  if (vaultStorageKey() !== expectedStorageKey) {
    throw new Error("Le compte a changé. Recommencez l'enregistrement de vos clés.");
  }
}

export function storeVault(envelope, expectedStorageKey = vaultStorageKey()) {
  assertKeyAccount(expectedStorageKey);
  localStorage.setItem(vaultStorageKey(), JSON.stringify(envelope));
}

export function readLegacyKeys() {
  const raw = sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  const keys = JSON.parse(raw);
  if (!keys || typeof keys !== "object" || Array.isArray(keys)) {
    throw new Error("L'ancienne configuration de clés est invalide.");
  }
  return keys;
}

export function removeLegacyKeys() {
  for (const storage of [localStorage, sessionStorage]) {
    storage.removeItem(STORAGE_KEY);
  }
}
