// Réflexes locaux immédiats : reconnus sans réseau ni LLM, uniquement sur des phrases courtes et complètes.
// Tout le reste passe par le routeur HERMES.
import { normalizeLabelText } from "../haccpVoiceLabels";

const PREFIX = "^(?:(?:ok|bon|sirius|zirius|hey sirius)[, ]+)*";
const END = "(?: (?:s'il (?:te|vous) plait|stp|svp|maintenant|tout de suite))?$";

const STOP = new RegExp(`${PREFIX}(?:stop|stoppe|silence|chut|tais toi|taisez vous|ca suffit|arrete(?:s)?(?: de (?:parler|lire))?|arrete la lecture)${END}`);
const CANCEL = new RegExp(`${PREFIX}(?:annule|annuler|annule tout|laisse tomber|oublie ca|on annule)${END}`);
const REPRINT = new RegExp(`${PREFIX}(?:reimprime|reimprimer|reimprimes|reimprime la|reimprime l'etiquette|reimprime la derniere etiquette|relance l'impression|ressors l'etiquette|ressors la derniere etiquette)${END}`);

// Retourne "stop", "cancel", "reprint" ou null.
export function detectReflex(text) {
  const said = normalizeLabelText(text);
  if (!said || said.split(" ").length > 8) return null;
  if (STOP.test(said)) return "stop";
  if (CANCEL.test(said)) return "cancel";
  if (REPRINT.test(said)) return "reprint";
  return null;
}
