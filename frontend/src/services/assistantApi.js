import { withBackendResponse } from "../lib/backendRequest";
import { loadApiKeys } from "../apiKeyStorage";
import { validateVoiceVocabulary } from "../voiceVocabulary";

// La réflexion approfondie du serveur peut tenir 45 s par modèle avant son repli : ces délais
// couvrent ce cas pour ne pas couper une réponse encore en préparation.
export const ASSISTANT_TIMEOUTS = Object.freeze({
  stream: 90000,
  conversation: 60000,
  intent: 12000,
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

export function requestTranscription(form, { signal, vocabulary = [] }) {
  const terms = validateVoiceVocabulary(vocabulary);
  form.delete("vocabulary");
  if (terms.length) form.append("vocabulary", JSON.stringify(terms));
  return withBackendResponse("/stt", { method: "POST", body: form }, readJson, {
    signal, timeoutMs: ASSISTANT_TIMEOUTS.transcription,
  });
}
