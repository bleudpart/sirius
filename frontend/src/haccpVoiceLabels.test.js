import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  handleVoiceLabelCommand, matchPreparation, parseDlcLabelCommand, printRoutedDlc, printVoiceDlcLabels, reprintDecision, routeVoiceLabel,
} from "./haccpVoiceLabels";

jest.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: jest.fn(), isPluginAvailable: jest.fn() },
  registerPlugin: jest.fn(() => ({ getConfig: jest.fn(), checkStatus: jest.fn(), printJob: jest.fn() })),
}));

const plugin = registerPlugin.mock.results[0].value;
const androidConfig = {
  deviceId: "phone", enabled: true, ip: "192.168.1.50", model: "QL-820NWB", roll: "DK-22205",
  widthMm: 62, heightMm: 50, statusCheck: true, preparationLabels: true,
};
const LIST = {
  version: 4, noms: ["Sauce tomate", "Sauce béchamel", "Riz cuit"], duree_heures: 72,
  reference_pms: "PMS cuisine 2026", regles: { "Riz cuit": { heures: 24, conditions: "0 à 3 °C" } },
};

function jsonResponse(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

let oldCrypto;
beforeEach(() => {
  jest.clearAllMocks();
  Capacitor.getPlatform.mockReturnValue("web");
  Capacitor.isPluginAvailable.mockReturnValue(true);
  plugin.getConfig.mockResolvedValue(androidConfig);
  plugin.checkStatus.mockResolvedValue({ connected: true });
  plugin.printJob.mockResolvedValue({ accepted: true });
  localStorage.setItem("sirius.haccp.establishment", "Le Bistrot");
  oldCrypto = global.crypto;
  global.crypto = { randomUUID: jest.fn(() => "11111111-1111-4111-8111-111111111111") };
});

afterEach(() => {
  global.crypto = oldCrypto;
  localStorage.clear();
  delete global.fetch;
});

test("reconnaît les commandes vocales d’étiquettes DLC", () => {
  expect(parseDlcLabelCommand("Sirius, imprime trois étiquettes pour la sauce tomate"))
    .toEqual({ count: 3, product: "sauce tomate" });
  expect(parseDlcLabelCommand("édite-moi 2 étiquettes DLC riz cuit s'il te plaît"))
    .toEqual({ count: 2, product: "riz cuit" });
  expect(parseDlcLabelCommand("imprime une étiquette")).toEqual({ count: 1, product: "" });
  expect(parseDlcLabelCommand("combien d’étiquettes imprimées aujourd’hui")).toBeNull();
  expect(parseDlcLabelCommand("imprime une étiquette d’ouverture du lait")).toBeNull();
  expect(parseDlcLabelCommand("imprime le rapport")).toBeNull();
});

test("retrouve le produit de la mise en place sans deviner en cas d’ambiguïté", () => {
  expect(matchPreparation("la sauce tomate préparée ce matin", LIST.noms).name).toBe("Sauce tomate");
  expect(matchPreparation("sauce", LIST.noms)).toEqual({ name: null, candidates: ["Sauce tomate", "Sauce béchamel"] });
  expect(matchPreparation("purée", LIST.noms)).toEqual({ name: null, candidates: [] });
});

test("crée chaque fiche avec la règle validée puis l’imprime", async () => {
  const posted = [];
  global.fetch = jest.fn(async (url, options = {}) => {
    if (String(url).includes("/haccp/preparations/liste")) return jsonResponse(LIST);
    posted.push(JSON.parse(options.body));
    return jsonResponse({ id: 40 + posted.length, dlc_secondaire: "2026-12-09T16:00:00Z" }, 201);
  });
  const print = jest.fn(async () => ({ status: "accepted" }));
  const outcome = await printVoiceDlcLabels({ count: 2, product: "riz cuit" }, { print });
  expect(posted).toHaveLength(2);
  expect(posted[0]).toMatchObject({
    nom_produit: "Riz cuit", restaurant_name: "Le Bistrot", duree_conservation_heures: 24,
    conditions_conservation: "0 à 3 °C", justification_duree: "PMS cuisine 2026", regle_confirmee: true, liste_version: 4,
  });
  expect(print.mock.calls).toEqual([[41, "preparation"], [42, "preparation"]]);
  expect(outcome.message).toMatch(/^Envoi confirmé : 2 étiquettes Riz cuit, DLC mercredi 9 décembre à 17 h 00/);
});

test("refuse d’inventer une DLC pour un produit inconnu", async () => {
  global.fetch = jest.fn(async () => jsonResponse(LIST));
  const print = jest.fn();
  const outcome = await printVoiceDlcLabels({ count: 1, product: "purée" }, { print });
  expect(outcome.message).toMatch(/je n’invente pas de DLC/);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(print).not.toHaveBeenCalled();
});

test("demande le produit quand il manque", async () => {
  global.fetch = jest.fn(async () => jsonResponse(LIST));
  const outcome = await printVoiceDlcLabels({ count: 3, product: "" });
  expect(outcome).toMatchObject({ needsProduct: true, count: 3 });
  expect(outcome.message).toMatch(/^Pour quel produit \?/);
});

function registry(posted) {
  return jest.fn(async (url, options = {}) => {
    if (String(url).includes("/haccp/preparations/liste")) return jsonResponse(LIST);
    posted.push(JSON.parse(options.body));
    return jsonResponse({ id: 40 + posted.length, dlc_secondaire: "2026-12-09T16:00:00Z" }, 201);
  });
}

test("le routeur LLM déclenche l’impression quelle que soit la formulation", async () => {
  const posted = [];
  global.fetch = registry(posted);
  const route = jest.fn(async () => ({ product: "Riz cuit", count: 2 }));
  const print = jest.fn(async () => ({ status: "accepted" }));
  const outcome = await handleVoiceLabelCommand("il me faut deux étiquettes pour le riz", { route, print });
  expect(route).toHaveBeenCalledWith("il me faut deux étiquettes pour le riz", LIST.noms, false);
  expect(posted.map((body) => body.nom_produit)).toEqual(["Riz cuit", "Riz cuit"]);
  expect(outcome.message).toMatch(/^Envoi confirmé : 2 étiquettes Riz cuit/);
});

test("rend la main à la conversation quand ce n’est pas une demande d’impression", async () => {
  global.fetch = jest.fn(async () => jsonResponse(LIST));
  const route = jest.fn(async () => null);
  expect(await handleVoiceLabelCommand("quelle heure est-il", { route })).toBeNull();
  expect(route).not.toHaveBeenCalled();
  expect(await handleVoiceLabelCommand("c’est quoi une étiquette énergétique", { route })).toBeNull();
});

test("routeur indisponible : repli sur les formulations locales", async () => {
  const posted = [];
  global.fetch = registry(posted);
  const route = jest.fn(async () => { throw new Error("503"); });
  const print = jest.fn(async () => ({ status: "accepted" }));
  const outcome = await handleVoiceLabelCommand("imprime une étiquette sauce tomate", { route, print });
  expect(print).toHaveBeenCalledTimes(1);
  expect(outcome.message).toMatch(/Sauce tomate/);
});

test("route HERMES PRINT_DLC : quantité hors bornes refusée sans rien créer", async () => {
  global.fetch = jest.fn();
  const print = jest.fn();
  for (const quantite of [0, 11, 2.5]) {
    const outcome = await printRoutedDlc({ produit: "Riz cuit", quantite }, { print });
    expect(outcome.message).toMatch(/entre 1 et 10 étiquettes/);
  }
  expect(global.fetch).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

test("route HERMES PRINT_DLC : imprime le produit typé sans réanalyser la phrase", async () => {
  const posted = [];
  global.fetch = registry(posted);
  const print = jest.fn(async () => ({ status: "accepted" }));
  const outcome = await printRoutedDlc({ produit: "Riz cuit", quantite: 2 }, { print });
  expect(posted).toHaveLength(2);
  expect(outcome.lastPrint).toMatchObject({ labelId: 42, product: "Riz cuit", status: "accepted" });
});

test("Android : la commande « imprime une étiquette DLC » passe par la Brother et attend son retour", async () => {
  Capacitor.getPlatform.mockReturnValue("android");
  const record = registry([]);
  const job = { id: "job-id", labelId: 41, operation: "preparation" };
  const pending = { id: job.id, status: "pending", transport: "android" };
  const replies = [pending, { job }, { ...pending, status: "accepted" }];
  global.fetch = jest.fn(async (url, options) => {
    if (String(url).includes("/impression/")) return jsonResponse(replies.shift());
    return record(url, options);
  });
  const route = jest.fn().mockResolvedValueOnce({ count: 1, product: "" })
    .mockResolvedValueOnce({ product: "Riz cuit" });
  const question = await handleVoiceLabelCommand("imprime une étiquette DLC", { route });
  expect(question).toMatchObject({ needsProduct: true });
  expect(plugin.printJob).not.toHaveBeenCalled();

  const outcome = await handleVoiceLabelCommand("riz cuit", { route, pending: { count: question.count } });
  expect(global.fetch.mock.calls.map(([url]) => url.match(/\/impression(\/.*)$/)?.[1]).filter(Boolean)).toEqual([
    "/android/demandes", "/android/demandes/job-id/prise", "/android/demandes/job-id/confirmation",
  ]);
  expect(plugin.printJob).toHaveBeenCalledTimes(1);
  expect(plugin.printJob).toHaveBeenCalledWith({ job });
  expect(outcome).toMatchObject({ status: "succeeded", lastPrint: { status: "accepted", transport: "android" } });
  expect(outcome.message).toMatch(/Envoi confirmé.*Vérifie la sortie papier/);
});

test.each(["désactivée", "hors ligne"])("Android : Brother %s, pas de passage au relais", async (failure) => {
  Capacitor.getPlatform.mockReturnValue("android");
  if (failure === "désactivée") plugin.getConfig.mockResolvedValueOnce({ ...androidConfig, enabled: false });
  else plugin.checkStatus.mockRejectedValueOnce(new Error("Brother hors ligne (port 9100)."));
  const posted = [];
  global.fetch = registry(posted);
  const outcome = await printRoutedDlc({ produit: "Riz cuit", quantite: 2 });
  expect(posted).toHaveLength(1);
  expect(global.fetch.mock.calls.some(([url]) => url.includes("/impression/"))).toBe(false);
  expect(plugin.printJob).not.toHaveBeenCalled();
  expect(outcome).toMatchObject({ status: "failed", lastPrint: { status: "not_started" } });
  expect(outcome.message).toMatch(/Cette étiquette n’a pas été envoyée/);
  expect(outcome.message).toMatch(failure === "désactivée" ? /activez d’abord l’imprimante Android/ : /port 9100/);
});

test("Android : une demande déjà prise en charge arrête la série sans nouvel envoi", async () => {
  Capacitor.getPlatform.mockReturnValue("android");
  const record = registry([]);
  global.fetch = jest.fn(async (url, options) => String(url).endsWith("/android/demandes")
    ? jsonResponse({ id: "job-id", status: "claimed", transport: "android" })
    : record(url, options));
  const outcome = await printRoutedDlc({ produit: "Riz cuit", quantite: 2 });
  expect(record).toHaveBeenCalledTimes(2); // Liste et première fiche uniquement.
  expect(plugin.printJob).not.toHaveBeenCalled();
  expect(outcome).toMatchObject({ status: "unknown", lastPrint: { status: "claimed", transport: "android" } });
  expect(outcome.message).toMatch(/Pris en charge par le téléphone.*ne pas réimprimer/);
});

test("le relais conserve les demandes en attente sans les compter comme des envois confirmés", async () => {
  const posted = [];
  global.fetch = registry(posted);
  const print = jest.fn().mockResolvedValueOnce({ status: "pending", transport: "windows" })
    .mockResolvedValueOnce({ status: "accepted", transport: "windows" });
  const outcome = await printRoutedDlc({ produit: "Riz cuit", quantite: 2 }, { print });
  expect(print).toHaveBeenCalledTimes(2);
  expect(outcome.status).toBe("accepted");
  expect(outcome.message).toMatch(/1 demande.*en attente de confirmation du relais.*1 envoi confirmé/);
  expect(outcome.message).not.toMatch(/Envoi confirmé : 2 étiquettes/);
});

test("une impression incertaine n’est jamais annoncée comme réussie et arrête la série", async () => {
  const posted = [];
  global.fetch = registry(posted);
  const print = jest.fn(async () => ({ status: "uncertain" }));
  const outcome = await printVoiceDlcLabels({ count: 3, product: "riz cuit" }, { print });
  expect(print).toHaveBeenCalledTimes(1);
  expect(outcome.message).not.toMatch(/Envoi confirmé/);
  expect(outcome.message).toMatch(/incertaine/);
  expect(outcome.lastPrint.status).toBe("uncertain");
});

test("réimprime : aucune relance, quel que soit le statut précédent", () => {
  expect(reprintDecision(null).message).toMatch(/aucune étiquette récente/i);
  const base = { labelId: 7, product: "Riz cuit", dlc: "2026-12-09T16:00:00Z" };
  for (const status of ["uncertain", "pending", "claimed", "unknown"]) {
    expect(reprintDecision({ ...base, status }).message).toMatch(/Vérifie d’abord la sortie papier/);
  }
  expect(reprintDecision({ ...base, status: "not_started" }).message).toMatch(/jamais partie/);
  expect(reprintDecision({ ...base, status: "accepted" }).message).toMatch(/aucune impression lancée/);
  for (const status of ["uncertain", "accepted", "not_started"]) expect(reprintDecision({ ...base, status }).status).toBe("cancelled");
});

test("ignore un produit renvoyé par le LLM hors de la mise en place", async () => {
  global.fetch = jest.fn(async () => jsonResponse({ action: "PRINT_DLC", produit: "Purée", quantite: 3 }));
  expect(await routeVoiceLabel("trois étiquettes purée", LIST.noms)).toEqual({ product: "", count: 3 });
});