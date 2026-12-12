import { useEffect, useRef, useState } from "react";
import { loadApiKeys } from "@/apiKeyStorage";
import { isWhisperHallucination } from "@/microphoneCapture";
import { requestConversation, requestTranscription } from "@/services/assistantApi";
import { speakSequence } from "@/voice";
import { removeVoiceWakeWord } from "@/voiceCorrections";
import { recordVoiceSample } from "@/voiceProfileCapture";
import { enabledVoiceVocabulary } from "@/voiceVocabulary";

function cancelTurn(turn) {
  const job = turn.current;
  turn.current = null;
  job?.controller.abort();
  job?.recording?.cancel();
  job?.speech?.cancel();
}

export function usePortraitTabletVoice(user) {
  const turn = useRef(null);
  const [phase, setPhase] = useState("idle");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => cancelTurn(turn), []);

  const finish = (job, failure) => {
    if (turn.current !== job) return;
    cancelTurn(turn);
    setPhase("idle");
    if (failure) {
      setError(failure.name === "AbortError" ? "Le serveur vocal tarde à répondre. Réessayez." : failure.message);
    }
  };

  const read = async (job, text) => {
    setPhase("preparing");
    try {
      job.speech = speakSequence([text], {
        onitemstart: () => { if (turn.current === job) setPhase("speaking"); },
      });
      await job.speech.done;
      finish(job);
    } catch (failure) {
      if (turn.current === job) {
        console.warn("Lecture de la réponse du portrait interrompue :", failure);
        finish(job, new Error("Impossible de lire la réponse. Vérifiez le son puis touchez « Lire la réponse »."));
      }
    }
  };

  const openTurn = () => {
    const job = { controller: new AbortController(), recording: null, speech: null };
    turn.current = job;
    setError("");
    return job;
  };

  const ask = async (job, audio) => {
    if (turn.current !== job) return;
    setPhase("thinking");
    const { signal } = job.controller;
    try {
      if (audio.size < 800) throw new Error("Pas assez de son. Réessayez près du microphone.");
      const keys = loadApiKeys();
      const form = new FormData();
      form.append("file", audio, audio.type.includes("mp4") ? "portrait.m4a" : "portrait.webm");
      const groqKey = keys.groq_key || keys.groq;
      if (groqKey) form.append("groq_key", groqKey);
      const transcription = await requestTranscription(form, { signal, vocabulary: enabledVoiceVocabulary(user) });
      if (turn.current !== job) return;
      if (!transcription.ok) throw new Error(transcription.data?.detail || `Transcription indisponible (HTTP ${transcription.status}).`);
      const text = removeVoiceWakeWord(transcription.data?.text || transcription.data?.transcript);
      if (isWhisperHallucination(text)) throw new Error("Aucune parole distinguée. Réessayez près du microphone.");
      const reply = await requestConversation(JSON.stringify({
        text, keys, voice_mode: true, session_id: "portrait-tablette",
      }), { signal });
      if (turn.current !== job) return;
      if (!reply.ok) throw new Error(reply.data?.detail || `ΣIRIUS ne peut pas répondre (HTTP ${reply.status}).`);
      const response = reply.data?.answer;
      if (typeof response !== "string" || !response.trim()) throw new Error("ΣIRIUS n’a pas renvoyé de réponse à lire.");
      setAnswer(response);
      await read(job, response);
    } catch (failure) {
      finish(job, failure);
    }
  };

  const start = async () => {
    if (turn.current) return;
    const job = openTurn();
    setAnswer("");
    setPhase("requesting");
    try {
      job.recording = await recordVoiceSample({
        isCurrent: () => turn.current === job,
        onStart: () => setPhase("listening"),
        onReady: ({ audio }) => { void ask(job, audio); },
        onError: (failure) => finish(job, failure),
      });
      if (turn.current !== job) job.recording.cancel();
    } catch (failure) {
      finish(job, failure.name === "NotAllowedError"
        ? new Error("Autorisez le microphone dans les réglages du navigateur, puis réessayez.")
        : failure);
    }
  };

  const send = () => {
    const recording = turn.current?.recording;
    if (!recording) return;
    setPhase("thinking");
    recording.stop();
  };
  const stop = () => {
    cancelTurn(turn);
    setPhase("idle");
  };
  const replay = () => {
    if (!turn.current && answer) void read(openTurn(), answer);
  };

  return { phase, answer, error, start, send, stop, replay };
}
