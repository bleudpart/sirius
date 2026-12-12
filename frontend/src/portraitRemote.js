import { useEffect, useRef, useState } from "react";
import { withBackendResponse } from "@/lib/backendRequest";
import { removeVoiceWakeWord } from "@/voiceCorrections";

export const PORTRAIT_PATH = "/visage";
export const PORTRAIT_TABLET_PATH = `${PORTRAIT_PATH}?mode=tablette`;
export const PORTRAIT_SCREEN_URL = `https://sirius-assistant.fr${PORTRAIT_PATH}`;
const STATE_PATH = "/portrait/state";
const PHASES = new Set(["off", "idle", "listening", "thinking", "speaking"]);

function requestState({ phase, after, signal }) {
  const path = after ? `${STATE_PATH}?after=${encodeURIComponent(after)}` : STATE_PATH;
  const options = {
    cache: "no-store",
    ...(phase && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phase }) }),
  };
  return withBackendResponse(path, options, async (response) => {
    if (response.status === 401) throw new Error("Session expirée. Rechargez la page pour vous reconnecter.");
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(typeof body?.detail === "string" ? body.detail : `Écran déporté indisponible (HTTP ${response.status}).`);
    }
    const state = await response.json();
    if (!PHASES.has(state?.phase) || typeof state.revision !== "string" || (phase && state.phase !== phase)) {
      throw new Error("État du portrait non confirmé par le serveur.");
    }
    return state;
  }, { signal, timeoutMs: phase ? 8000 : 24000 });
}

export function portraitPhase(voicePhase) {
  if (["speaking", "listening"].includes(voicePhase)) return voicePhase;
  return ["thinking", "preparing", "transcribing"].includes(voicePhase) ? "thinking" : "idle";
}

export function portraitCommand(command) {
  const normalized = removeVoiceWakeWord(command).toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ").trim();
  const match = /^(affiche|ouvre|montre|masque|ferme|cache) (?:le )?(?:portrait|visage)(?: de [sσ]irius)?( sur l['’]ecran deporte)?$/.exec(normalized);
  return match && { visible: ["affiche", "ouvre", "montre"].includes(match[1]), remote: Boolean(match[2]) };
}

export function usePortraitBroadcast(phase, owner) {
  const phaseRef = useRef("off");
  const sendRef = useRef(null);
  const [result, setResult] = useState({ active: false, error: "" });

  useEffect(() => {
    let disposed = false;
    let mayBeSharing = false;
    let request = null;
    let retry;
    setResult({ active: false, error: "" });
    const send = async () => {
      if (request || disposed) return;
      clearTimeout(retry);
      const desired = phaseRef.current;
      if (desired === "off" && !mayBeSharing) return;
      mayBeSharing = true;
      request = new AbortController();
      try {
        await requestState({ phase: desired, signal: request.signal });
        if (disposed) return;
        mayBeSharing = desired !== "off";
        setResult((old) => old.active === mayBeSharing && !old.error ? old : { active: mayBeSharing, error: "" });
      } catch (error) {
        if (!disposed) setResult({ active: false, error: error.name === "AbortError" ? "Le relais ne répond pas." : error.message });
      } finally {
        request = null;
        if (!disposed) {
          if (phaseRef.current !== desired) void send();
          else if (mayBeSharing) retry = setTimeout(send, 10000);
        }
      }
    };
    sendRef.current = send;
    return () => {
      disposed = true;
      clearTimeout(retry);
      request?.abort();
      sendRef.current = null;
    };
  }, [owner]);

  useEffect(() => {
    phaseRef.current = phase;
    void sendRef.current?.();
  }, [phase, owner]);
  return result;
}

export async function watchPortrait(signal, onState, onError) {
  let after;
  while (!signal.aborted) {
    try {
      const state = await requestState({ after, signal });
      if (signal.aborted) return;
      after = state.revision;
      onState(state.phase);
    } catch (error) {
      if (signal.aborted) return;
      onError(error.name === "AbortError" ? "Le relais ne répond pas." : error.message);
      after = undefined;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}
