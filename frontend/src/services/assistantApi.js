import { withBackendResponse } from "../lib/backendRequest";
import { loadApiKeys } from "../apiKeyStorage";
import { validateVoiceVocabulary } from "../voiceVocabulary";

// Marge pour les réseaux mobiles lents et les replis successifs du serveur (15 s par modèle) :
// ces délais ne coupent pas une réponse encore en préparation.
export const ASSISTANT_TIMEOUTS = Object.freeze({
  stream: 90000,
  conversation: 60000,
  intent: 12000,
  route: 8000,
  transcription: 30000,
  news: 12000,
});

export function requestNewsBriefing({ signal }) {
  return withBackendResponse("/news/briefing", { method: "GET" }, readJson, {
    signal, timeoutMs: ASSISTANT_TIMEOUTS.news,
  });
}

export function requestWeatherBulletin(city, { signal }) {
  return withBackendResponse(`/weather/bulletin?city=${encodeURIComponent(city)}`, { method: "GET" }, readJson, {
    signal, timeoutMs: ASSISTANT_TIMEOUTS.news,
  });
}

const jsonPost = (body) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body,
});
const readJson = async (response) => ({
  ok: response.ok,
  status: response.status,
  data: await response.json(),
});

export function streamConversation(payload, { signal }, consume) {
  return withBackendResponse("/chat/stream", jsonPost(payload), consume, {
    signal, timeoutMs: ASSISTANT_TIMEOUTS.stream,
  });
}

export function requestConversation(payload, { signal }) {
  return withBackendResponse("/chat", jsonPost(payload), async (response) => ({
    ok: response.ok,
    status: response.status,
    data: response.ok || [401, 403, 429].includes(response.status) ? await response.json() : null,
  }), { signal, timeoutMs: ASSISTANT_TIMEOUTS.conversation });
}

export function requestAssistantIntent(command, { signal }) {
  return withBackendResponse("/intent", jsonPost(JSON.stringify({ text: command, keys: loadApiKeys() })), readJson, {
    signal, timeoutMs: ASSISTANT_TIMEOUTS.intent,
  });
}

// Routeur HERMES (protocole 2) : renvoie { ok, status, data: { route, command_id } } ; data vaut null en cas de refus.
export function requestCommandRoute(text, { commandId, context = {}, signal }) {
  const body = JSON.stringify({ text, keys: loadApiKeys(), protocol: 2, command_id: commandId, context });
  return withBackendResponse("/commands/route", jsonPost(body), async (response) => ({
    ok: response.ok,
    status: response.status,
    data: response.ok ? await response.json().catch(() => null) : null,
  }), { signal, timeoutMs: ASSISTANT_TIMEOUTS.route });
}

export function requestTranscription(form, { signal, vocabulary = [] }) {
  const terms = validateVoiceVocabulary(vocabulary);
  form.delete("vocabulary");
  if (terms.length) form.append("vocabulary", JSON.stringify(terms));
  return withBackendResponse("/stt", { method: "POST", body: form }, readJson, {
    signal, timeoutMs: ASSISTANT_TIMEOUTS.transcription,
  });
}
