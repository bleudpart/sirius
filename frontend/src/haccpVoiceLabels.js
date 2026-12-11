// Commande vocale « Sirius, il me faut deux étiquettes sauce tomate » : le LLM rapide reconnaît la
// demande et le produit de la mise en place, puis on crée la fiche et on lance l'impression habituelle.
import { API_BASE_URL } from "./lib/api";
import { loadApiKeys } from "./apiKeyStorage";
import { checkHaccpResponse, haccpFetch } from "./haccpRequest";
import { haccpPrintRequest, haccpPrintStatus, printHaccpLabel } from "./HaccpPrinter";
import { isAndroidHaccp, printAndroidLabel } from "./nativeHaccpPrinter";

export const MAX_VOICE_LABELS = 10;
const PMS_CONDITIONS = "Voir les conditions du PMS en vigueur";
const ESTABLISHMENT_KEY = "sirius.haccp.establishment";
const NUMBERS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };

export function normalizeLabelText(value) {
  return String(value || "").toLowerCase().replace(/œ/g, "oe").replace(/’/g, "'")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
}

const COMMAND = new RegExp(
  "^(?:(?:ok|bon|alors|sirius)[, ]+)*(?:(?:est ce que |peux tu |tu peux |pourrais tu )\\s*)?"
  + "(?:imprime[rsz]?|edite[rsz]?|sors|sortir|sort|fais|faire|lance[rsz]?|genere[rsz]?|cree[rsz]?|donne)"
  + "(?: moi| nous)?(?: (un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|\\d{1,3}))?"
  + "(?: (?:les|des|mes|la|ma))?(?: nouvelles?)?(?: l'| )etiquettes?(?: (?:de )?(?:dlc|preparation))?"
  + "(?: (?:pour (?:le |la |les |l')?|de la |du |des |de |d'|le |la |les |l'))?(.*)$",
);
const LABEL_ONLY = /^(?:(?:sirius)[, ]+)?etiquettes? (?:de )?dlc(?: (?:pour (?:le |la |les |l')?|de la |du |des |de |d'))?(.*)$/;

// Retourne { count, product } (product vide si non précisé) ou null.
export function parseDlcLabelCommand(text) {
  const input = normalizeLabelText(text);
  if (!input || /\b(?:combien|nombre|total|compteurs?|statistiques?|bilan|rapport|ouverture|reception)\b/.test(input)) return null;
  const match = input.match(COMMAND);
  let count = 1;
  let product = "";
  if (match) {
    if (match[1]) count = NUMBERS[match[1]] || Number(match[1]);
    product = match[2] || "";
  } else {
    const only = input.match(LABEL_ONLY);
    if (!only) return null;
    product = only[1] || "";
  }
  product = product.replace(/\s+(?:s'il (?:te|vous) plait|stp|svp|merci)$/, "").trim();
  return { count, product };
}

// Une réponse à « Pour quel produit ? » : on garde la phrase sans les petits mots de liaison.
export function productReply(text) {
  return normalizeLabelText(text).replace(/^(?:(?:pour|de|du|des|la|le|les|l')\s*)+/, "").trim();
}

// Trouve le produit de la mise en place cité dans la phrase (le plus long gagne).
export function matchPreparation(spoken, names) {
  const said = ` ${normalizeLabelText(spoken)} `;
  if (!said.trim()) return { name: null, candidates: [] };
  const exact = names.filter((name) => said.includes(` ${normalizeLabelText(name)} `));
  if (exact.length) {
    const longest = Math.max(...exact.map((name) => normalizeLabelText(name).length));
    const best = exact.filter((name) => normalizeLabelText(name).length === longest);
    return best.length === 1 ? { name: best[0], candidates: [] } : { name: null, candidates: best };
  }
  const words = said.trim().split(" ").filter((word) => word.length > 2);
  const partial = names.filter((name) => {
    const normalized = ` ${normalizeLabelText(name)} `;
    return words.length && words.every((word) => normalized.includes(` ${word}`));
  });
  return partial.length === 1 ? { name: partial[0], candidates: [] } : { name: null, candidates: partial };
}

export function currentParisTime(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
  const local = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
  const localUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
    Number(parts.hour), Number(parts.minute), Number(parts.second));
  const minutes = Math.round((localUtc - Math.floor(now.getTime() / 1000) * 1000) / 60000);
  if (minutes !== 60 && minutes !== 120) throw new Error("Décalage Europe/Paris indisponible.");
  return { local, offset: minutes === 120 ? "+02:00" : "+01:00" };
}

export function spokenDlc(iso) {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" }).format(date);
  const time = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(date).replace(":", " h ");
  return `${day} à ${time}`;
}

async function readJson(url, options = {}) {
  return haccpFetch(url, options, async (response) => (await checkHaccpResponse(response)).json());
}

async function activeEstablishment() {
  let remembered = "";
  try { remembered = localStorage.getItem(ESTABLISHMENT_KEY) || ""; } catch (_) { remembered = ""; }
  if (remembered.trim()) return remembered.trim();
  const context = await readJson(`${API_BASE_URL}/enterprise/context`);
  const company = context?.company?.name?.trim() || "";
  if (!context?.company) return company;
  const sites = await readJson(`${API_BASE_URL}/enterprise/sites`);
  const active = (Array.isArray(sites?.items) ? sites.items : [])
    .filter((site) => site.active && typeof site.name === "string" && site.name.trim());
  if (active.length === 1) return active[0].name.trim();
  return active.length ? "" : company;
}

function ruleFor(list, name) {
  const rule = list.regles?.[name];
  if (rule) return { hours: rule.heures, conditions: rule.conditions };
  return { hours: list.duree_heures, conditions: PMS_CONDITIONS };
}

const plural = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;
const QUEUE_STATUSES = new Set(["pending", "claimed"]);
const RELAY_TRANSPORTS = new Set(["windows", "linux"]);

function printVoiceLabel(labelId, operation) {
  if (isAndroidHaccp()) return printAndroidLabel(labelId, haccpPrintRequest, operation);
  return printHaccpLabel(labelId, operation);
}

// Mise en place du restaurant actif : { restaurant, list, names } ou { message } si l'impression est impossible.
export async function loadVoiceLabelContext() {
  const restaurant = await activeEstablishment();
  if (!restaurant) {
    return { message: "Ouvre une fois le module HACCP pour choisir le restaurant, puis redemande-moi l’étiquette." };
  }
  const list = await readJson(`${API_BASE_URL}/haccp/preparations/liste?${new URLSearchParams({ restaurant_name: restaurant })}`);
  const names = Array.isArray(list?.noms) ? list.noms.filter((name) => typeof name === "string" && name.trim()) : [];
  if (!names.length || !Number.isSafeInteger(list.version) || list.version < 1) {
    return { message: "Ta mise en place est vide. Ajoute d’abord tes préparations et leur durée dans HACCP, onglet Préparation : ensuite je pourrai imprimer à la voix." };
  }
  return { restaurant, list, names };
}

// Simple porte d'entrée : seules les phrases qui parlent d'étiquette ou de DLC consultent le routeur LLM.
export function mentionsLabel(text) {
  return /\b(?:etiquettes?|dlc)\b/.test(normalizeLabelText(text));
}

export async function routeVoiceLabel(text, names, awaitingProduct = false) {
  const decision = await readJson(`${API_BASE_URL}/haccp/voice-intent`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, noms: names, attente_produit: awaitingProduct, keys: loadApiKeys() }),
  });
  if (decision?.action !== "PRINT_DLC") return null;
  return {
    product: typeof decision.produit === "string" && names.includes(decision.produit) ? decision.produit : "",
    count: Number.isSafeInteger(decision.quantite) ? decision.quantite : null,
  };
}

// Retourne null si ce n'est pas une demande d'étiquette DLC (la conversation continue normalement),
// sinon { message, needsProduct?, count } à prononcer.
export async function handleVoiceLabelCommand(text, { pending = null, route = routeVoiceLabel, print = printVoiceLabel } = {}) {
  if (!pending && !mentionsLabel(text)) return null;
  let context = null;
  let contextError = null;
  try { context = await loadVoiceLabelContext(); } catch (failure) { contextError = failure; }
  let request;
  try {
    request = await route(text, context?.names || [], Boolean(pending));
  } catch (_) {
    // Routeur indisponible (réseau, clé) : on garde la reconnaissance locale des formulations courantes.
    request = parseDlcLabelCommand(text)
      || (pending && productReply(text) && !/^(?:non|annule|laisse tomber|stop)\b/.test(normalizeLabelText(text))
        ? { count: pending.count, product: productReply(text) } : null);
  }
  if (!request) return null;
  if (contextError) throw contextError;
  if (!context.names) return { message: `${context.message} Aucune étiquette n’a été imprimée.` };
  const count = request.count || pending?.count || 1;
  return printVoiceDlcLabels({ count, product: request.product }, { print, context });
}

// Retourne { message, needsProduct?, count } : message est prononcé par ΣIRIUS.
export async function printVoiceDlcLabels({ count = 1, product = "" }, { print = printVoiceLabel, context = null } = {}) {
  const total = Number.isSafeInteger(count) && count > 0 ? count : 1;
  if (total > MAX_VOICE_LABELS) {
    return { message: `Je limite à ${MAX_VOICE_LABELS} étiquettes par commande vocale. Redis un nombre plus petit.` };
  }
  const loaded = context || await loadVoiceLabelContext();
  if (!loaded.names) return { message: loaded.message };
  const { restaurant, list, names } = loaded;
  if (!product.trim()) {
    return { needsProduct: true, count: total, message: `Pour quel produit ? Par exemple ${names.slice(0, 3).join(", ")}.` };
  }
  const { name, candidates } = matchPreparation(product, names);
  if (!name) {
    if (candidates.length) {
      return { needsProduct: true, count: total, message: `J’ai plusieurs produits possibles : ${candidates.slice(0, 4).join(", ")}. Lequel ?` };
    }
    return {
      message: `Je ne trouve pas « ${product} » dans ta mise en place, donc je n’invente pas de DLC. Ajoute-le une fois dans HACCP, onglet Préparation, avec sa durée.`,
    };
  }
  const rule = ruleFor(list, name);
  if (!Number.isSafeInteger(rule.hours) || rule.hours <= 0 || !list.reference_pms?.trim()) {
    return { message: `La règle de conservation de ${name} n’est pas validée. Vérifie-la dans HACCP, onglet Préparation.` };
  }
  const now = currentParisTime();
  const native = isAndroidHaccp();
  let confirmed = 0;
  let queued = 0;
  let dlc = "";
  let lastPrint = null;
  const progress = (saved) => `${plural(saved, "fiche")} enregistrée${saved > 1 ? "s" : ""}, ${plural(confirmed, "envoi")} confirmé${confirmed > 1 ? "s" : ""}.`
    + (queued ? ` ${plural(queued, "demande")} en attente de confirmation du relais.` : "");
  for (let index = 0; index < total; index += 1) {
    const record = await readJson(`${API_BASE_URL}/haccp/preparations`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        capture_id: crypto.randomUUID(), nom_produit: name, numero_lot: null, restaurant_name: restaurant,
        operateur: "Cuisine (voix ΣIRIUS)", date_fabrication: now.local + now.offset,
        duree_conservation_heures: rule.hours, conditions_conservation: rule.conditions,
        justification_duree: list.reference_pms.trim(), regle_confirmee: true, liste_version: list.version,
      }),
    });
    if (!Number.isSafeInteger(record?.id) || !Number.isFinite(Date.parse(record?.dlc_secondaire))) {
      throw new Error("Réponse de préparation invalide. Vérifie le registre avant toute impression.");
    }
    dlc = record.dlc_secondaire;
    let job;
    try {
      job = await print(record.id, "preparation");
    } catch (failure) {
      const noRelay = !native && /^Configurez d.abord un poste d.impression/.test(failure.message);
      const notStarted = failure.noPrintStarted || noRelay;
      lastPrint = { labelId: record.id, product: name, dlc, status: notStarted ? "not_started" : "uncertain" };
      const saved = progress(index + 1);
      if (noRelay) {
        return { lastPrint, status: "failed", message: `${saved} Aucun relais d’impression n’est configuré : règle-le dans HACCP, Préparation, Imprimante.` };
      }
      return {
        lastPrint, status: notStarted ? "failed" : "unknown",
        message: `${saved} ${failure.message} ${notStarted ? "Cette étiquette n’a pas été envoyée." : "Vérifie le papier avant de relancer."}`,
      };
    }
    const status = typeof job?.status === "string" ? job.status : "unknown";
    const transport = job?.transport;
    lastPrint = { labelId: record.id, product: name, dlc, status, transport };
    if (native && transport !== "android") {
      return {
        lastPrint: { ...lastPrint, status: "unknown" }, status: "unknown",
        message: `${progress(index + 1)} Impression directe Brother non confirmée. Vérifie le registre et le papier avant de relancer.`,
      };
    }
    if (status === "accepted") confirmed += 1;
    else if (!native && RELAY_TRANSPORTS.has(transport) && QUEUE_STATUSES.has(status)) queued += 1;
    else {
      const state = status === "cancelled" ? "Impression annulée"
        : QUEUE_STATUSES.has(status) && transport ? haccpPrintStatus(status, transport) : "Impression incertaine";
      const detail = typeof job?.detail === "string" && job.detail ? ` ${job.detail}` : "";
      return {
        lastPrint, status: status === "cancelled" ? "cancelled" : "unknown",
        message: `${progress(index + 1)} ${state}.${detail} Vérifie le papier ; je ne relance rien automatiquement.`,
      };
    }
  }
  if (queued) {
    return {
      lastPrint, status: "accepted", detail: `${queued} en attente du relais, ${confirmed} envois confirmés`,
      message: `${plural(queued, "demande")} pour ${name}, DLC ${spokenDlc(dlc)}, en attente de confirmation du relais d’impression. ${plural(confirmed, "envoi")} confirmé${confirmed > 1 ? "s" : ""}. Ne relance pas ces étiquettes.`,
    };
  }
  return {
    lastPrint, status: "succeeded",
    message: `Envoi confirmé : ${plural(confirmed, "étiquette")} ${name}, DLC ${spokenDlc(dlc)}. Vérifie la sortie papier.`,
  };
}

