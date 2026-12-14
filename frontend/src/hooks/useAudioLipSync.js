import { useRef } from "react";
import { useFrame } from "@react-three/fiber";

// Bandes vocales : graves = voyelles ouvertes (a, o), médiums = formants arrondis (ou, o), aigus = consonnes (s, f, t).
export const LIP_SYNC_BANDS = { low: [80, 500], mid: [500, 2000], high: [2000, 8000] };
const NOISE_FLOOR = 0.08;
const SILENCE_HOLD = 0.25;

export function createLipSyncState() {
  return { jawOpen: 0, mouthFunnel: 0, mouthPucker: 0, volume: 0, active: false, silentFor: Infinity };
}

function bandEnergy(bins, sampleRate, [from, to]) {
  const hzPerBin = sampleRate / 2 / bins.length;
  const start = Math.max(1, Math.floor(from / hzPerBin));
  const end = Math.min(bins.length - 1, Math.ceil(to / hzPerBin));
  let sum = 0;
  for (let i = start; i <= end; i += 1) sum += (bins[i] / 255) ** 2;
  const rms = Math.sqrt(sum / Math.max(1, end - start + 1));
  return Math.max(0, (rms - NOISE_FLOOR) / (1 - NOISE_FLOOR));
}

// Convertit un spectre (octets de getByteFrequencyData) en cibles de visèmes bornées à [0, 1].
export function analyseVoiceSpectrum(bins, sampleRate) {
  const low = bandEnergy(bins, sampleRate, LIP_SYNC_BANDS.low);
  const mid = bandEnergy(bins, sampleRate, LIP_SYNC_BANDS.mid);
  const high = bandEnergy(bins, sampleRate, LIP_SYNC_BANDS.high);
  const clamp = (value) => Math.min(1, Math.max(0, value));
  const volume = clamp((low + mid + high) / 1.6);
  return {
    volume,
    jawOpen: clamp((low * 1.1 + mid * 0.6 - high * 0.35) * 1.6),
    mouthFunnel: clamp((mid * 1.2 - high * 0.9 - low * 0.2) * 1.4),
    mouthPucker: clamp((low * 0.9 - mid * 0.5 - high * 0.6) * 1.2),
  };
}

// Lissage exponentiel asymétrique : ouverture rapide, fermeture plus douce, indépendant de la cadence.
export function smoothLipSync(state, target, dt) {
  const ease = (from, to, attack, release) => from + (to - from) * (1 - Math.exp(-dt * (to > from ? attack : release)));
  state.jawOpen = ease(state.jawOpen, target.jawOpen, 28, 14);
  state.mouthFunnel = ease(state.mouthFunnel, target.mouthFunnel, 18, 10);
  state.mouthPucker = ease(state.mouthPucker, target.mouthPucker, 18, 10);
  state.volume = ease(state.volume, target.volume, 30, 8);
  state.silentFor = target.volume > 0.02 ? 0 : state.silentFor + dt;
  state.active = state.silentFor < SILENCE_HOLD;
  return state;
}

const SILENCE = { jawOpen: 0, mouthFunnel: 0, mouthPucker: 0, volume: 0 };

/**
 * Lit un AnalyserNode (ref) dans la boucle R3F et expose des visèmes lissés.
 * Sans analyseur ou en silence, la bouche revient au repos et `active` passe à false.
 */
export default function useAudioLipSync(audioAnalyserRef) {
  const state = useRef(createLipSyncState());
  const bins = useRef(null);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const analyser = audioAnalyserRef?.current;
    let target = SILENCE;
    if (analyser) {
      if (bins.current?.length !== analyser.frequencyBinCount) bins.current = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(bins.current);
      target = analyseVoiceSpectrum(bins.current, analyser.context?.sampleRate || 48000);
    }
    smoothLipSync(state.current, target, dt);
  });
  return state;
}
