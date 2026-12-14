import { act } from "react";
import { createRoot } from "react-dom/client";
import PortraitScreen from "./PortraitScreen";
import { recordVoiceSample } from "./voiceProfileCapture";
import { speakSequence } from "./voice";

jest.mock("./AuthGate", () => ({ useAuth: () => ({ user: { user_id: "tablet-test" } }) }));
jest.mock("./components/SiriusAvatar3D", () => ({ state }) => <div data-speaking={state === "speaking"} />);
jest.mock("./voiceProfileCapture", () => ({ recordVoiceSample: jest.fn() }));
jest.mock("./voice", () => ({ speakSequence: jest.fn() }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host;
let root;
let originalFetch;

beforeEach(() => {
  originalFetch = global.fetch;
  host = document.createElement("div");
  root = createRoot(host);
  jest.clearAllMocks();
});

afterEach(async () => {
  await act(async () => root.unmount());
  global.fetch = originalFetch;
});

const button = (label) => [...host.querySelectorAll("button")].find((item) => item.textContent === label);
const phase = () => host.querySelector('[role="status"]').textContent;
const response = (data) => ({ ok: true, json: async () => data });

test("a remote screen animates during the forwarded speech but never listens or plays sound", async () => {
  let push;
  global.fetch = jest.fn().mockResolvedValueOnce(response({ phase: "speaking", revision: "speech" }))
    .mockImplementation((url, { signal }) => new Promise((resolve, reject) => {
      push = resolve;
      signal.addEventListener("abort", () => reject(new DOMException("Annulée", "AbortError")), { once: true });
    }));
  await act(async () => root.render(<PortraitScreen />));
  expect(host.querySelector('[data-speaking="true"]')).not.toBeNull();
  expect(global.fetch.mock.calls[1][0]).toMatch(/\/portrait\/state\?after=speech$/);
  await act(async () => push(response({ phase: "off", revision: "off" })));
  expect(phase()).toMatch(/attente/);
  expect(host.querySelector("[data-speaking]")).toBeNull();
  expect(recordVoiceSample).not.toHaveBeenCalled();
  expect(speakSequence).not.toHaveBeenCalled();
});

test("tablet sends a tapped recording and animates only once local speech starts", async () => {
  let beginSpeaking;
  let finishSpeaking;
  speakSequence.mockImplementation((_say, { onitemstart }) => {
    beginSpeaking = onitemstart;
    return { done: new Promise((resolve) => { finishSpeaking = resolve; }), cancel: jest.fn() };
  });
  global.fetch = jest.fn()
    .mockResolvedValueOnce(response({ text: "ΣIRIUS, bonjour" }))
    .mockResolvedValueOnce(response({ answer: "Bonjour depuis la tablette." }));
  recordVoiceSample.mockImplementation(async ({ onStart, onReady }) => {
    onStart();
    return {
      stop: () => onReady({ audio: new Blob([new Uint8Array(1200)], { type: "audio/webm" }) }),
      cancel: jest.fn(),
    };
  });
  await act(async () => root.render(<PortraitScreen tablet />));
  expect(recordVoiceSample).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
  await act(async () => button("Parler").click());
  expect(phase()).toBe("À l’écoute");
  expect(global.fetch).not.toHaveBeenCalled();
  await act(async () => button("Envoyer la question").click());
  expect(global.fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(["/api/stt", "/api/chat"]);
  expect(JSON.parse(global.fetch.mock.calls[1][1].body).text).toBe("bonjour");
  expect(speakSequence.mock.calls[0][0]).toEqual(["Bonjour depuis la tablette."]);
  expect(host.querySelector('[data-speaking="true"]')).toBeNull();
  await act(async () => beginSpeaking());
  expect(host.querySelector('[data-speaking="true"]')).not.toBeNull();
  await act(async () => finishSpeaking());
  expect(button("Lire la réponse")).toBeDefined();
  expect(host.querySelector('[data-speaking="true"]')).toBeNull();
});

test("tablet cancellation discards a late recording instead of sending audio", async () => {
  const cancel = jest.fn();
  let ready;
  global.fetch = jest.fn();
  recordVoiceSample.mockImplementation(async ({ onStart, onReady }) => {
    ready = onReady;
    onStart();
    return { cancel };
  });
  await act(async () => root.render(<PortraitScreen tablet />));
  await act(async () => button("Parler").click());
  await act(async () => button("Annuler").click());
  await act(async () => ready({ audio: new Blob([new Uint8Array(1200)]) }));
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(button("Parler")).toBeDefined();
});