// Route HERMES haccp.PRINT_DLC : paramètres déjà typés, aucune nouvelle analyse de la phrase.
export async function printRoutedDlc({ produit = "", quantite = null } = {}, { pending = null, print = printVoiceLabel, context = null } = {}) {
  if (quantite !== null && quantite !== undefined && (!Number.isSafeInteger(quantite) || quantite < 1 || quantite > MAX_VOICE_LABELS)) {
    return { message: `Je ne peux imprimer qu’entre 1 et ${MAX_VOICE_LABELS} étiquettes par commande vocale. Aucune étiquette n’a été imprimée.` };
  }
  const count = quantite || pending?.count || 1;
  return printVoiceDlcLabels({ count, product: typeof produit === "string" ? produit : "" }, { print, context });
}

// Réflexe « réimprime » : jamais de relance automatique. Le serveur n'accepte qu'une impression par fiche,
// et créer une nouvelle fiche décalerait la DLC ; on indique donc l'état réel de la dernière étiquette.
export function reprintDecision(lastPrint) {
  if (!lastPrint) {
    return { status: "cancelled", message: "Je n’ai aucune étiquette récente à réimprimer dans cette session. Aucune impression lancée." };
  }
  const label = `${lastPrint.product}${lastPrint.dlc ? `, DLC ${spokenDlc(lastPrint.dlc)}` : ""}`;
  if (lastPrint.status === "not_started") {
    return { status: "cancelled", message: `La dernière étiquette ${label} n’est jamais partie. Vérifie l’imprimante et la fiche déjà enregistrée ; je ne relance rien seul.` };
  }
  if (lastPrint.status !== "accepted") {
    return { status: "cancelled", message: `La dernière étiquette ${label} a un statut incertain. Vérifie d’abord la sortie papier : je ne relance pas une impression à l’aveugle.` };
  }
  return {
    status: "cancelled",
    message: `L’envoi de la dernière étiquette ${label} a été confirmé ; vérifie la sortie papier. Une copie à l’identique n’est pas encore possible à la voix, et une nouvelle fiche changerait la DLC : aucune impression lancée.`,
  };
}
