import { analyseVoiceSpectrum, createLipSyncState, smoothLipSync } from "./useAudioLipSync";

const SAMPLE_RATE = 48000;
// 256 classes de 93,75 Hz (fftSize 512), comme l'analyseur de la chaîne vocale.
function spectrum(bands) {
  const bins = new Uint8Array(256);
  Object.entries(bands).forEach(([range, level]) => {
    const [from, to] = range.split("-").map(Number);
    for (let i = Math.floor(from / 93.75); i <= Math.ceil(to / 93.75); i += 1) bins[i] = level;
  });
  return bins;
}

test("silence keeps the mouth closed", () => {
  expect(analyseVoiceSpectrum(new Uint8Array(256), SAMPLE_RATE))
    .toEqual({ volume: 0, jawOpen: 0, mouthFunnel: 0, mouthPucker: 0 });
});

test("maps open vowels, rounded vowels and sibilants to distinct visemes", () => {
  const open = analyseVoiceSpectrum(spectrum({ "80-500": 230, "500-2000": 120 }), SAMPLE_RATE);
  const rounded = analyseVoiceSpectrum(spectrum({ "80-500": 60, "500-2000": 220 }), SAMPLE_RATE);
  const sibilant = analyseVoiceSpectrum(spectrum({ "2000-8000": 230 }), SAMPLE_RATE);
  expect(open.jawOpen).toBeGreaterThan(0.8);
  expect(rounded.mouthFunnel).toBeGreaterThan(open.mouthFunnel);
  expect(rounded.mouthFunnel).toBeGreaterThan(0.3);
  expect(sibilant.volume).toBeGreaterThan(0.2);
  expect(sibilant.jawOpen).toBe(0);
  [open, rounded, sibilant].forEach((frame) => Object.values(frame).forEach((value) => {
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  }));
});

test("opens quickly, closes smoothly and falls back to rest after silence", () => {
  const state = createLipSyncState();
  smoothLipSync(state, { jawOpen: 1, mouthFunnel: 0, mouthPucker: 0, volume: 0.8 }, 1 / 60);
  const opened = state.jawOpen;
  expect(opened).toBeGreaterThan(0.3);
  expect(state.active).toBe(true);
  smoothLipSync(state, { jawOpen: 0, mouthFunnel: 0, mouthPucker: 0, volume: 0 }, 1 / 60);
  expect(state.jawOpen).toBeGreaterThan(opened * 0.7);
  expect(state.active).toBe(true);
  for (let i = 0; i < 30; i += 1) smoothLipSync(state, { jawOpen: 0, mouthFunnel: 0, mouthPucker: 0, volume: 0 }, 1 / 60);
  expect(state.active).toBe(false);
  expect(state.jawOpen).toBeLessThan(0.01);
});
