// © 2026 Daniel Partel – ΣIRIUS Assistant. Tous droits réservés. Toute reproduction, modification, distribution ou utilisation non autorisée est strictement interdite. Logiciel protégé par le droit d'auteur (Code de la propriété intellectuelle – France).


import { lazy, Suspense, useEffect, useRef, useState, useCallback, useMemo } from "react";
import { Mic, MicOff, Clock, Cpu, Wifi, MapPin, Calendar, X, Check, Leaf, Settings2, Brain, Music, Repeat, RotateCcw, BarChart3, Workflow, Ruler, FolderOpen, Code2, Database, Sparkles, Eye, Landmark, Library, Orbit, Monitor, ShieldCheck, Radar, ShieldAlert, Camera, Crop, ImageDown, Fingerprint, Zap, Package, Clapperboard, Grip, Radio, Wrench, FileCode, History, Maximize, Minimize, KeyRound, Home as HomeIcon, BadgeInfo, CircleHelp, Globe2, Hammer, TrendingUp, Newspaper, Scale, Flame, BookOpen, Sigma, AlarmClock, Power, Boxes, Link2, Building2, Activity, Mail, UserRound, ScanFace } from "lucide-react";
import {
  ArchitectPanel, SpectatorView, FilesPanel, DevCompanion, ZeusCortex, SiriusPrime, OracleDivin,
  PantheonSystem, NexusCeleste, SiriusDisplay, EuropeanaViewer, HaccpModule, KeysStatus, KeraunosPanel,
  AboutPanel, EspacePanel, ArchiveGallery, MemoryManager, InstallWizard, ScriptInstaller, LocusPanel,
  AtlasPanel, HeraclesPanel, CartographiePanel, HephaistosPanel, MythosGallery, Odysseia, ConsultPanel, PrometheePanel, CalliopePanel, CalendarPanel,
  FaceIdPanel, PythagorePanel, PackagerPanel, TrailerGallery, SiriusSetup, FirstRunWizard, PromoPanel, ThemisPanel,
  AdminPanel, EnterprisePanel, PortusNummarius, AgoraPipeline, NewsPanel, ReveilPanel, SpotifyPanel, MediaHUD, ProductivityPanel,
  FloorPlanPanel, Photo3DPanel, ConnectionsPanel, MessagingPanel, WorkModulesPanel, WorkDossiersPanel, SportCoachPanel, MediaModulesPanel, VoiceProfilePanel, WorkspaceSearch, NativeAutomationHub,
} from "@/lazyModules";
import { pushStats, setStatsOffline } from "@/liveStats";
import { formatLocalDate, formatLocalTime, getLocalDateKey, getTimeOfDayGreeting, phaseOfDay } from "@/dateTime";
import { STATES, isLocalTimeQuestion, localAnswer, weatherInfo, pttBeep } from "@/appLogic";
import { executeModuleOpen, isCartographieOpenCommand, isNamedModuleOpenRequest, MODULE_ALIASES, moduleDisplayName, parseModuleOpenRequest } from "@/moduleCommandRouting";
import { MedallionRing, ReactorCore, Waveform } from "@/components/ReactorVisuals";
import { MemoryPanel, HoloPopups, AnalyticsPanel, MusicChoice, CentralCard, BootScreen } from "@/components/HudPanels";
import OverlayApp from "@/OverlayApp";
import WebWindows from "@/WebWindows";
import TaskWindows from "@/TaskWindows";
import SiriusProgress, { progress } from "@/SiriusProgress";
import useTouchNav from "@/useTouchNav";
import { trackWindowGesture, isPrimaryGesture } from "./windowGesture";
import PwaPrompt from "@/PwaPrompt";
import GlobalDrop from "@/GlobalDrop";
import ProactivePanel from "@/ProactivePanel";
import ArgusPanel, { ArgusWatcher } from "@/ArgusPanel";
import { ModeBanner, FrugalWatcher, VisionModule } from "@/SystemModes";
import { startModuleCascade } from "@/moduleCascade";
import { startWakeSequence } from "@/wakeSequence";
import CommandPalette from "@/CommandPalette";
import ModulesMenu from "@/ModulesMenu";
import MobileNavigation from "@/MobileNavigation";
import { WorkspaceClock, WorkspaceNavigation, WorkspaceSummary } from "@/components/WorkspaceRails";
import { useAuth } from "@/AuthGate";
import { useHaccpPrinterRelay } from "./HaccpPrinter";
import { handleVoiceLabelCommand, loadVoiceLabelContext, mentionsLabel, printRoutedDlc, reprintDecision } from "./haccpVoiceLabels";
import { extractRoute, newCommandId, routeNeedsConfirmation } from "@/lib/intentContract";
import { createCommandDispatcher } from "@/lib/commandDispatcher";
import { logCommand } from "@/lib/commandLog";
import { detectReflex } from "@/lib/commandReflexes";
import { useHaccpRelevePrintRelay } from "./haccpRelevePrinter";
import useMailCache from "@/hooks/useMailCache";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { CONVERSATION_MAX_RETRIES, CONVERSATION_RETRY_MS, isPermanentVoiceError, isWhisperHallucination, microphoneConstraints, requestMicrophoneStream, scheduleHandsFreeRetry, stopRecorderAfterSilence, useServerTranscription } from "@/microphoneCapture";
import PushToTalkButton from "@/components/PushToTalkButton";
import VoiceSessionControls from "@/components/VoiceSessionControls";
import VoiceDiagnosticPanel from "@/components/VoiceDiagnosticPanel";
import { createNativeRecognition } from "@/nativeSpeechRecognition";
import { createNativeHandsFree } from "@/nativeHandsFree";
import { displayReadingText, splitDisplayReading, isDisplayReadCommand } from "@/displayReading";
import { explainStartupDiagnostic } from "@/startupDiagnostic";
import MicrophoneIndicator from "@/components/MicrophoneIndicator";
import GettingStarted, { gettingStartedKey } from "@/components/GettingStarted";
import { createVoiceSession } from "@/voiceSession";
import { streamConversation, requestConversation, requestAssistantIntent, requestCommandRoute, requestTranscription, requestNewsBriefing, requestWeatherBulletin } from "@/services/assistantApi";
import { newsBulletinScope } from "./newsCommandRouting";
import { isResumeWorkCommand, isWorkBriefingCommand } from "./workBriefing";
import { chronosConfirmation } from "./chronos";
import { haccpActivityFollowup, isHaccpActivityCommand, isHaccpClosingCommand, isOperationalCommand, isWorkConversationCommand, workPreviewFollowup } from "./workConversation";
import { bulletinFollowUp, createBulletinContext, markSegmentCompleted, markSegmentStarted, prepareBulletinReading, releaseBulletinFocus } from "./bulletinDialogue";
import { AUDIO_DIAGNOSTICS_EVENT, loadShowAudioDiagnostics } from "./audioDiagnosticsSetting";
import { buildNewsBulletin, weatherBulletinText } from "./newsBulletin";
import { fetchWeatherDirect } from "./weatherDirect";
import { parseDomainAnalysisCommand } from "./domainOsint";
import { connectStreamingStt } from "@/services/streamingStt";
import { enabledVoiceVocabulary } from "@/voiceVocabulary";
import { requireVoiceIdentity, verifyVoiceIdentity } from "@/voiceIdentity";
import { speakFr, cancelSpeech, speakSeries, speakSequence, speakAsCharacter as speakCharacterVoice, spokenCount, lastSpokenAt } from "@/voice";
import { isWindowCommand, observeWindowChanges, shortStatusToSpeak, snapshotWindows, windowChangeConfirmation } from "@/voiceConfirmation";
import { KEY_STORAGE_EVENT, loadApiKeys, saveApiKeys } from "@/apiKeyStorage";
import { loadHud, applyHud } from "@/hudPrefs";
import { initUiSounds } from "@/uiSounds";
import { createModuleRegistry } from "@/moduleRegistry";
import LocalPredictionMonitor from "./LocalPredictionMonitor";
import { predictionOwner } from "./localPredictions";
import { WORK_MODULES } from "@/workModules";
import { closeForegroundWindow, createWindowController } from "@/windowController";
import { initHoloFx } from "@/holoFx";
import { getDisplayAutoCloseDelay } from "@/displayTiming";
import { initReadAloud, parseReadPanelCommand, readPanelAloud } from "@/readAloud";
import { detectMailProvider, extractContactQuery, extractEmailRecipientQuery, isContactCommand, isSendEmailCommand, isVoiceNo, isVoiceYes, voiceNumberChoice } from "@/emailComposeVoice";
import { chooseBestVoiceTranscript, extractVoiceCommand, normalizeVoiceTranscript, removeVoiceWakeWord, startsWithVoiceWakeWord } from "@/voiceCorrections";
import { initHoloWindows, minimizeAll, resetHoloWindowLayout } from "@/holoWindows";
import { activeScreenContext } from "@/screenContext";
import { ConfirmButton } from "@/ConfirmButton";
import { applyVisualTheme, getHUDStyleVariables, loadVisualTheme, renderHUD } from "@/theme";
import { SiriusInfoHub, SiriusInfoWheel } from "@/hud/SiriusHudPanels";
import { restoreHudPanel } from "@/hud/hudPanelState";
import { BACKEND_BASE_URL } from "@/lib/api";
import { websocketProtocols } from "@/lib/sessionToken";
import "@/App.css";
import "@/mobileModulePages.css";
import "@/desktopModuleInteriors.css";
import { AmbientEngine } from "@/ambientAudio";
import { APP_RELEASE, APP_VERSION } from "@/version";
import ProviderLogo from "@/components/ProviderLogo";
import { parseMemorizeCommand } from "@/memoryCommand";
import LanguageSwitcher from "@/i18n/LanguageSwitcher";
import { PORTRAIT_SCREEN_URL, portraitCommand, portraitPhase, usePortraitBroadcast } from "@/portraitRemote";

const SiriusAvatar3D = lazy(() => import("@/components/SiriusAvatar3D"));

/* executeIntent moved into the real App component (see later in the file) */

// Chaque recharge ouvre un espace de travail rangé. Seules les géométries
// transitoires des fenêtres sont oubliées: mémoire, profil, clés et projets restent intacts.
if (typeof window !== "undefined") {
  resetHoloWindowLayout();
  restoreHudPanel("info-hub");
  try {
    [
      "sirius_panel_pos",
      "sirius_media_window_geometry_v1",
      "sirius_display_geo_v2",
      "sirius_progress_pos",
    ].forEach((key) => localStorage.removeItem(key));
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (key?.startsWith("sirius_hud_float_")) localStorage.removeItem(key);
    }
  } catch (_) {}
}

// HUD ΣIRIUS — interface holographique
// Ne pas tenter de créer un WebSocket local si aucun backend n'est réellement attendu.
const NATIVE_APP = typeof window !== "undefined"
  && window.location.hostname === "localhost"
  && window.location.protocol === "https:";
const WS_URL = process.env.REACT_APP_WS_URL || (NATIVE_APP ? "wss://api.sirius-assistant.fr/api/ws" : "");
const ARGUS_ALERT_DISMISS_MS = 30 * 60 * 1000;
const VOICE_VERIFIED_FEEDBACK_MS = 2500;

// Silence après lequel une phrase dictée est considérée terminée et envoyée au traitement.
const PHRASE_SILENCE_MS = 1200;

// Correspondance tâche ΣIRIUS -> fenêtre de progression globale
const progressMap = {};

const BACKEND_BASE = BACKEND_BASE_URL;
const API = BACKEND_BASE + "/api";
const BRIEFING_CONTEXT_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const dispatchAutonomousVideoAction = (action) => {
  const prompt = typeof action?.prompt === "string" ? action.prompt.trim() : "";
  if (typeof window === "undefined" || action?.type !== "video_generation" || !prompt) return false;
  window.dispatchEvent(new CustomEvent("sirius:video-generation", { detail: { ...action, prompt } }));
  return true;
};


// Logos holographiques dédiés (or & cyan) — remplacent l'icône Landmark partagée
const HoloLogo = ({ src, size = 16 }) => (
  <img src={src} width={size} height={size} alt="" style={{ objectFit: "contain", filter: "drop-shadow(0 0 5px rgba(216, 184, 117, 0.55))" }} />
);
const ThemisLogo = ({ size = 16 }) => <HoloLogo src="/holo/logo-themis.png" size={size} />;
const PantheonLogo = ({ size = 16 }) => <HoloLogo src="/holo/logo-pantheon.png" size={size} />;
const MythosLogo = ({ size = 16 }) => <HoloLogo src="/holo/logo-mythos.png" size={size} />;

// Salutation adaptée à l'heure du sanctuaire (aube dorée, jour, crépuscule, nuit feutrée)
const PHASE_GREETINGS = {
  dawn: (n) => `Bonjour${n}. L'aube dorée se lève sur le sanctuaire.`,
  day: (n) => `Bonjour${n}.`,
  dusk: (n) => `Bonsoir${n}. Le crépuscule embrase le sanctuaire.`,
  night: (n) => `Bonsoir${n}. La nuit veille sur le sanctuaire, je reste à voix feutrée.`,
};
const greetByPhase = (name) => PHASE_GREETINGS[phaseOfDay()](name ? " " + name : "");

// Profil + clés API stockés localement sur le PC de chaque utilisateur
const loadProfile = () => {
  try { return JSON.parse(localStorage.getItem("sirius_profile")) || null; } catch { return null; }
};
const loadKeys = () => {
  return loadApiKeys();
};
// Mémoire long terme datée : accepte l'ancien format (chaînes) et le nouveau ({t, d})
const loadMemory = () => {
  try {
    const raw = JSON.parse(localStorage.getItem("sirius_memory")) || [];
    return raw.map((m) => (typeof m === "string" ? { t: m, d: null } : m)).filter((m) => m && m.t);
  } catch { return []; }
};
const signaturePreviewText = (user) => {
  const preferences = user?.preferences || {};
  const name = preferences.signature_name || user?.name || "M. Daniel Partel";
  const accountEmail = user?.email && !user.email.toLowerCase().endsWith("@sirius.local") ? user.email : "";
  const email = preferences.signature_email || accountEmail;
  const emailLine = email ? `\nE-mail : ${email}` : "";
  return `\n\n—\nMessage envoyé par ΣIRIUS, assistant de ${name}${emailLine}\n© 2026 ΣIRIUS par ${name} — Tous droits réservés.`;
};
const todayStr = () => getLocalDateKey();


// Verbe exprimant une demande de liaison de compte, quelle que soit la tournure employée.
const CONNECT_VERB = /\b(?:connect\w*|connexion|reconnect\w*|relie|relier|associe|associer|autorise|autoriser|lie|lier|branche|brancher)\b/i;
const MS_AUTH_TTL_MS = 12 * 60 * 60 * 1000;

// (horloge isolée dans liveStats.js : LiveClock / LiveDate — évite un re-render global chaque seconde)


const isAbortError = (error) => {
  if (!error) return false;
  if (error.name === "AbortError") return true;
  if (error.code === 20) return true;
  return /abort/i.test(String(error.message || ""));
};

const imageFileToBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error("Lecture de l'image de référence impossible."));
  reader.onload = () => {
    const encoded = String(reader.result || "").split(",", 2)[1];
    if (!encoded) reject(new Error("Image de référence vide."));
    else resolve(encoded);
  };
  reader.readAsDataURL(file);
});

function App() {
  const isAndroidNative = Capacitor.getPlatform() === "android";
  const isElectronDesktop = Boolean(window.siriusDesktop
    || (typeof navigator !== "undefined" && /Electron/i.test(navigator.userAgent || "")));
  const isReferenceHome = isAndroidNative || isElectronDesktop;
  const streamDisplayIdRef = useRef(null);
  const streamTypingRef = useRef({ timer: null, target: "", shown: 0, done: false });
  const [voicePhase, setVoicePhase] = useState("idle");
  const voicePhaseRef = useRef(voicePhase);
  voicePhaseRef.current = voicePhase;
  const [voiceMessage, setVoiceMessage] = useState("");
  const [voiceValidation, setVoiceValidation] = useState("idle");
  useEffect(() => {
    if (voiceValidation !== "verified") return undefined;
    const timer = setTimeout(() => setVoiceValidation((current) => current === "verified" ? "idle" : current), VOICE_VERIFIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [voiceValidation]);
  const [showVoiceDiagnostic, setShowVoiceDiagnostic] = useState(false);
  const [showAvatar, setShowAvatar] = useState(false);
  const avatarToggleRef = useRef(null);
  const avatarCloseRef = useRef(null);
  useEffect(() => {
    if (showAvatar) avatarCloseRef.current?.focus();
  }, [showAvatar]);
  const [avatarExpanded, setAvatarExpanded] = useState(false);
  const closeAvatar = useCallback(() => {
    setShowAvatar(false);
    setAvatarExpanded(false);
    avatarToggleRef.current?.focus();
  }, []);
  const [androidRecognition, setAndroidRecognition] = useState(() =>
    localStorage.getItem("sirius_android_stt") === "native" ? "native" : "server");
  const androidRecognitionRef = useRef(androidRecognition);
  androidRecognitionRef.current = androidRecognition;
  const nativeRecognitionRef = useRef(null);
  if (!nativeRecognitionRef.current) nativeRecognitionRef.current = createNativeRecognition();
  const nativeUnavailableRef = useRef(false);
  const nativeStartingRef = useRef(false);
  const handsFreeRef = useRef(null);
  const [handsFreeAvailable, setHandsFreeAvailable] = useState(false);
  const [handsFreePhase, setHandsFreePhase] = useState("stopped");
  const [saveVoiceDiagnostic, setSaveVoiceDiagnostic] = useState(false);
  const stopNativeCaptureRef = useRef(() => {});
  const stopCaptureRef = useRef(() => {});
  const [resumedCommand, setResumedCommand] = useState(null);
  const [, refreshVoiceSession] = useState(0);
  const voiceSessionRef = useRef(null);
  if (!voiceSessionRef.current) voiceSessionRef.current = createVoiceSession();
  const renderVoiceSignal = voiceSessionRef.current.signal;
  const voiceSeriesPendingRef = useRef(false);
  const speakAsCharacter = useCallback((message, options) => {
    if (voiceSessionRef.current.stopped || renderVoiceSignal.aborted) return;
    void handsFreeRef.current?.setBlocked(true);
    speakCharacterVoice(message, options);
  }, [renderVoiceSignal]);
  const stopVoiceRef = useRef(() => {});
  const currentSpokenRef = useRef("");
  const lastBulletinRef = useRef(null);
  const bulletinRunRef = useRef(0);
  const onSpeechStartRef = useRef(() => {});
  const onSpeechEndRef = useRef(() => {});
  const startInterruptListenerRef = useRef(() => {});
  const stopInterruptListenerRef = useRef(() => {});

  const speakOut = useCallback((message, { quick = false } = {}) => {
    if (voiceSessionRef.current.stopped || renderVoiceSignal.aborted) return;
    const signal = renderVoiceSignal;
    if (!message) {
      setStatus("idle");
      return;
    }
    currentSpokenRef.current = message;
    void handsFreeRef.current?.setBlocked(true);
    const t0 = performance.now();
    if (window._siriusTTSTimer) clearTimeout(window._siriusTTSTimer);
    const finishTimedOutSpeech = () => {
      if (signal.aborted) return;
      setVoiceMessage("La réponse vocale a dépassé le délai prévu.");
      setVoicePhase("idle");
      cancelSpeech();
      stopInterruptListenerRef.current();
      onSpeechEndRef.current();
    };
    window._siriusTTSTimer = setTimeout(finishTimedOutSpeech, 30000);

    speakFr(message, {
      ...(quick ? { quick: true } : {}),
      onpending: () => {
        if (!signal.aborted) {
          speakingRef.current = true;
          stopCaptureRef.current();
          setVoicePhase("preparing");
        }
      },
      onstart: () => {
        if (signal.aborted) return;
        setVoicePhase("speaking");
        clearTimeout(window._siriusTTSTimer);
        const safetyTimeoutMs = Math.max(10000, (message.length / 8) * 1000 + 5000);
        window._siriusTTSTimer = setTimeout(finishTimedOutSpeech, safetyTimeoutMs);
        setStatus("speaking");
        setMetrics((m) => ({ ...m, tts: { ...m.tts, latMs: Math.round(performance.now() - t0), count: m.tts.count + 1 } }));
        onSpeechStartRef.current();
        if (autoMicRef.current && !micOnRef.current) startInterruptListenerRef.current();
      },
      onend: () => {
        if (signal.aborted) return;
        setVoicePhase("idle");
        if (window._siriusTTSTimer) clearTimeout(window._siriusTTSTimer);
        setMetrics((m) => ({ ...m, tts: { ...m.tts, durMs: Math.round(performance.now() - t0) } }));
        stopInterruptListenerRef.current();
        onSpeechEndRef.current();
        setStatus("idle");
      },
      onerror: () => {
        if (signal.aborted) return;
        if (window._siriusTTSTimer) clearTimeout(window._siriusTTSTimer);
        stopInterruptListenerRef.current();
        onSpeechEndRef.current();
        setStatus("idle");
      }
    });
  }, [renderVoiceSignal]);

  // ──👉 EXECUTEINTENT (collé automatiquement) — garder au tout début du composant App
  const executeIntentImpl = (d) => {
    const act = d.action;
    const target = typeof d.target === "string" ? d.target.toLowerCase().trim() : "";
    const confirm = (msg, options) => { setStatus("speaking"); setText(msg); speakOut(msg, options); };
    const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (act === "minimize_all") {
      cancelCascadeRef.current();
      const n = minimizeAll();
      confirm(d.say || (n === 0 ? "Rien à ranger, aucune fenêtre ouverte." : n === 1 ? "C'est rangé, une fenêtre réduite en pastille." : `C'est rangé, ${n} fenêtres réduites en pastilles.`));
      return true;
    }
    if (act === "stop_reading") { cancelSpeech(); setStatus("idle"); setText("D'accord, je me tais."); return true; }
    if (act === "vision_look") { setVisionAuto(true); setShowVision(true); confirm(d.say || "Un instant, j'observe ce que tu me montres."); return true; }
    if (act === "web_agent" && target) { launchWebAgent(d.target.trim()); return true; }
    if (act === "daily_briefing") {
      setStatus("thinking");
      setText("Je prépare ton briefing du jour.");
      if (runBriefingRef.current) runBriefingRef.current(true);
      return true;
    }
    if (act === "stop_music") { if (ambientRef.current) ambientRef.current.pause(); confirm(d.say || "Musique d'ambiance coupée."); return true; }
    if (act === "play_music") { if (ambientRef.current) ambientRef.current.play().catch(() => {}); confirm(d.say || "Musique d'ambiance relancée."); return true; }
    if (act === "spotify") {
      setShowSpotifyWin(true);
      confirm(d.say || "J'ouvre le lecteur Spotify.");
      return true;
    }
    if (act === "media_control") {
      setMediaIntent(d.media || {});
      setShowMediaHud(true);
      confirm(d.say || "J'ouvre le controle multimedia.");
      return true;
    }
    if (act === "productivity_control") {
      setProductivityIntent(d.productivity || {});
      setShowProductivity(true);
      confirm(d.say || "J'ouvre le module Productivite et Travail.");
      return true;
    }
    if (act === "open_module") {
      const it = moduleItemsRef.current.find((m) => m.id === target);
      if (it) return openModuleByName(target);
      const extra = { setup: () => setShowSetup(true), gallery: () => setShowGallery(true), outlook: () => launchOutlookMail(), outlook_agenda: () => launchOutlookAgenda(), outlook_read: () => readMailAloud() }[target];
      if (extra) { extra(); confirm(d.say || "C'est ouvert."); return true; }
      if (openModuleByName(target)) return true;
      reportModuleOpenFailure();
      return true;
    }
    if (act === "close_module" && target) {
      cancelCascadeRef.current();
      const controller = createWindowController({
        setDisplayOpen, setShowFiles, setShowArchitect, setShowPantheon, setShowCortex, setShowNexus,
        setShowOracle, setShowNummarius, setShowEuropeana, setHaccp, setShowPrime, setShowDev,
        setShowAnalytics, setShowMemory, setShowMemoryMgr, setShowArgus, setShowKeysStatus, setShowCalendar,
        setShowFaceId, setShowKeraunos, setShowEspace, setShowAbout, setShowLocus, setShowAtlas,
        setShowHeracles, setShowHephaistos, setShowMythosGallery, setShowTrailer, setShowPromo, setShowThemis,
        setShowAgora, setShowSolon, setShowPromethee, setShowCalliope, setShowPythagore, setShowNews,
        setShowPackager, setShowInstall, setShowScripts, setShowVision, setShowAdmin, setShowSetup,
        setShowGallery, setShowSpotifyWin, setShowMediaHud, setShowMediaModules, setShowProductivity, setShowInfoWheel,
        setActiveWorkModule, setShowPlans, setShowPhoto3D, setShowConnections, setShowReveil, setShowEnterprise, setShowWorkDossiers, setShowSportCoach, setShowVoiceProfile,
        setShowCartographie,
      });
      if (controller.close(target)) { confirm(d.say || "Fenêtre fermée.", { quick: true }); return true; }
      return false;
    }
    if (act === "minimize_module" && target) {
      const it = moduleItemsRef.current.find((m) => m.id === target);
      const label = norm((it ? it.label : target).split("—")[0]).trim();
      for (const w of document.querySelectorAll(".holo-win:not(.holo-minimized)")) {
        const t = w.querySelector(".zeus-title, .eu-title, .gcal-title, .setup-title, h1, h2");
        const title = norm((t && t.textContent) || w.getAttribute("data-testid") || "");
        if (title.includes(label) || label.includes(title.trim()) || norm(w.getAttribute("data-testid") || "").includes(target)) {
          const btn = w.querySelector(".holo-win-min");
          if (btn) { btn.click(); confirm(d.say || "Fenêtre réduite en pastille."); return true; }
        }
      }
      return false;
    }
    return false;
  };
  const executeIntentRef = useRef(executeIntentImpl);
  executeIntentRef.current = executeIntentImpl;
  const executeIntent = useCallback((d) => executeIntentRef.current(d), []);

  const [profile, setProfile] = useState(loadProfile);
  const [keys, setKeys] = useState(loadKeys);
  const [memory, setMemory] = useState(loadMemory);
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const saveMemory = useCallback((arr) => {
    setMemory(arr);
    localStorage.setItem("sirius_memory", JSON.stringify(arr));
  }, []);
  
  // Connection status badge for Google & Microsoft: bounded polling, no overlap, paused in background.
  const [connectionStatus, setConnectionStatus] = useState({ google: false, microsoft: false });
  useEffect(() => {
    let stopped = false;
    let requestController = null;
    let timer = null;
    const checkStatus = async () => {
      if (stopped || document.hidden) return;
      requestController?.abort();
      requestController = new AbortController();
      try {
        const [gRes, mRes] = await Promise.all([
          fetch(`${API}/calendar/status`, { credentials: "include", signal: requestController.signal }).then(r => r.ok ? r.json() : { connected: false }).catch(() => ({ connected: false })),
          fetch(`${API}/auth/microsoft/status`, { credentials: "include", signal: requestController.signal }).then(r => r.ok ? r.json() : { connected: false }).catch(() => ({ connected: false })),
        ]);
        if (!stopped) setConnectionStatus({ google: gRes.connected || false, microsoft: mRes.connected || false });
      } catch (error) {
        if (error.name !== "AbortError" && !stopped) setConnectionStatus({ google: false, microsoft: false });
      }
    };
    checkStatus();
    const onVisibility = () => { if (!document.hidden) checkStatus(); };
    document.addEventListener("visibilitychange", onVisibility);
    timer = setInterval(checkStatus, 30000);
    return () => {
      stopped = true;
      clearInterval(timer);
      requestController?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    const reportPhase = (event) => {
      if (voiceSessionRef.current.stopped) return;
      if (event.detail === "preparing") {
        speakingRef.current = true;
        void handsFreeRef.current?.setBlocked(true);
      }
      if (event.detail === "speaking") onSpeechStartRef.current();
      if (event.detail === "idle") {
        if (voiceSeriesPendingRef.current) {
          setVoicePhase("thinking");
          return;
        }
        onSpeechEndRef.current();
      }
      setVoicePhase(event.detail);
    };
    window.addEventListener("sirius-voice-phase", reportPhase);
    return () => window.removeEventListener("sirius-voice-phase", reportPhase);
  }, []);

  const [showSetup, setShowSetup] = useState(() => !localStorage.getItem("sirius_profile"));
  const [setupInitialTab, setSetupInitialTab] = useState("profil");
  // Premier lancement : assistant guidé ; l'écran complet reste accessible en « mode expert ».
  const [firstRunWizard, setFirstRunWizard] = useState(() => !localStorage.getItem("sirius_profile"));
  const [showMemory, setShowMemory] = useState(false);
  const [musicChoice, setMusicChoice] = useState(null);
  const [spotify, setSpotify] = useState(() => {
    try { return JSON.parse(localStorage.getItem("sirius_spotify")) || null; } catch { return null; }
  });
  const spotifyRef = useRef(spotify);
  spotifyRef.current = spotify;
  const [nowPlaying, setNowPlaying] = useState(null);
  const saveSpotify = useCallback((tok) => {
    setSpotify(tok);
    if (tok) localStorage.setItem("sirius_spotify", JSON.stringify(tok));
    else localStorage.removeItem("sirius_spotify");
  }, []);
  // Jeton de session applicatif obtenu après la connexion Outlook (cf. postMessage
  // "microsoft-auth"). Le cookie posé par le callback Microsoft ne sert à rien : il est posé
  // sur l'origine de MICROSOFT_REDIRECT_URI, différente de celle utilisée par le SPA pour
  // appeler l'API (localhost vs 127.0.0.1) — sans ce jeton rejoué en Authorization: Bearer,
  // tous les appels /api/microsoft/* échouent en 401 malgré une connexion "réussie".
  // Sécurité : ce jeton reste en localStorage (accessible au JS de la page) pour garder la
  // connexion active d'une session à l'autre, mais on limite la fenêtre d'exposition en cas
  // de faille XSS en l'expirant côté client après 12h (durée alignée sur le jeton d'accès
  // applicatif, cf. _ACCESS_TTL_SECONDS dans auth_api.py) — au-delà, il faut se reconnecter.
  const [msAuth, setMsAuth] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("sirius_ms_auth")) || null;
      if (raw && raw.saved_at && Date.now() - raw.saved_at > MS_AUTH_TTL_MS) {
        localStorage.removeItem("sirius_ms_auth");
        return null;
      }
      return raw;
    } catch { return null; }
  });
  const msAuthRef = useRef(msAuth);
  msAuthRef.current = msAuth;
  const saveMsAuth = useCallback((tok) => {
    const stamped = tok ? { ...tok, saved_at: Date.now() } : null;
    setMsAuth(stamped);
    if (stamped) localStorage.setItem("sirius_ms_auth", JSON.stringify(stamped));
    else localStorage.removeItem("sirius_ms_auth");
  }, []);
  // Ajoute automatiquement l'en-tête Authorization pour tous les appels Outlook/e-mails ;
  // purge aussi le jeton expiré (>12h) pour ne pas le laisser traîner inutilement.
  const msFetch = useCallback((path, options = {}) => {
    const cur = msAuthRef.current;
    if (cur && cur.saved_at && Date.now() - cur.saved_at > MS_AUTH_TTL_MS) {
      saveMsAuth(null);
      return fetch(`${API}${path}`, options);
    }
    const token = cur?.access_token;
    const headers = { ...(options.headers || {}) };
    if (token) headers.Authorization = "Bearer " + token;
    return fetch(`${API}${path}`, { ...options, headers });
  }, [saveMsAuth]);

  // Attempt silent token refresh if we get a 401
  const msFetchWithRefresh = useCallback(async (path, options = {}) => {
    let resp = await msFetch(path, options);
    if (resp.status === 401) {
      try {
        const refreshResp = await fetch(`${API}/microsoft/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
        });
        if (refreshResp.ok) {
          resp = await msFetch(path, options);
        }
      } catch (e) {}
    }
    return resp;
  }, [msFetch]);

  const fetchWithRefresh = useCallback(async (path, options = {}) => {
    let resp = await fetch(`${API}${path}`, options);
    if (resp.status === 401) {
      try {
        const refreshResp = await fetch(`${API}/calendar/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
        });
        if (refreshResp.ok) {
          resp = await fetch(`${API}${path}`, options);
        }
      } catch (e) {}
    }
    return resp;
  }, []);
  const userName = (profile?.name || "").trim();
  const welcomeFirstName = userName.split(/\s+/)[0];
  const welcomeName = welcomeFirstName.charAt(0).toLocaleUpperCase("fr-FR") + welcomeFirstName.slice(1);
  const [status, setStatus] = useState("idle");
  const [booting, setBooting] = useState(true);
  const finishBoot = useCallback(() => setBooting(false), []);
  const volume = undefined; // → statusPulseRef.current.volume (sans re-render)
  const [text, setText] = useState(
    `${greetByPhase(userName)} Tous mes systèmes sont en ligne. ${APP_RELEASE}.`
  );
  const textRef = useRef(text);
  textRef.current = text;
  const [connected, setConnected] = useState(false);
  const [isShuttingDown, setIsShuttingDown] = useState(false);
  const isLocalDevServer = typeof window !== "undefined"
    && window.location.protocol === "http:"
    && ["localhost", "127.0.0.1"].includes(window.location.hostname)
    && window.location.port !== "8001";
  const [cpu, ram] = [undefined, undefined]; // → useLiveStats (liveStats.js), sans re-render global
  const [cmd, setCmd] = useState("");
  const [imageReference, setImageReference] = useState(null);
  const imageReferenceRef = useRef(null);
  const imageReferenceInputRef = useRef(null);
  const wsRef = useRef(null);
  const backendStatsActiveRef = useRef(false);
  // Garde-fou : une seule tentative de renouvellement de jeton par cycle de connexion.
  const wsRefreshedRef = useRef(false);
  const spotifyRequestRef = useRef(false);
  const briefingInFlightRef = useRef(null);
  const recognitionRef = useRef(null);
  const phraseSilenceTimerRef = useRef(null);
  const serverRecorderRef = useRef(null);
  const serverStreamSttRef = useRef(null);
  const microphoneStartPendingRef = useRef(false);
  const microphoneRequestCooldownRef = useRef(0);
  const serverRecorderStreamRef = useRef(null);
  const serverRecorderTimerRef = useRef(null);
  const serverSilenceCleanupRef = useRef(null);
  const discardServerRecordingRef = useRef(false);
  const preferServerSttRef = useRef(useServerTranscription(Capacitor.getPlatform()));
  const microphoneSessionRef = useRef(0);
  const micOnRef = useRef(false);
  // Push-to-talk (talkie-walkie) : maintenir Espace ou le bouton dédié
  const [pttActive, setPttActive] = useState(false);
  const pttRef = useRef(false);
  const speakingRef = useRef(false);
  const isBusy = useRef(false); // ⚡ Verrou anti-surchauffe / anti-doublon (partagé entre resolveIntent et handleCommand)
  // handleCommand est redéfini à chaque rendu : la référence évite que processCommand ne fige une version périmée.
  const handleCommandRef = useRef(null);
  const chronosConfirmationRef = useRef(null);
  const dlcLabelPendingRef = useRef(null);
  const lastLabelPrintRef = useRef(null);
  // Confirmation d'une route HERMES sensible sans dialogue dédié : { say, run, route, commandId }.
  const pendingRouteConfirmRef = useRef(null);
  const routeHandlersRef = useRef({});
  const workPreviewPendingRef = useRef(false);
  const haccpActivityPendingRef = useRef(null);
  const workConversationContextRef = useRef({ work_context_clear: true });
  const updateWorkConversationContext = useCallback((dossierId, expiresAt, origin = "conversation") => {
    workPreviewPendingRef.current = false;
    workConversationContextRef.current = dossierId
      ? { work_dossier_id: dossierId, origin, ...(expiresAt ? { expires_at: expiresAt } : {}) } : { work_context_clear: true };
  }, []);
  const updateWorkScreenContext = useCallback((dossierId) => {
    if (!dossierId && workConversationContextRef.current.origin !== "screen") return;
    updateWorkConversationContext(dossierId, null, "screen");
  }, [updateWorkConversationContext]);
  const [micOn, setMicOn] = useState(false);
  const [captureMicOn, setCaptureMicOn] = useState(false);
  const [interruptMicOn, setInterruptMicOn] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [ecoMode, setEcoMode] = useState(() => localStorage.getItem("sirius_eco") === "1");
  const [reduceVisualEffects, setReduceVisualEffects] = useState(() => loadHud().reducedMotion || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false);
  const [visualTheme, setVisualTheme] = useState(loadVisualTheme);
  const [showAudioDiagnostics, setShowAudioDiagnostics] = useState(loadShowAudioDiagnostics);
  useEffect(() => {
    const sync = (event) => setShowAudioDiagnostics(event?.detail?.enabled ?? loadShowAudioDiagnostics());
    window.addEventListener(AUDIO_DIAGNOSTICS_EVENT, sync);
    return () => window.removeEventListener(AUDIO_DIAGNOSTICS_EVENT, sync);
  }, []);
  useEffect(() => {
    const sync = () => setVisualTheme(loadVisualTheme());
    window.addEventListener("sirius-visual-theme-changed", sync);
    return () => window.removeEventListener("sirius-visual-theme-changed", sync);
  }, []);
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceVisualEffects(!!loadHud().reducedMotion || !!media?.matches);
    window.addEventListener("sirius-hud-preferences", sync);
    media?.addEventListener?.("change", sync);
    return () => { window.removeEventListener("sirius-hud-preferences", sync); media?.removeEventListener?.("change", sync); };
  }, []);
  useEffect(() => { localStorage.setItem("sirius_eco", ecoMode ? "1" : "0"); }, [ecoMode]);
  const [windowHidden, setWindowHidden] = useState(() => document.hidden);
  useEffect(() => {
    const syncVisibility = () => setWindowHidden(document.hidden);
    document.addEventListener("visibilitychange", syncVisibility);
    return () => document.removeEventListener("visibilitychange", syncVisibility);
  }, []);
  // Mains libres suspendu : ne pas restaurer une ancienne activation.
  const [autoMic, setAutoMic] = useState(false);
  const autoMicRef = useRef(autoMic);
  autoMicRef.current = autoMic;
  const conversationMicRef = useRef(false);
  const conversationFailuresRef = useRef(0);
  // Le profil vocal vérifié reste valable quelques minutes : un aller-retour serveur de moins par phrase.
  const voiceIdentityReadyUntilRef = useRef(0);
  useEffect(() => { localStorage.setItem("sirius_auto_mic", autoMic ? "1" : "0"); }, [autoMic]);
  const startListenRef = useRef(null);
  const autoListenTimerRef = useRef(null);
  const [weather, setWeather] = useState(null);
  const [activeCard, setActiveCard] = useState(null);
  const cardTimer = useRef(null);
  const sessionId = useRef("sirius-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
  const ambientRef = useRef(null); // musique d'ambiance
  const playerDeviceRef = useRef(null); // lecteur Spotify intégré (Web Playback SDK)
  // Pop-ups holographiques contextuels (gérés par Sirius, fermés manuellement)
  const [popups, setPopups] = useState([]);
  // Visionneuse d'archives plein écran (clic sur une image de pop-up)
  const [archiveView, setArchiveView] = useState(null);
  const [showEuropeana, setShowEuropeana] = useState(false);
  const [webWindows, setWebWindows] = useState([]);
  // Clé Kimi K3 côté serveur (DANIEL_DEV_K3) : active l'IA cloud même sans clé saisie par l'utilisateur
  const [envGroq, setEnvGroq] = useState(false);
  const envGroqRef = useRef(false);
  // Témoin cerveau : quelle clé alimente Sirius (personnelle / serveur / repli-serveur)
  const [keySource, setKeySource] = useState(null);
  useEffect(() => {
    fetch(`${API}/chat/status`).then((r) => r.json()).then((d) => {
      setEnvGroq(!!d.groq_env);
      envGroqRef.current = !!d.groq_env;
    }).catch(() => {});
  }, []);
  // ΣIRIUS DISPLAY : panneau piloté par Sirius — s'ouvre automatiquement, se ferme après
  const [display, setDisplay] = useState({ type: "idle" });
  const [displayHistory, setDisplayHistory] = useState([]);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [liveDossierId, setLiveDossierId] = useState("");
  const displayCloseTimer = useRef(null);
  const pinDisplay = useCallback(() => { clearTimeout(displayCloseTimer.current); }, []);
  useEffect(() => {
    if (!displayOpen) return;
    const commandArea = document.querySelector(".sirius-command-area");
    const root = commandArea?.closest(".sirius-root");
    const header = document.querySelector(".sirius-root > header");
    if (!root || !commandArea) return;
    const update = () => {
      const commandTop = commandArea.getBoundingClientRect().top;
      const headerBottom = header?.getBoundingClientRect().bottom || 64;
      root.style.setProperty("--display-command-space", `${Math.max(84, window.innerHeight - commandTop + 8)}px`);
      root.style.setProperty("--display-header-space", `${Math.max(8, headerBottom + 8)}px`);
    };
    update();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(commandArea);
    if (header) observer?.observe(header);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [displayOpen]);
  useEffect(() => () => clearTimeout(displayCloseTimer.current), []);
  const showOnDisplay = useCallback((item) => {
    const entry = { ...item, id: Date.now() + Math.random() };
    setDisplay(entry);
    setDisplayHistory((h) => [entry, ...h].slice(0, 8));
    setDisplayOpen(true);
    clearTimeout(displayCloseTimer.current);
    const closeDelay = getDisplayAutoCloseDelay(item);
    if (closeDelay) {
      displayCloseTimer.current = setTimeout(() => setDisplayOpen(false), closeDelay);
    }
  }, []);
  const openWebWindow = useCallback((url, titre, iframeOk, noscript) => {
    showOnDisplay({ type: "web", url, titre, iframeOk, noscript: !!noscript });
  }, [showOnDisplay]);
  // Réponse en direct : la fenêtre ΣIRIUS DISPLAY révèle le texte comme une frappe en
  // temps réel. Le cerveau peut générer toute la réponse très rapidement :
  // seconde : sans cadence d'affichage, le texte apparaîtrait d'un bloc. Un minuteur
  // révèle donc le texte à vitesse de lecture, en accélérant si le retard s'accumule.
  const beginDisplayResponse = useCallback((question = "") => {
    const previous = streamTypingRef.current;
    clearInterval(previous.timer);
    const id = streamDisplayIdRef.current;
    if (id) {
      const complete = (entry) => entry.id === id ? { ...entry, contenu: previous.target } : entry;
      setDisplay(complete);
      setDisplayHistory((history) => history.map(complete));
    }
    streamDisplayIdRef.current = null;
    streamTypingRef.current = { timer: null, target: "", shown: 0, done: false, question };
  }, []);
  useEffect(() => () => clearInterval(streamTypingRef.current.timer), []);
  const streamOnDisplay = useCallback((contenu, done = false, titre = "ΣIRIUS — RÉPONSE") => {
    const st = streamTypingRef.current;
    st.target = contenu || "";
    if (done) st.done = true;
    if (!streamDisplayIdRef.current) {
      const entry = { type: "message", titre, question: st.question, contenu: "", id: Date.now() + Math.random() };
      streamDisplayIdRef.current = entry.id;
      st.shown = 0;
      st.done = done;
      setDisplay(entry);
      setDisplayHistory((h) => [entry, ...h].slice(0, 8));
      setDisplayOpen(true);
      clearTimeout(displayCloseTimer.current);
    }
    if (st.timer) return;
    st.timer = setInterval(() => {
      const cur = streamTypingRef.current;
      const id = streamDisplayIdRef.current;
      if (!id) { clearInterval(cur.timer); cur.timer = null; return; } // flux interrompu
      // Cadence de lecture confortable (~25 car./s), accélérant seulement si un très
      // gros texte s'accumule (ex: briefing) pour ne jamais dépasser ~50 car./s.
      const backlog = cur.target.length - cur.shown;
      cur.shown = Math.min(cur.target.length, cur.shown + Math.min(2, Math.max(1, Math.ceil(backlog / 250))));
      const visible = cur.target.slice(0, cur.shown);
      setDisplay((d) => (d && d.id === id ? { ...d, contenu: visible } : d));
      if (cur.shown >= cur.target.length) {
        clearInterval(cur.timer);
        cur.timer = null;
      }
      if (cur.shown >= cur.target.length && cur.done) {
        streamDisplayIdRef.current = null;
        setDisplayHistory((h) => h.map((e) => (e.id === id ? { ...e, contenu: cur.target } : e)));
        const closeDelay = getDisplayAutoCloseDelay({ type: "message", contenu: cur.target });
        if (closeDelay) {
          clearTimeout(displayCloseTimer.current);
          displayCloseTimer.current = setTimeout(() => setDisplayOpen(false), closeDelay);
        }
      }
    }, 80);
  }, []);
  const closeWebWindow = useCallback((id) => {
    setWebWindows((ws) => ws.filter((w) => w.id !== id));
  }, []);

  const readOwnDisplay = useCallback(async () => {
    const signal = voiceSessionRef.current.signal;
    pinDisplay();
    const body = document.querySelector('[data-testid="sirius-display-body"]');
    const fullMessage = display.type === "message" && !body?.querySelector('[data-testid="sirius-display-pasted"]')
      ? (streamDisplayIdRef.current === display.id ? streamTypingRef.current.target : display.contenu || "") : "";
    const content = fullMessage || displayReadingText(body, display.legende || "");
    if (!content) {
      setVoiceMessage(display.type === "web"
        ? "Le texte de cette page intégrée n'est pas accessible à la lecture. Fournissez son texte pour que je le lise."
        : "Aucun texte accessible à lire dans mon ΣIRIUS Display.");
      return;
    }
    cancelSpeech();
    void handsFreeRef.current?.setBlocked(true);
    voiceSeriesPendingRef.current = true;
    speakingRef.current = true;
    setVoicePhase("preparing");
    try {
      for (const phrase of splitDisplayReading(content)) {
        if (signal.aborted) return;
        await speakSeries(phrase, { onstart: () => {
          if (!signal.aborted) { setVoicePhase("speaking"); onSpeechStartRef.current(); }
        } });
      }
    } catch (error) {
      if (!signal.aborted) {
        console.error("Lecture du Display :", error);
        setVoiceMessage(error.message || "Lecture du Display interrompue.");
      }
    } finally {
      if (!signal.aborted) {
        voiceSeriesPendingRef.current = false;
        setVoicePhase("idle");
        onSpeechEndRef.current();
      }
    }
  }, [display, pinDisplay]);

  // Fenêtres de tâches ΣIRIUS : ouvertes et pilotées par Sirius (créations, rendus, analyses)
  // Moteur émotionnel : humeur & énergie de Sirius (module le ton du LLM et des interventions)
  const moodBoostRef = useRef({ humeur: null, until: 0, delta: 0 });
  const computeMood = useCallback(() => {
    const h = new Date().getHours();
    let humeur = "focalisé", energie = 70;
    if (h >= 6 && h < 12) { humeur = "enthousiaste"; energie = 85; }
    else if (h >= 12 && h < 19) { humeur = "focalisé"; energie = 70; }
    else if (h >= 19) { humeur = "calme"; energie = 55; }
    else { humeur = "en veille basse"; energie = 35; }
    const b = moodBoostRef.current;
    if (b.until > Date.now()) {
      if (b.humeur) humeur = b.humeur;
      energie = Math.max(5, Math.min(100, energie + b.delta));
    }
    return { humeur, energie };
  }, []);
  const moodEvent = useCallback((type) => {
    const map = {
      task_done: { humeur: "enthousiaste", delta: 12, min: 10 },
      task_fail: { humeur: "vigilant", delta: -8, min: 10 },
      alert: { humeur: "vigilant", delta: -5, min: 15 },
      idle: { humeur: "calme", delta: -10, min: 20 },
    };
    const m = map[type];
    if (!m) return;
    moodBoostRef.current = { humeur: m.humeur, delta: m.delta, until: Date.now() + m.min * 60000 };
  }, []);
  // Proactivité : suivi d'activité + annonce différée (speakOut défini plus bas)
  const speakRef = useRef(() => {});
  const lastActivityRef = useRef(Date.now());
  const idleNotifiedRef = useRef(false);
  const cpuRef = useRef(12);
  const ramRef = useRef(43);
  useEffect(() => { cpuRef.current = cpu; ramRef.current = ram; }, [cpu, ram]);

  const [tasks, setTasks] = useState([]);
  const taskCountRef = useRef(0);
  const workLogReadyRef = useRef(new Map());
  const syncWorkIntervention = useCallback((path, options = {}) => {
    return fetch(`${API}/work-log${path}`, {
      ...options,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    }).catch(() => {});
  }, []);
  const openTask = useCallback((titre, type) => {
    const n = taskCountRef.current++;
    const id = `task-${Date.now()}-${n}`;
    progressMap[id] = progress.start(titre);
    const started = syncWorkIntervention("", {
      method: "POST",
      body: JSON.stringify({ id, title: titre, task_type: type || "", project: type || "" }),
    });
    workLogReadyRef.current.set(id, started);
    setTasks((ts) => [...ts, {
      id, titre, type, status: "running", steps: [], result: null,
      x: Math.max(60, window.innerWidth - 640 - (n % 5) * 40),
      y: 84 + (n % 5) * 34,
    }]);
    return id;
  }, [syncWorkIntervention]);
  const patchTask = useCallback((id, fn) => {
    setTasks((ts) => ts.map((t) => (t.id === id ? fn(t) : t)));
  }, []);
  const pushStep = useCallback((id, label) => {
    progress.log(progressMap[id], label);
    patchTask(id, (t) => t.status !== "running" ? t : ({
      ...t,
      steps: [...t.steps.map((s) => (s.state === "active" ? { ...s, state: "done" } : s)), { label, state: "active" }],
    }));
  }, [patchTask]);
  const finishTask = useCallback((id, result) => {
    progress.done(progressMap[id], "Tâche terminée avec succès");
    delete progressMap[id];
    moodEvent("task_done");
    (workLogReadyRef.current.get(id) || Promise.resolve()).finally(() => {
      syncWorkIntervention(`/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "done", result: result?.legende || result?.texte || "Tâche terminée avec succès" }),
      });
      workLogReadyRef.current.delete(id);
    });
    patchTask(id, (t) => ({
      ...t, status: "done", result,
      steps: t.steps.map((s) => (s.state === "active" ? { ...s, state: "done" } : s)),
    }));
  }, [patchTask, moodEvent, syncWorkIntervention]);
  const failTask = useCallback((id, label) => {
    progress.error(progressMap[id], label);
    delete progressMap[id];
    moodEvent("task_fail");
    (workLogReadyRef.current.get(id) || Promise.resolve()).finally(() => {
      syncWorkIntervention(`/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "error", result: label || "Intervention interrompue" }),
      });
      workLogReadyRef.current.delete(id);
    });
    patchTask(id, (t) => ({
      ...t, status: "error",
      steps: [...t.steps.map((s) => (s.state === "active" ? { ...s, state: "done" } : s)), { label, state: "error" }],
    }));
  }, [patchTask, moodEvent, syncWorkIntervention]);
  const closeTask = useCallback((id) => {
    setTasks((ts) => ts.filter((t) => t.id !== id));
  }, []);
  // Archive en attente de confirmation d'affichage (« veux-tu que je l'affiche ? »)
  const [archiveChoice, setArchiveChoice] = useState(null);
  // Galerie des archives (commande « liste tes archives ») + navigation vocale
  const [showGallery, setShowGallery] = useState(false);
  const [galleryNav, setGalleryNav] = useState(null);
  useEffect(() => {
    if (!archiveView) return;
    const onKey = (e) => { if (e.key === "Escape") setArchiveView(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [archiveView]);
  const addPopup = useCallback((p) => {
    setPopups((prev) => [...prev.slice(-3), { id: Date.now() + Math.random(), ...p }]);
  }, []);
  const closePopup = useCallback((id) => setPopups((prev) => prev.filter((x) => x.id !== id)), []);
  // Tableau analytique : métriques temps réel du pipeline vocal
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [metrics, setMetrics] = useState({
    stt: { ms: null, conf: null, count: 0 },
    nlu: { intent: "—", count: 0 },
    ctx: { exchanges: 0 },
    pipeline: { apiMs: null, brainMs: null, search: false },
    tts: { latMs: null, durMs: null, count: 0 },
  });
  const updateMetric = useCallback((key, patch) => {
    setMetrics((m) => ({ ...m, [key]: { ...m[key], ...patch } }));
  }, []);
  const sttT0Ref = useRef(null);
  // Mode conversationnel spécial (brainstorming) + interruption naturelle
  const [mode, setMode] = useState(() => localStorage.getItem("sirius_mode") || "normal");
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const switchMode = useCallback((m) => {
    setMode(m);
    localStorage.setItem("sirius_mode", m);
  }, []);
  const interruptRecRef = useRef(null);
  const processCommandRef = useRef(null);
  // Architecte visuel (générateur de diagrammes IA)
  const [showArchitect, setShowArchitect] = useState(false);
  const [architectPrompt, setArchitectPrompt] = useState("");
  const [showPlans, setShowPlans] = useState(false);
  const [plansPrompt, setPlansPrompt] = useState("");
  const [plansMode, setPlansMode] = useState("");
  const [showPhoto3D, setShowPhoto3D] = useState(false);
  const [showFiles, setShowFiles] = useState(false);
  // Mains holographiques 3D (couche R3F superposée) + pouls synchronisé avec le réacteur
  const [hands3D, setHands3D] = useState(() => localStorage.getItem("sirius_hands3d") !== "0");
  const [showDev, setShowDev] = useState(false);
  const [showCortex, setShowCortex] = useState(false);
  const [showPrime, setShowPrime] = useState(false);
  const [showOracle, setShowOracle] = useState(false);
  const [showMemoryMgr, setShowMemoryMgr] = useState(false);
  const [outlookChoice, setOutlookChoice] = useState(null);
  // Anticipation cognitive : file d'attente des plans d'action (brouillons de réponse) à
  // confirmer un par un à la voix avant tout envoi réel — rien n'est jamais envoyé sans accord.
  const [pendingActionPlan, setPendingActionPlan] = useState(null); // { id, de, sujet, brouillon_reponse, queue }
  // Assistant e-mails Outlook (classement, actions confirmées, configuration unique)
  const [pendingEmailAction, setPendingEmailAction] = useState(null); // { action, id, label, text? }
  const [pendingEmailCompose, setPendingEmailCompose] = useState(null); // { step, query, contacts, contact, provider, subject, body }
  const [pendingEmailSetup, setPendingEmailSetup] = useState(false); // question de préférences en attente de réponse
  const lastEmailBriefingRef = useRef([]); // liste plate ordonnée du dernier "Mes e-mails" (pour "le message 2")
  const [showInstall, setShowInstall] = useState(false);
  const [showArgus, setShowArgus] = useState(false);
  const [argusAlert, setArgusAlert] = useState(null);
  const dismissedArgusAlertsRef = useRef(new Map());
  const activeArgusAlertKeyRef = useRef("");
  const [sysMode, setSysMode] = useState("normal");
  const [sysCause, setSysCause] = useState("");
  const [modeConnection, setModeConnection] = useState("local");
  const modeRequestRef = useRef(0);
  const [frugalManual, setFrugalManual] = useState(null);
  const [showVision, setShowVision] = useState(false);
  const [visionAuto, setVisionAuto] = useState(false);
  const runBriefingRef = useRef(null);
  const [showScripts, setShowScripts] = useState(false);
  const [showLocus, setShowLocus] = useState(false);
  const [locusQuery, setLocusQuery] = useState("");
  const [locusRoute, setLocusRoute] = useState(null);
  const [showAtlas, setShowAtlas] = useState(false);
  const [atlasQuery, setAtlasQuery] = useState("");
  const [atlasRoute, setAtlasRoute] = useState(null);
  const [showHeracles, setShowHeracles] = useState(false);
  const [showCartographie, setShowCartographie] = useState(false);
  const [showHephaistos, setShowHephaistos] = useState(false);
  const [heraclesInput, setHeraclesInput] = useState("");
  const [showMythosGallery, setShowMythosGallery] = useState(false);
  const [showOdysseia, setShowOdysseia] = useState(false);
  const [mythosFocus, setMythosFocus] = useState(null);
  const [showPackager, setShowPackager] = useState(false);
  const [packagerAutoInstall, setPackagerAutoInstall] = useState(false);
  const [showTrailer, setShowTrailer] = useState(false);
  const [showPromo, setShowPromo] = useState(false);
  const [showThemis, setShowThemis] = useState(false);
  const [showAgora, setShowAgora] = useState(false);
  const [showSolon, setShowSolon] = useState(false);
  const [showPromethee, setShowPromethee] = useState(false);
  const [activeWorkModule, setActiveWorkModule] = useState(null);
  const [showWorkDossiers, setShowWorkDossiers] = useState(false);
  const [showSportCoach, setShowSportCoach] = useState(false);
  const [showVoiceProfile, setShowVoiceProfile] = useState(false);
  const [themisSource, setThemisSource] = useState(null);
  const [haccpSource, setHaccpSource] = useState(null);
  const [showCalliope, setShowCalliope] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [showConnections, setShowConnections] = useState(false);
  const [showMessaging, setShowMessaging] = useState(false);
  const [showFaceId, setShowFaceId] = useState(false);
  const [showReveil, setShowReveil] = useState(false);
  const [showSpotifyWin, setShowSpotifyWin] = useState(false);
  const [showMediaHud, setShowMediaHud] = useState(false);
  const [mediaIntent, setMediaIntent] = useState(null);
  const [showProductivity, setShowProductivity] = useState(false);
  const [productivityIntent, setProductivityIntent] = useState(null);
  const [showPythagore, setShowPythagore] = useState(false);
  const [showNews, setShowNews] = useState(false);
  const [showModulesMenu, setShowModulesMenu] = useState(false);
  const [showInfoWheel, setShowInfoWheel] = useState(false);
  const [showMediaModules, setShowMediaModules] = useState(false);
  const [showGettingStarted, setShowGettingStarted] = useState(false);
  const [workspaceSearch, setWorkspaceSearch] = useState(null);
  const [showKeysStatus, setShowKeysStatus] = useState(false);
  const [showKeraunos, setShowKeraunos] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showEspace, setShowEspace] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showEnterprise, setShowEnterprise] = useState(false);
  const [showNummarius, setShowNummarius] = useState(false);
  const auth = useAuth() || {};
  const authUser = auth.user;
  const portraitOwner = !isAndroidNative && authUser?.role !== "demo" ? authUser?.user_id || authUser?.id : null;
  const [portraitShareUser, setPortraitShareUser] = useState("");
  const sharePortrait = Boolean(portraitOwner && portraitShareUser === portraitOwner);
  const avatarPhase = portraitPhase(voicePhase);
  const portraitBroadcast = usePortraitBroadcast(sharePortrait ? avatarPhase : "off", portraitOwner);
  useEffect(() => {
    setPortraitShareUser("");
  }, [portraitOwner]);
  const haccpPrinterRelay = useHaccpPrinterRelay(authUser?.user_id || authUser?.id || authUser?.email);
  const haccpRelevePrintRelay = useHaccpRelevePrintRelay(authUser?.user_id || authUser?.id || authUser?.email);
  const [showNativeAutomation, setShowNativeAutomation] = useState(false);
  useEffect(() => {
    updateWorkConversationContext(null);
  }, [authUser?.user_id, authUser?.id, authUser?.email, updateWorkConversationContext]);
  const voiceProfileUserRef = useRef(authUser);
  voiceProfileUserRef.current = authUser;
  useEffect(() => {
    const syncKeys = () => setKeys(loadApiKeys());
    window.addEventListener(KEY_STORAGE_EVENT, syncKeys);
    return () => window.removeEventListener(KEY_STORAGE_EVENT, syncKeys);
  }, []);
  const mailCache = useMailCache(authUser);
  // Plein écran global du HUD : fenêtre Electron si disponible, sinon API Fullscreen du navigateur
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [appCloseError, setAppCloseError] = useState("");
  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    const desktop = window.siriusDesktop;
    let stopResizeSync = null;
    if (desktop?.isFullscreen) {
      // Échap / F11 côté Windows modifient l'état sans passer par le bouton.
      const sync = () => desktop.isFullscreen().then((r) => setIsFullscreen(!!r?.fullscreen)).catch(() => {});
      sync();
      window.addEventListener("resize", sync);
      stopResizeSync = () => window.removeEventListener("resize", sync);
    }
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      stopResizeSync?.();
    };
  }, []);
  const toggleFullscreen = useCallback(async () => {
    const desktop = window.siriusDesktop;
    if (desktop?.toggleFullscreen) {
      try {
        const r = await desktop.toggleFullscreen();
        setIsFullscreen(!!r?.fullscreen);
        return;
      } catch { /* repli navigateur */ }
    }
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch (e) {
      console.warn("Plein écran indisponible.", e);
    }
  }, []);
  // Portrait agrandi : passe la fenêtre en plein écran si besoin et la restaure à la réduction.
  const avatarFullscreenRef = useRef(false);
  const isFullscreenRef = useRef(isFullscreen);
  isFullscreenRef.current = isFullscreen;
  const toggleAvatarExpanded = useCallback(() => {
    if (!avatarExpanded && !isFullscreenRef.current) {
      avatarFullscreenRef.current = "pending";
      toggleFullscreen();
    }
    setAvatarExpanded(!avatarExpanded);
  }, [avatarExpanded, toggleFullscreen]);
  useEffect(() => {
    if (!avatarFullscreenRef.current) return;
    if (isFullscreen) avatarFullscreenRef.current = "on";
    else if (avatarFullscreenRef.current === "on") {
      avatarFullscreenRef.current = false;
      setAvatarExpanded(false);
    }
  }, [isFullscreen]);
  useEffect(() => {
    if (avatarExpanded || !avatarFullscreenRef.current) return;
    avatarFullscreenRef.current = false;
    if (isFullscreenRef.current) toggleFullscreen();
  }, [avatarExpanded, toggleFullscreen]);
  const closeDesktopApp = useCallback(async () => {
    if (!window.siriusDesktop?.closeApp) return;
    setAppCloseError("");
    try {
      const result = await window.siriusDesktop.closeApp();
      if (!result?.closed) throw new Error("La fenêtre principale n’a pas confirmé sa fermeture.");
    } catch (error) {
      console.error("Impossible de fermer ΣIRIUS.", error);
      setAppCloseError("Impossible de fermer ΣIRIUS. Réessayez ou utilisez le bouton de fermeture Windows.");
    }
  }, []);
  // Application Windows : Échap quitte le plein écran (comme un navigateur) et F11 le bascule.
  useEffect(() => {
    const desktop = window.siriusDesktop;
    if (!desktop?.toggleFullscreen) return undefined;
    const onKey = (e) => {
      if (e.key === "F11") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "Escape" && isFullscreen) {
        toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen, toggleFullscreen]);
  const [showCmdPalette, setShowCmdPalette] = useState(false);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCmdPalette((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const cmdTimesRef = useRef([]);

  // Modes système : secours / frugal (JSON strict côté serveur)
  const setSystemMode = useCallback(async (mode, trigger = "manual", cause = "") => {
    const requestId = ++modeRequestRef.current;
    setSysMode(mode);
    setSysCause(mode === "normal" ? "" : cause);
    setModeConnection("local");
    if (mode === "normal") setFrugalManual(null);
    if (mode === "frugal" && trigger === "manual") setFrugalManual(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const r = await fetch(`${API}/system/mode`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, trigger, cause }),
        signal: controller.signal,
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const result = await r.json();
      if (result.mode !== mode || !result.responseText) throw new Error("Réponse invalide");
      if (modeRequestRef.current === requestId) setModeConnection("confirmed");
      return result;
    } catch (error) {
      const responseText = `Mode ${mode} appliqué dans l'interface, mais confirmation du serveur indisponible : ${error.message}.`;
      if (modeRequestRef.current === requestId) {
        setModeConnection("unavailable");
        setText(responseText);
      }
      return { error: true, responseText };
    } finally {
      clearTimeout(timeout);
    }
  }, []);

  const getSystemDiagnostic = useCallback(async () => {
    try {
      const response = await fetch(`${API}/system/diagnostic`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data.responseText) throw new Error("Réponse invalide");
      return data.responseText;
    } catch (error) {
      return `Diagnostic indisponible : ${error.message}. Réessaie plus tard.`;
    }
  }, []);

  // ARGUS : réparations déléguées au HUD (severe/critical côté client)
  const handleArgusClientAction = useCallback((fixId) => {
    if (fixId === "restart_hud") { window.location.reload(); return; }
    if (fixId === "restart_vocal") {
      try { window.speechSynthesis.cancel(); } catch (e) {}
      setMicOn(false);
      setTimeout(() => setMicOn(true), 900);
      return;
    }
    if (fixId === "reload_profile") { setProfile(loadProfile()); return; }
    if (fixId === "reload_modules" || fixId === "relance_module") {
      setShowPrime(false); setShowOracle(false); setShowMemoryMgr(false);
      setShowPantheon(false); setShowDev(false); setHaccp(null);
      return;
    }
    if (fixId === "reconnect_groq") { setShowSetup(true); }
  }, []);

  const getArgusAlertKey = useCallback((alert) => {
    if (!alert) return "";
    return [
      alert.errorType || "system",
      alert.severity || "unknown",
      String(alert.message || "").slice(0, 180),
    ].join("|");
  }, []);

  const dismissArgusAlert = useCallback((alert = argusAlert) => {
    const key = getArgusAlertKey(alert);
    if (key) dismissedArgusAlertsRef.current.set(key, Date.now());
    activeArgusAlertKeyRef.current = "";
    setArgusAlert(null);
  }, [argusAlert, getArgusAlertKey]);

  const handleArgusCriticalAlert = useCallback((e) => {
    if (!e || (e.severity !== "critical" && e.severity !== "severe")) return;
    const key = getArgusAlertKey(e);
    const dismissedAt = dismissedArgusAlertsRef.current.get(key);
    if (dismissedAt && Date.now() - dismissedAt < ARGUS_ALERT_DISMISS_MS) return;
    dismissedArgusAlertsRef.current.delete(key);
    if (activeArgusAlertKeyRef.current === key) return;

    activeArgusAlertKeyRef.current = key;
    setArgusAlert(e);
    const MODS = { ia: "le module IA", vocal: "le module vocal", hud: "l'interface HUD", backend: "le noyau backend", reseau: "la liaison réseau", outlook: "le module Outlook", haccp: "le module HACCP", oracle: "l'Oracle Divin", pantheon: "le Panthéon", permissions: "les permissions" };
    if (e.severity === "critical") {
      speakRef.current(`Anomalie critique détectée sur ${MODS[e.errorType] || "un module système"}. ${e.proposedFix ? "Réparation proposée : " + e.proposedFix + "." : ""} Ouvre ARGUS pour intervenir.`);
      if (sysMode === "normal") {
        setSysMode("safe");
        setSysCause(e.message || "erreur critique détectée");
      }
    } else {
      speakRef.current(`Anomalie détectée sur ${MODS[e.errorType] || "un module"}. Rien de critique, mais une intervention est recommandée.`);
    }
  }, [getArgusAlertKey, sysMode]);

  // Assistant d'installation : lancé automatiquement au premier démarrage (profil créé, jamais installé)
  useEffect(() => {
    if (NATIVE_APP || window.innerWidth <= 1023) return undefined;
    if (profile && (profile.name || profile.prenom) && !localStorage.getItem("sirius_installed")) {
      const t = setTimeout(() => setShowInstall(true), 12000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [profile]);

// Vérification automatique des clés API au démarrage : annonce vocale des clés invalides
  const keysCheckedRef = useRef(false);
  useEffect(() => {
    if (!profile || !(profile.name || profile.prenom) || keysCheckedRef.current) return;
    
    keysCheckedRef.current = true;
    
    const t = setTimeout(async () => {
      try {
        const k = loadApiKeys();
        const r = await fetch(`${API}/keys/check`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keys: k }),
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.invalid && d.invalid.length) {
          if (speakRef.current) speakRef.current(d.speech);
          if (addPopup) {
            addPopup({
              kind: "info",
              titre: "VÉRIFICATION DES CLÉS API",
              contenu: (d.checks || []).filter((c) => c.status !== "absente").map((c) => `${c.label} : ${c.status.toUpperCase()}`).join("\n"),
            });
          }
        }
      } catch (_) {}
    }, 15000);

    return () => clearTimeout(t);
  }, [profile, addPopup]); // Exécute quand profile ou addPopup changent (évite les warnings ESLint)

  const [showPantheon, setShowPantheon] = useState(false);
  const [showNexus, setShowNexus] = useState(false);
  const [haccp, setHaccp] = useState(null); // { sujet, auto } quand ouvert
  const pulseRef = useRef(0.5);

  // Pouls synchronisé avec le réacteur 2D (même formule que ReactorCore)
  const statusPulseRef = useRef({ status: "idle", volume: 0.15 });
  useEffect(() => {
    let timer = null;
    const t0 = performance.now();
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      const s = statusPulseRef.current;
      pulseRef.current = s.status === "speaking"
        ? Math.min(1, s.volume)
        : 0.18 + 0.12 * Math.sin(t * 1.6) + (s.status === "thinking" ? 0.2 : 0);
      timer = setTimeout(tick, 33);
    };
    const onVisibility = () => {
      if (document.hidden) {
        clearTimeout(timer);
        timer = null;
      } else if (timer === null) {
        tick();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();
    return () => { document.removeEventListener("visibilitychange", onVisibility); clearTimeout(timer); };
  }, []);

  const now = undefined; // horloge rendue par <LiveClock/> / <LiveDate/>

  // HÉPHAÏSTOS : diagnostic automatique au démarrage (1×/session), alerte vocale si module FAIL
  useEffect(() => {
    if (booting || showSetup) return;
    if (sessionStorage.getItem("sirius_autodiag")) return;
    sessionStorage.setItem("sirius_autodiag", "1");
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`${API}/hephaistos/diagnostic?source=auto`);
        const d = await r.json();
        if (!r.ok || !d.summary) return;
        if (d.summary.failed > 0) {
          const msg = `Alerte Héphaïstos : diagnostic automatique à ${d.summary.rate} pour cent. Modules en échec : ${d.summary.failed_modules.slice(0, 4).join(", ")}.`;
          setStatus("speaking"); setText(msg); speakRef.current(msg);
        }
      } catch {}
    }, 12000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booting, showSetup]);
  const conf = STATES[status] || STATES.idle;

  // Carte holographique centrale (auto-masquée après 9s)
  const showCard = useCallback((card) => {
    setActiveCard(card);
    clearTimeout(cardTimer.current);
    cardTimer.current = setTimeout(() => setActiveCard(null), 9000);
  }, []);

  // Météo réelle (géoloc navigateur + Open-Meteo, sans clé API)
  useEffect(() => {
    let cancelled = false;
    let retries = 0;
    let retryTimer;
    const fetchWeather = async (lat, lon, city) => {
      try {
        const r = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,weather_code`
        );
        const d = await r.json();
        if (cancelled) return;
        const c = d.current || {};
        if (!Number.isFinite(c.temperature_2m)) throw new Error("météo invalide");
        setWeather({
          temp: Math.round(c.temperature_2m),
          wind: Math.round(c.wind_speed_10m || 0),
          code: c.weather_code,
          city: city || "Ma position",
        });
      } catch (e) {
        // Raté passager de l'API → on garde le placeholder (jamais NaN) et on retente 2 fois
        if (!cancelled && retries < 2) {
          retries += 1;
          retryTimer = setTimeout(() => fetchWeather(lat, lon, city), 20000);
        }
      }
    };
    // Si une ville est définie dans le profil → on l'utilise en priorité (géocodage Open-Meteo)
    const city = (profile?.city || "").trim();
    if (city) {
      (async () => {
        try {
          const g = await fetch(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr`
          );
          const gd = await g.json();
          const loc = gd.results && gd.results[0];
          if (loc) {
            fetchWeather(loc.latitude, loc.longitude, loc.name);
            return;
          }
        } catch (e) {}
        fetchWeather(48.8566, 2.3522, city);
      })();
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => fetchWeather(pos.coords.latitude, pos.coords.longitude, null),
        () => fetchWeather(48.8566, 2.3522, "Paris"),
        { timeout: 5000 }
      );
    } else {
      fetchWeather(48.8566, 2.3522, "Paris");
    }
    return () => { cancelled = true; clearTimeout(retryTimer); };
  }, [profile?.city]);

  // Couleur défilante pendant la réflexion
  const [thinkColor, setThinkColor] = useState(STATES.thinking.color);
  useEffect(() => {
    if (status !== "thinking") return;
    const palette = ["#d8b875", "#fb7185", "#f472b6", "#a78bfa", "#818cf8", "#38bdf8", "#91e6f2"];
    let i = 0;
    setThinkColor(palette[0]);
    const id = setInterval(() => {
      i = (i + 1) % palette.length;
      setThinkColor(palette[i]);
    }, 320);
    return () => clearInterval(id);
  }, [status]);

  const isThinking = status === "thinking";
  const accentColor = isThinking ? thinkColor : status === "idle" ? visualTheme.cyan : conf.color;
  const glowColor = isThinking ? thinkColor : status === "idle"
    ? getHUDStyleVariables(visualTheme)["--sirius-cyan-glow"] : conf.glow;
  const hudTheme = renderHUD({
    coreActive: status !== "idle",
    guardianActive: true,
    infoPanels: true,
  }, visualTheme);

  // Volume animé en mode parole — écrit dans la ref du pouls, sans re-render
  useEffect(() => {
    if (status !== "speaking" || connected) return;
    const id = setInterval(() => {
      statusPulseRef.current.volume = 0.4 + 0.35 * Math.abs(Math.sin(Date.now() / 120)) + Math.random() * 0.15;
    }, 60);
    return () => clearInterval(id);
  }, [status, connected]);

  // Connexion WebSocket au backend Sirius (localhost) — stabilisée :
  // reconnexion automatique (backoff exponentiel 1s → 15s max) + keepalive 25s.
  // En preview cloud → échoue proprement → mode démo, et réessaie en arrière-plan.
  useEffect(() => {
    let ws = null;
    let stopped = false;
    let retryTimer = null;
    let pingTimer = null;
    let attempt = 0;
    if (!WS_URL) { setConnected(false); return undefined; }

    const cleanupSocket = () => {
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      if (ws) {
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
        try { ws.close(); } catch (e) {}
        ws = null;
      }
      wsRef.current = null;
    };

    const scheduleReconnect = () => {
      if (stopped || retryTimer) return;
      // Preview web : max 4 tentatives pour ne pas spammer la console. L'appli Electron
      // (127.0.0.1) et l'appli mobile (localhost) réessaient sans fin : le moteur local d'un PC
      // peut mettre plusieurs dizaines de secondes à démarrer.
      if (attempt >= 4 && !["localhost", "127.0.0.1"].includes(window.location.hostname)) return;
      const delay = Math.min(15000, 1000 * 2 ** Math.min(attempt, 4));
      attempt += 1;
      retryTimer = setTimeout(() => { retryTimer = null; connect(); }, delay);
    };

    const connect = () => {
      if (stopped) return;
      cleanupSocket();
      try {
        ws = new WebSocket(WS_URL, websocketProtocols());
      } catch (e) {
        scheduleReconnect();
        return;
      }
      wsRef.current = ws;
      ws.onopen = () => {
        attempt = 0;
        wsRefreshedRef.current = false;
        backendStatsActiveRef.current = true;
        setConnected(true);
        // Keepalive : évite les fermetures silencieuses pour inactivité
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === 1) {
            try { ws.send(JSON.stringify({ type: "ping" })); } catch (e) {}
          }
        }, 25000);
      };
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          const a = data.action;
          // Protocole exact du backend Sirius/Jarvis
          if (a === "set_state") {
            const st = data.state === "active" ? "listening" : data.state;
            if (STATES[st]) setStatus(st);
          } else if (a === "jarvis_text") {
            setText(data.text || "");
          } else if (a === "set_volume") {
            statusPulseRef.current.volume = Math.max(0.05, Math.min(1, data.volume ?? 0.2));
          } else if (a === "system_stats") {
            if (data.cpu != null) pushStats({ cpu: data.cpu });
            if (data.ram != null) pushStats({ ram: data.ram });
          }
        } catch (e) {}
      };
      ws.onclose = (event) => {
        backendStatsActiveRef.current = false;
        setStatsOffline();
        setConnected(false);
        if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
        wsRef.current = null;
        // 1008 = authentification refusée. Le jeton d'accès dure 12 h alors qu'il n'était
        // renouvelé qu'au démarrage : sans ce rafraîchissement, la liaison ne revenait jamais.
        if (event && event.code === 1008 && !wsRefreshedRef.current) {
          wsRefreshedRef.current = true;
          fetch(`${API}/auth/refresh`, { method: "POST", credentials: "include" })
            .catch(() => {})
            .finally(() => { attempt = 0; scheduleReconnect(); });
          return;
        }
        scheduleReconnect();
      };
      ws.onerror = () => {
        // onclose suit toujours onerror → la reconnexion y est gérée
        try { ws && ws.close(); } catch (e) {}
      };
    };

    connect();
    return () => {
      stopped = true;
      backendStatsActiveRef.current = false;
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      cleanupSocket();
    };
  }, []);

  const triggerState = useCallback((s) => {
    setStatus(s);
    const msgs = {
      idle: "En veille. Dis « ΣIRIUS » pour m'activer.",
      listening: userName ? `Je t'écoute, ${userName}...` : "Je t'écoute...",
      thinking: "Réflexion en cours...",
      speaking: userName ? `Bien sûr ${userName}, voici ma réponse.` : "Bien sûr, voici ma réponse.",
    };
    setText(msgs[s]);
  }, [userName]);

  // Veille intelligente : la moindre interaction (voix, texte, clic) réveille Sirius (→ Écoute),
  // puis la Veille se réactive automatiquement après 25 s d'inactivité.
  const wakeStatusRef = useRef(status);
  wakeStatusRef.current = status;
  const idleBackTimerRef = useRef(null);
  useEffect(() => {
    const wake = () => {
      if (wakeStatusRef.current === "idle") setStatus("listening");
      clearTimeout(idleBackTimerRef.current);
      idleBackTimerRef.current = setTimeout(() => {
        if (wakeStatusRef.current === "listening" && !micOnRef.current) setStatus("idle");
      }, 25000);
    };
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      clearTimeout(idleBackTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

 // Préchargement des voix de synthèse du navigateur (asynchrone)
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (synth) synth.getVoices();
  }, []);

  const onSpeechStart = useCallback(() => {
    void handsFreeRef.current?.setBlocked(true);
    speakingRef.current = true;
    setStatus("speaking");
  }, []);

  useEffect(() => {
    const reportVoiceError = (event) => {
      if (voiceSessionRef.current.stopped) return;
      setText(event.detail);
      setVoiceMessage(event.detail);
      if (event.type === "sirius-voice-error") setVoicePhase("idle");
    };
    window.addEventListener("sirius-voice-error", reportVoiceError);
    window.addEventListener("sirius-voice-degraded", reportVoiceError);
    return () => {
      window.removeEventListener("sirius-voice-error", reportVoiceError);
      window.removeEventListener("sirius-voice-degraded", reportVoiceError);
    };
  }, []);

  const onSpeechEnd = useCallback(() => {
    speakingRef.current = false;
    setStatus("idle");
    if (!voiceSeriesPendingRef.current) setVoicePhase("idle");
    // Mode conversation : on rouvre le micro automatiquement après que Sirius a parlé
    if (autoMicRef.current && !micOnRef.current && !handsFreeRef.current?.active) {
      if (autoListenTimerRef.current) clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = setTimeout(() => {
        if (autoMicRef.current && !speakingRef.current && !micOnRef.current && startListenRef.current) {
          startListenRef.current();
        }
      }, Capacitor.getPlatform() === "android" ? 250 : 600);
    }
  }, []);
  onSpeechStartRef.current = onSpeechStart;
  onSpeechEndRef.current = onSpeechEnd;

  // Réponse intelligente via le cerveau cloud, en flux avec fallbacks
  // externalSignal : permet à resolveIntent d'annuler proprement ce flux si une action UI est
  // détectée entre-temps (les deux partent en parallèle pour ne pas s'additionner en latence).
  const cloudAnswer = useCallback(async (command, { signal: externalSignal, mode: requestedMode, route = null, commandId = null } = {}) => {
    externalSignal = externalSignal || renderVoiceSignal;
    if (externalSignal.aborted) return;
    // Avec une route HERMES, le serveur reçoit l'intention typée : aucune relecture locale du texte.
    if (!route) command = haccpActivityFollowup(command, haccpActivityPendingRef.current) || command;
    setVoicePhase("thinking");
    setStatus("thinking");

    if (!route && isLocalTimeQuestion(command)) {
      const answer = localAnswer(command);
      setText(answer);
      speakOut(answer);
      showOnDisplay({ type: "message", titre: "ΣIRIUS — HEURE LOCALE", contenu: answer });
      return;
    }

    beginDisplayResponse(command);
    let pid = null;
    if (typeof progress !== "undefined" && progress?.start) {
      pid = progress.start("Réponse de ΣIRIUS", { silent: true });
    }

    const workContext = workConversationContextRef.current;
    if (workContext.expires_at && Date.parse(workContext.expires_at) <= Date.now()) {
      updateWorkConversationContext(null);
    }
    const contextAtRequest = workConversationContextRef.current;
    const acceptWorkContext = (data) => {
      if (workConversationContextRef.current !== contextAtRequest) return;
      if (data.work_context) updateWorkConversationContext(data.work_context.dossier_id, data.work_context.expires_at);
      if (data.work_context_cleared) updateWorkConversationContext(null);
      if (data.work_batch || data.work_recording) {
        workConversationContextRef.current = {
          origin: "conversation", work_session_context: true,
          expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        };
      }
      workPreviewPendingRef.current = !!(data.work_preview || data.work_batch || data.work_recording || data.work_recording_pending);
      haccpActivityPendingRef.current = data.haccp_activity_pending || null;
    };
    const payload = JSON.stringify({
      text: command,
      ...(route ? { route } : {}),
      ...(commandId ? { command_id: commandId } : {}),
      session_id: sessionId.current,
      keys,
      profile: profile || {},
      memory: memoryRef.current,
      mode: requestedMode || modeRef.current,
      ia_mode: localStorage.getItem("sirius_ia_mode") || "jarvis",
      mood: computeMood(),
      frugal: sysMode === "frugal",
      activity: cmdTimesRef.current?.length >= 3 ? "intense" : "exploration",
      environment: {
        active_tasks: tasks.filter((task) => task.status === "running").map((task) => task.titre),
        display_open: displayOpen,
        proactive_message: display?.suggestion ? display.contenu : "",
        activity: cmdTimesRef.current?.length >= 3 ? "intense" : "exploration",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris",
        screen: activeScreenContext(),
        ...(contextAtRequest.work_dossier_id
          ? { work_dossier_id: contextAtRequest.work_dossier_id }
          : contextAtRequest.work_session_context ? {} : { work_context_clear: true }),
      },
    });
    const showServiceDenial = (status, data) => {
      const workDetail = isWorkConversationCommand(command) && typeof data?.detail?.message === "string"
        ? [data.detail.message, ...(Array.isArray(data.detail.blocked) ? data.detail.blocked
          .filter((item) => typeof item?.reason === "string").map((item) => item.reason) : [])].join("\n")
        : "";
      const message = typeof data?.detail === "string" ? data.detail : workDetail || (status >= 500
        ? "Service indisponible. Aucun résultat ne peut être vérifié ; aucune action n'est annoncée comme effectuée."
        : status === 401
        ? "Connectez-vous à votre compte ΣIRIUS."
        : status === 429 ? "La limite d'utilisation est atteinte. Réessayez après sa remise à zéro."
          : "Accès au service refusé. Vérifiez votre essai et vos clés dans Réglages → Services et clés.");
      setText(message);
      setVoiceMessage(message);
      showOnDisplay({ type: "message", titre: "ΣIRIUS — ACCÈS AU SERVICE", contenu: message });
      if (isWorkConversationCommand(command) || isHaccpActivityCommand(command) || isHaccpClosingCommand(command)) speakOut(message);
      if (pid && progress?.error) progress.error(pid, message);
      return true;
    };
    // Bruit de fond (télé, autre personne) jugé non adressé à Sirius : aucune réponse,
    // ni à l'écran ni à voix haute, et le micro reprend l'écoute s'il était en conversation.
    const stayQuiet = () => {
      voiceSeriesPendingRef.current = false;
      speakingRef.current = false;
      streamDisplayIdRef.current = null;
      setVoicePhase("idle");
      if (pid && progress?.done) progress.done(pid, "Bruit de fond ignoré");
      onSpeechEndRef.current();
      return true;
    };

    // -------------------------------------------------------------
    // NIVEAU 1 : VOIE FLUX STREAM (SSE) avec timeout global de 90 s
    // -------------------------------------------------------------
    let streamProducedOutput = false;
    let streamTimedOut = false;
    let streamOutputLimited = false;
    try {
      if (pid && progress?.log) progress.log(pid, "Interrogation du cerveau (voie stream)...", 30);

      const handled = await streamConversation(payload, { signal: externalSignal }, async (resp) => {
        if (externalSignal.aborted) return true;
        if (isOperationalCommand(command) && !resp.ok) {
          return showServiceDenial(resp.status, await resp.json());
        }
        if ([401, 403, 429].includes(resp.status)) {
          return showServiceDenial(resp.status, await resp.json());
        }

        if (resp.ok && resp.body && (resp.headers.get("content-type") || "").includes("text/event-stream")) {
          const reader = resp.body.getReader();
          const dec = new TextDecoder();
          let buf = "", full = "", pending = "", data = null, spoken = false;
          let speechFinished = Promise.resolve();

          const speakChunk = (phrase) => {
            if (externalSignal.aborted) return;
            const ph = (phrase || "").trim();
            if (!ph) return;
            if (!spoken) { spoken = true; setVoicePhase("preparing"); }
            stopNativeCaptureRef.current();
            voiceSeriesPendingRef.current = true;
            currentSpokenRef.current = ((currentSpokenRef.current || "") + " " + ph).slice(-400);
            speakingRef.current = true;
            speechFinished = speakSeries(ph, {
              onstart: () => {
                if (externalSignal.aborted) return;
                setVoicePhase("speaking");
                onSpeechStartRef.current();
              },
            });
          };

          const handleSseFrame = (frame) => {
            const eventData = frame.split(/\r?\n/)
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).replace(/^ /, ""))
              .join("\n");
            if (!eventData) return;
            let ev;
            try { ev = JSON.parse(eventData); } catch (e) { return; }
            if (ev.type === "delta") {
              streamProducedOutput = true;
              full += ev.text;
              pending += ev.text;
              streamOnDisplay(full);
              let m;
              while ((m = /^([\s\S]*?[.!?…])(?:\s+|$)/.exec(pending)) && m[1].trim().length > 1) {
                speakChunk(m[1]);
                pending = pending.slice(m[0].length);
              }
            } else if (ev.type === "status" && ev.phase === "reflexion") {
              setText("ΣIRIUS réfléchit en profondeur…");
              if (pid && progress?.log) progress.log(pid, "Réflexion approfondie et vérification...", 40);
            } else if (ev.type === "done") {
              data = ev;
            } else if (ev.type === "error") {
              streamOutputLimited = ev.code === "model_output_limit";
              throw new Error(ev.message || "Le serveur a interrompu la réponse.");
            }
          };
          const consumeSseBuffer = (flush = false) => {
            let separator;
            while ((separator = /\r?\n\r?\n/.exec(buf))) {
              handleSseFrame(buf.slice(0, separator.index));
              buf = buf.slice(separator.index + separator[0].length);
            }
            if (flush && buf.trim()) {
              handleSseFrame(buf);
              buf = "";
            }
          };

          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (externalSignal.aborted) return true;
              if (done) {
                buf += dec.decode();
                consumeSseBuffer(true);
                break;
              }
              buf += dec.decode(value, { stream: true });
              consumeSseBuffer();
            }
          } finally {
            await reader.cancel().catch(() => {});
          }

          if (data) {
            if (externalSignal.aborted) return true;
            chronosConfirmationRef.current = data.chronos_pending || null;
            acceptWorkContext(data);
            if (data.chronos_changed) window.dispatchEvent(new Event("sirius:chronos-changed"));
            if (data.ignored && !full.trim()) return stayQuiet();
            if (dispatchAutonomousVideoAction(data.action)) {
              cancelSpeech();
              voiceSeriesPendingRef.current = false;
              speakingRef.current = false;
              setVoicePhase("idle");
              streamDisplayIdRef.current = null;
              if (pid && progress?.done) progress.done(pid, "Action vidéo transmise");
              return true;
            }
            if (pending.trim()) speakChunk(pending);
            const answer = (data.answer || full || "").trim();
            if (!spoken) { setText(answer); speakOut(answer); } else { setText(answer); }
            streamOnDisplay(answer, true);
            if (pid && progress?.done) progress.done(pid, "Réponse délivrée en direct");
            if (spoken) {
              void speechFinished.then(() => {
                if (externalSignal.aborted) return;
                voiceSeriesPendingRef.current = false;
                setVoicePhase("idle");
                onSpeechEndRef.current();
              });
            }
            return true;
          }
          if (streamProducedOutput) throw new Error("Flux terminé sans confirmation de fin.");
        }
        return false;
      });
      if (handled) return;
    } catch (e) {
      streamTimedOut = isAbortError(e) && !externalSignal.aborted;
      if (streamTimedOut || !isAbortError(e)) {
        console.warn("⚠️ Stream interrompu ou timeout (90s) -> Passage en voie classique...", e);
      }
      if (externalSignal?.aborted) {
        streamDisplayIdRef.current = null; // prochaine réponse : nouvelle fenêtre propre
        return;
      }
      if (streamProducedOutput) {
        cancelSpeech();
        voiceSeriesPendingRef.current = false;
        speakingRef.current = false;
        setVoicePhase("thinking");
        if (pid && progress?.log) progress.log(pid, "Récupération de la réponse complète...", 60);
      }
    }

    // Une action UI a été détectée entre-temps par resolveIntent (annulation externe) : on ne
    // bascule surtout pas sur les voies de repli, qui parleraient/afficheraient une réponse en
    // plus de l'action déjà exécutée.
    if (externalSignal?.aborted) return;

    // -------------------------------------------------------------
    // NIVEAU 2 : VOIE CLASSIQUE HTTP (Repli si le Stream échoue/expire)
    // -------------------------------------------------------------
    try {
      if (pid && progress?.log) progress.log(pid, "Passage en voie classique de secours...", 60);

      const fallbackRequest = JSON.parse(payload);
      if ((streamTimedOut || streamOutputLimited) && (fallbackRequest.mode === "profond" || fallbackRequest.ia_mode === "profond")) {
        fallbackRequest.mode = "normal";
        fallbackRequest.ia_mode = "jarvis";
        setVoiceMessage("Le mode profond n'a pas fourni de réponse complète — essai du service rapide.");
      }
      const resp = await requestConversation(JSON.stringify(fallbackRequest), { signal: externalSignal });
      if (isOperationalCommand(command) && !resp.ok) {
        showServiceDenial(resp.status, resp.data);
        return;
      }
      if ([401, 403, 429].includes(resp.status)) {
        showServiceDenial(resp.status, resp.data);
        return;
      }

      if (resp.ok) {
        const data = resp.data;
        if (externalSignal.aborted) return;
        chronosConfirmationRef.current = data.chronos_pending || null;
        acceptWorkContext(data);
        if (data.chronos_changed) window.dispatchEvent(new Event("sirius:chronos-changed"));
        if (data?.ignored) {
          stayQuiet();
          return;
        }
        if (dispatchAutonomousVideoAction(data.action)) {
          if (pid && progress?.done) progress.done(pid, "Action vidéo transmise");
          return;
        }
        const answer = data.answer || "Réponse reçue du serveur.";
        setText(answer);
        speakOut(answer);
        streamOnDisplay(answer, true);
        if (pid && progress?.done) progress.done(pid, "Réponse délivrée (voie classique)");
        return; // ✅ SUCCÈS CLASSIQUE : On sort ici
      }
    } catch (e) {
      if (!externalSignal.aborted) console.warn("⚠️ Échec voie classique -> Passage en réponse locale...", e);
    }

    // Idem : si l'annulation externe a eu lieu pendant NIVEAU 2, pas de repli local non plus.
    if (externalSignal?.aborted) return;

    if (isOperationalCommand(command)) {
      const message = isHaccpClosingCommand(command)
        ? "Bilan de clôture HACCP indisponible : le backend ne répond pas. Aucun résultat de service ne peut être confirmé."
        : isHaccpActivityCommand(command)
        ? "Bilan HACCP indisponible : le backend ne répond pas. Aucun nombre d'étiquettes ou d'envois d'impression ne peut être confirmé."
        : isWorkConversationCommand(command)
        ? "Lecture métier indisponible : le backend ne répond pas. Aucun résultat à jour ne peut être vérifié ; aucune action métier n'est annoncée comme effectuée."
        : "CHRONOS — résultat non vérifiable : le backend ne répond pas. Actualisez l’agenda avant de recommencer pour vérifier si une opération a été enregistrée.";
      setText(message);
      setVoiceMessage(message);
      streamOnDisplay(message, true);
      speakOut(message);
      if (pid && progress?.error) progress.error(pid, message);
      return;
    }

    // -------------------------------------------------------------
    // NIVEAU 3 : RÉPONSE LOCALE (Mode Secours si le serveur est hors-ligne)
    // -------------------------------------------------------------
    if (pid && progress?.error) progress.error(pid, "Serveur cloud indisponible — réponse locale");
    setVoiceMessage("Réponse du service IA indisponible — réponse locale.");
    const fallback = typeof localAnswer === "function" 
      ? localAnswer(command.toLowerCase()) 
      : "Mode secours : Le serveur ΣIRIUS ne répond pas actuellement.";
      
    setText(fallback);
    speakOut(fallback);
    streamOnDisplay(fallback, true, "ΣIRIUS — RÉPONSE LOCALE");

  }, [speakOut, keys, profile, computeMood, showOnDisplay, streamOnDisplay, beginDisplayResponse, sysMode, tasks, displayOpen, display.contenu, display?.suggestion, renderVoiceSignal, updateWorkConversationContext]);

  // ---- Interruption naturelle : le micro écoute PENDANT que Sirius parle ----
  const stopInterruptListener = useCallback(() => {
    const rec = interruptRecRef.current;
    interruptRecRef.current = null;
    setInterruptMicOn(false);
    if (rec) {
      rec.onstart = null;
      rec.onend = null;
      rec.onresult = null;
      rec.onerror = null;
      try { rec.abort(); } catch (e) { console.warn("Arrêt du micro d'interruption :", e); }
    }
  }, []);
  stopInterruptListenerRef.current = stopInterruptListener;

  const startInterruptListener = useCallback(() => {
    // Text-only interruption is restricted to a deliberately held microphone.
    if (!pttRef.current) return;
    // Android Web Speech relance le dialogue système pendant la synthèse et peut
    // retranscrire la voix de Sirius comme une nouvelle commande.
    if (Capacitor.getPlatform() === "android") return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || interruptRecRef.current || voiceSessionRef.current.stopped) return;
    try {
      const rec = new SR();
      const signal = voiceSessionRef.current.signal;
      rec.onstart = () => {
        if (!signal.aborted && interruptRecRef.current === rec) setInterruptMicOn(true);
      };
      rec.lang = "fr-FR";
      rec.interimResults = true;
      rec.continuous = true;
      const STOPWORDS = /(^|\s)(stop|arr[êe]te|attends|attend|tais[- ]toi|chut|silence|pause|sirius)(\s|$)/i;
      rec.onresult = (e) => {
        if (signal.aborted || interruptRecRef.current !== rec || !pttRef.current) return;
        if (!speakingRef.current) return;
        let final = "";
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) final += t;
          else interim += t;
        }
        const heard = (final || interim).toLowerCase().trim();
        if (!heard) return;
        // Filtre anti-écho : Sirius s'entend parler → on ignore ses propres mots
        const spoken = (currentSpokenRef.current || "").toLowerCase();
        const words = heard.split(/\s+/).filter((w) => w.length > 2);
        if (!words.length) return;
        const overlap = words.filter((w) => spoken.includes(w)).length / words.length;
        if (overlap > 0.5) return;
        const isStop = STOPWORDS.test(heard);
        // On coupe si : mot d'arrêt / « Sirius » (immédiat), ou vraie phrase de 3 mots et +
        if (!isStop && !(final && words.length >= 3)) return;
        if (typeof cancelSpeech === "function") cancelSpeech();
        speakingRef.current = false;
        stopInterruptListener();
        const cmd = final.trim().replace(/\b(sirius|syrius|cirius|sirus)\b/gi, " ").replace(/\s+/g, " ").trim();
        const isJustStop = isStop && words.length <= 2;
        if (isJustStop) {
          stopVoiceRef.current();
          return;
        }
        if (!isJustStop && cmd && cmd.split(/\s+/).length >= 2) {
          setText("Toi : « " + cmd + " »");
          setTimeout(async () => {
            if (signal.aborted) return;
            try {
              if (processCommandRef.current) {
                await processCommandRef.current(cmd);
              } else if (typeof cloudAnswer === "function") {
                await cloudAnswer(cmd);
              }
            } catch (err) {
              console.error("Erreur commande vocale :", err);
              setStatus("idle");
            }
          }, 50);
        } else {
          setStatus("listening");
          setText("Oui ? Je t'écoute...");
          setTimeout(() => { if (!signal.aborted && !micOnRef.current && !speakingRef.current && startListenRef.current) startListenRef.current(); }, 250);
        }
      };
      rec.onerror = () => { stopInterruptListener(); };
      rec.onend = () => {
        if (interruptRecRef.current !== rec) return;
        setInterruptMicOn(false);
        // Relance tant que Sirius parle encore (Chrome coupe la reco régulièrement)
        if (!signal.aborted && speakingRef.current) {
          try { rec.start(); } catch (e) {
            interruptRecRef.current = null;
            console.warn("Relance du micro d'interruption impossible :", e);
          }
        }
      };
      interruptRecRef.current = rec;
      rec.start();
    } catch (e) {
      interruptRecRef.current = null;
      setInterruptMicOn(false);
      console.warn("Micro d'interruption indisponible :", e);
    }
  }, [stopInterruptListener, cloudAnswer]);
  startInterruptListenerRef.current = startInterruptListener;

  // Progression vocale : Sirius annonce à voix haute le début et la fin de chaque tâche suivie
  const progNamesRef = useRef({});
  useEffect(() => {
    const nom = (n) => (n || "tâche en cours").replace(/—/g, ",").toLowerCase();
    const say = (m) => { setStatus("speaking"); setText(m); speakOut(m); };
    const onProg = (e) => {
      const { action, id, task, message, silent } = e.detail || {};
      if (!id) return;
      if (action === "start") {
        progNamesRef.current[id] = { task, silent };
        if (!silent) say(`Je lance la tâche : ${nom(task)}.`);
      } else if (action === "done") {
        const t = progNamesRef.current[id] || {};
        if (!t.silent) say(`Tâche terminée : ${nom(t.task)}.`);
        delete progNamesRef.current[id];
      } else if (action === "error") {
        const t = progNamesRef.current[id] || {};
        if (!t.silent) say(`Tâche interrompue : ${nom(t.task)}${message ? ` — ${message}` : ""}.`);
        delete progNamesRef.current[id];
      }
    };
    window.addEventListener("sirius-progress", onProg);
    return () => window.removeEventListener("sirius-progress", onProg);
  }, [speakOut]);

  const speakBulletin = useCallback(async (bulletin, start = 0) => {
    const signal = voiceSessionRef.current.signal;
    const run = ++bulletinRunRef.current;
    const stale = () => signal.aborted || lastBulletinRef.current !== bulletin || bulletinRunRef.current !== run;
    if (!bulletin || stale()) return;
    if (start >= bulletin.segments.length) {
      const message = "Le bulletin est terminé.";
      setText(message);
      speakOut(message);
      return;
    }
    prepareBulletinReading(bulletin, start);
    // La reprise suit le curseur de lecture, même après un saut ou le retour à un titre déjà lu.
    const items = [];
    for (let index = start; index < bulletin.segments.length; index += 1) {
      const phrases = splitDisplayReading(bulletin.segments[index].text);
      phrases.forEach((phrase, position) => items.push({ index, phrase, last: position === phrases.length - 1 }));
    }
    voiceSeriesPendingRef.current = true;
    speakingRef.current = true;
    stopCaptureRef.current();
    void handsFreeRef.current?.setBlocked(true);
    setStatus("speaking");
    setVoicePhase("preparing");
    const playback = speakSequence(items.map((item) => item.phrase), {
      onitemstart: (position) => {
        if (stale()) return;
        const { index, phrase } = items[position];
        markSegmentStarted(bulletin, index);
        currentSpokenRef.current = phrase;
        setVoicePhase("speaking");
        onSpeechStartRef.current();
        // Android garde la capture coupée pendant la synthèse (anti-écho) : startInterruptListener l'ignore.
        if (autoMicRef.current) startInterruptListenerRef.current();
      },
      onitemend: (position) => {
        if (!stale() && items[position].last) {
          markSegmentCompleted(bulletin, items[position].index);
        }
      },
    });
    const stopPlayback = () => playback.cancel();
    signal.addEventListener("abort", stopPlayback, { once: true });
    let cancelled = false;
    let replaced = false;
    try {
      await playback.done;
    } catch (error) {
      cancelled = error?.code === "cancelled";
      replaced = cancelled && error.replaced !== false;
      if (!cancelled && !stale()) {
        console.error("Lecture du bulletin :", error);
        bulletin.focused = true;
        bulletin.resumable = true;
        setVoiceMessage("Voix indisponible : la lecture du bulletin s'est arrêtée. Dites « reprends » pour continuer à la rubrique interrompue.");
      }
    } finally {
      signal.removeEventListener("abort", stopPlayback);
      if (!signal.aborted && bulletinRunRef.current === run) {
        voiceSeriesPendingRef.current = false;
        stopInterruptListenerRef.current();
        if (!cancelled || (!replaced && speakingRef.current)) {
          setVoicePhase("idle");
          onSpeechEndRef.current();
        } else if (!speakingRef.current) {
          // L'écoute d'interruption a déjà repris la main : elle gère la suite de l'échange.
          setVoicePhase("idle");
        }
        // Remplacé par une nouvelle voix : c'est elle qui pilote désormais la phase vocale.
      }
    }
  }, [speakOut]);

  const requestBulletinWeather = useCallback((signal) => {
    const city = (profile?.city || "").trim();
    if (!city) return Promise.resolve({ text: "Météo : indiquez votre ville dans le profil pour recevoir des prévisions locales." });
    const describe = (data) => ({ text: weatherBulletinText(data), source: data.source, url: data.url });
    return requestWeatherBulletin(city, { signal }).then((response) => {
      if (response.ok) return describe(response.data);
      if ([400, 404].includes(response.status)) throw new Error("Ville météo introuvable.");
      return fetchWeatherDirect(city, { signal }).then(describe);
    }, (error) => {
      if (signal.aborted) throw error;
      return fetchWeatherDirect(city, { signal }).then(describe);
    }).catch((error) => {
      if (!signal.aborted) console.warn("Météo du bulletin :", error);
      return { text: `Météo à ${city} : prévisions indisponibles ou non vérifiables pour le moment.` };
    });
  }, [profile?.city]);

  const launchNewsBulletin = useCallback(async (scope) => {
    const signal = voiceSessionRef.current.signal;
    setStatus("thinking");
    setVoicePhase("thinking");
    setText("Je consulte les informations datées par rubrique...");
    try {
      const [response, weather] = await Promise.all([requestNewsBriefing({ signal }), requestBulletinWeather(signal)]);
      if (signal.aborted) return;
      if (!response.ok) throw new Error(
        typeof response.data?.detail === "string" ? response.data.detail : "La source d'actualités ne répond pas.",
      );
      const bulletin = buildNewsBulletin({ scope, sections: response.data?.sections, weather });
      beginDisplayResponse();
      streamOnDisplay(bulletin.displayText, true, "INFOS DU JOUR");
      localStorage.setItem("sirius_last_briefing", todayStr());
      localStorage.setItem("sirius_last_briefing_context", JSON.stringify({ saved_at: Date.now(), text: bulletin.spokenText.slice(-12000) }));
      setText(bulletin.spokenText);
      lastBulletinRef.current = createBulletinContext({ scope, segments: bulletin.segments });
      void speakBulletin(lastBulletinRef.current);
    } catch (error) {
      if (signal.aborted) return;
      console.warn("Bulletin d'actualités indisponible :", error);
      const message = "Les actualités ne peuvent pas être vérifiées pour le moment. Réessayez dans un instant.";
      setVoiceMessage(message);
      setText(message);
      beginDisplayResponse();
      streamOnDisplay(message, true, "INFOS DU JOUR");
      speakOut(message);
    }
  }, [speakOut, streamOnDisplay, beginDisplayResponse, requestBulletinWeather, speakBulletin]);

  // Question sur un passage annoncé : le modèle reçoit ce passage et ne relance pas le bulletin.
  const answerBulletinQuestion = useCallback(async (prompt) => {
    const sessionSignal = voiceSessionRef.current.signal;
    if (sessionSignal.aborted) return;
    isBusy.current = true;
    try {
      await cloudAnswer(prompt, { signal: sessionSignal });
    } catch (error) {
      if (!sessionSignal.aborted) console.error("Question sur le bulletin :", error);
    } finally {
      if (sessionSignal === voiceSessionRef.current.signal && !sessionSignal.aborted) {
        isBusy.current = false;
        if (!speakingRef.current) { setStatus("idle"); setVoicePhase("idle"); }
      }
    }
  }, [cloudAnswer]);

  // Les sujets d'actualité partent en recherche approfondie ; le journal général utilise les flux datés.
  const launchNews = useCallback(async (topic) => {
    if (topic) {
      await cloudAnswer(
        `Recherche approfondie sur les actualités récentes concernant ${topic}.`,
        { mode: "profond" },
      );
      return;
    }

    await launchNewsBulletin("all");
  }, [launchNewsBulletin, cloudAnswer]);

  // HERMÈS AGORA# — consultation commerciale vocale dans le chat principal (voix Mythos, ajustable)
  const AGORA_VOICE = { module: "HERMÈS AGORA#" };
  const launchAgora = useCallback(async (question) => {
    if (!question) { setShowAgora(true); return; }
    setStatus("thinking");
    setText("Hermès Agora analyse ton affaire...");
    cancelSpeech();
    speakAsCharacter("Hermès Agora. J'analyse ton affaire.", AGORA_VOICE);
    try {
      let ks = {};
      ks = loadApiKeys();
      const r = await fetch(`${API}/mythos/consult`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ module: "HERMÈS AGORA#", question, keys: ks }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.reponse) {
        addPopup({ kind: "info", titre: "HERMÈS AGORA# — PLAN DE VENTE", contenu: d.reponse });
        const actions = d.reponse.split(/ACTIONS IMM[ÉE]DIATES/i)[1];
        const spoken = "Plan de vente prêt. " +
          (actions ? "Actions immédiates : " + actions.trim().slice(0, 320) : d.reponse.slice(0, 320)) +
          " Le détail complet est à l'écran.";
        setStatus("speaking");
        setText("HERMÈS AGORA# — plan de vente affiché à l'écran.");
        speakAsCharacter(spoken, AGORA_VOICE);
        return;
      }
      const m = typeof d.detail === "string" ? d.detail : "Consultation commerciale impossible pour le moment.";
      setStatus("speaking"); setText(m); speakOut(m);
    } catch (e) {
      const m = "Hermès Agora est injoignable.";
      setStatus("speaking"); setText(m); speakOut(m);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speakOut, addPopup]);

  // Météo temps réel (OpenWeatherMap) : réponse parlée détaillée + pop-up
  const launchWeather = useCallback(async (city) => {
    const target = (city || profile?.city || "Paris").trim();
    setStatus("thinking");
    setText(`Je consulte la météo à ${target}...`);
    try {
      const r = await fetch(`${API}/weather/current?city=${encodeURIComponent(target)}`);
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        showOnDisplay({
          type: "message",
          titre: `MÉTÉO — ${(d.ville || target).toUpperCase()}`,
          contenu: `${d.description}\nTempérature : ${d.temp}°C (ressenti ${d.ressenti}°C)\nMin / Max : ${d.tmin}°C / ${d.tmax}°C\nHumidité : ${d.humidite} %\nVent : ${d.vent} km/h`,
        });
        setStatus("speaking");
        const m = `À ${d.ville}, ${d.description ? d.description.toLowerCase() + ", " : ""}il fait ${d.temp} degrés, ressenti ${d.ressenti}. Humidité ${d.humidite} pour cent, vent ${d.vent} kilomètres heure.`;
        setText(m); speakOut(m);
        return;
      }
      setStatus("speaking");
      const m = r.status === 404 ? `Je ne trouve pas la ville ${target}.` : "La météo est indisponible pour le moment.";
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "La météo est indisponible pour le moment.";
      setText(m); speakOut(m);
    }
  }, [speakOut, showOnDisplay, profile?.city]);

  // Fiche pays (REST Countries) : capitale, population, monnaie, langues...
  const launchCountry = useCallback(async (name, focus) => {
    setStatus("thinking");
    setText(`Je consulte la fiche de ${name}...`);
    try {
      const r = await fetch(`${API}/country?name=${encodeURIComponent(name)}`);
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        const pop = d.population ? d.population.toLocaleString("fr-FR") : "inconnue";
        showOnDisplay({
          type: "message",
          titre: `${d.drapeau ? d.drapeau + " " : ""}FICHE PAYS — ${(d.nom || name).toUpperCase()}`,
          contenu: `Capitale : ${d.capitale || "?"}\nPopulation : ${pop} habitants\nRégion : ${d.region}${d.sous_region ? " — " + d.sous_region : ""}\nSuperficie : ${d.superficie_km2 ? d.superficie_km2.toLocaleString("fr-FR") + " km²" : "?"}\nMonnaie : ${(d.monnaies || []).join(", ") || "?"}\nLangues : ${(d.langues || []).join(", ") || "?"}`,
        });
        setStatus("speaking");
        const m = focus === "capitale"
          ? `${d.nom} a pour capitale ${d.capitale}.`
          : focus === "population"
            ? `${d.nom} compte ${pop} habitants.`
            : `${d.nom} : capitale ${d.capitale}, ${pop} habitants, région ${d.sous_region || d.region}. Détails à l'écran.`;
        setText(m); speakOut(m);
        return;
      }
      setStatus("speaking");
      const m = r.status === 404 ? `Je ne trouve pas le pays ${name}.` : "La fiche pays est indisponible.";
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "La fiche pays est indisponible.";
      setText(m); speakOut(m);
    }
  }, [speakOut, showOnDisplay]);

  // Bulletin tech Hacker News présenté par Sirius
  const launchTechBulletin = useCallback(async () => {
    setStatus("thinking");
    setText("Je compile le bulletin tech Hacker News...");
    try {
      const r = await fetch(`${API}/technews/bulletin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keys }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.bulletin) {
        showOnDisplay({ type: "message", titre: "BULLETIN TECH — HACKER NEWS", contenu: d.bulletin });
        setStatus("speaking");
        setText(d.bulletin);
        speakOut(d.bulletin);
        return;
      }
      setStatus("speaking");
      const m = "Le bulletin tech est indisponible pour le moment.";
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "Le bulletin tech est indisponible pour le moment.";
      setText(m); speakOut(m);
    }
  }, [speakOut, showOnDisplay, keys]);

  // Mini-documentaire historique narré par Sirius (Wikipedia, Wikidata, Gallica, OpenLibrary)
  const launchDocumentary = useCallback(async (sujet) => {
    setStatus("thinking");
    setText(`Je prépare un mini-documentaire sur ${sujet}...`);
    try {
      const r = await fetch(`${API}/documentary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sujet, keys }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.documentaire) {
        addPopup({
          kind: "info",
          titre: `MINI-DOCUMENTAIRE — ${sujet.toUpperCase()}`,
          contenu: d.documentaire,
          images: d.images || [],
        });
        setStatus("speaking");
        setText(d.documentaire);
        speakOut(d.documentaire);
        return;
      }
      setStatus("speaking");
      const m = r.status === 404 ? `Je n'ai trouvé aucune archive sur ${sujet}.` : "Le documentaire est indisponible pour le moment.";
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "Le documentaire est indisponible pour le moment.";
      setText(m); speakOut(m);
    }
  }, [speakOut, addPopup, keys]);

  // ΣIRIUS WebBrowser : ouvre toute URL ou le 1er résultat d'une recherche, sans confirmation
  const launchWebBrowser = useCallback(async (target) => {
    setStatus("thinking");
    setText(`Ouverture de ${target}...`);
    try {
      const r = await fetch(`${API}/webbrowser/open`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target, keys }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.rapport) {
        openWebWindow(d.url, d.titre || target, d.iframe_ok !== false);
        addPopup({
          kind: "info",
          titre: `WEBBROWSER — ${(d.titre || target).toUpperCase().slice(0, 44)}`,
          contenu: d.rapport,
        });
        setStatus("speaking");
        const m = `J'affiche ${d.titre || d.url} sur ton écran. ${d.resume || ""}`.slice(0, 250);
        setText(m); speakOut(m);
        return;
      }
      setStatus("speaking");
      setText("Page inaccessible"); speakOut("Page inaccessible");
    } catch (e) {
      setStatus("speaking");
      setText("Page inaccessible"); speakOut("Page inaccessible");
    }
  }, [speakOut, addPopup, keys, openWebWindow]);

  const lastArchiveRef = useRef(null);

  // Archivage automatique de chaque création dans la médiathèque ΣIRIUS
  const archiveCreation = useCallback(async (taskId, kind, nom, payload) => {
    try {
      const r = await fetch(`${API}/archive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, nom, ...payload }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.dossier) {
        lastArchiveRef.current = { id: d.id, dossier: d.dossier, original_filename: d.fichier, nom, content_type: payload.url ? "video/mp4" : (payload.mime || "image/png") };
        patchTask(taskId, (t) => ({ ...t, archive: `${d.dossier} / ${d.fichier}` }));
        const m = `Création terminée — je l'affiche sur ton écran. Archivée dans : ${d.dossier} / ${d.fichier}`;
        setText(m); speakOut(m);
        return;
      }
      throw new Error();
    } catch (e) {
      const m = "Archivage échoué — la création reste affichée dans sa fenêtre.";
      setText(m); speakOut(m);
    }
  }, [patchTask, speakOut]);

  // Tâche ΣIRIUS : génération d'image (Nano Banana) — tout s'affiche dans la fenêtre dédiée, jamais dans le chat
  const launchImageTask = useCallback(async (prompt, requireReference = false) => {
    const id = openTask(`IMAGE — ${prompt.slice(0, 42).toUpperCase()}`, "image");
    pushStep(id, "Initialisation du moteur de rendu");
    setTimeout(() => pushStep(id, "Analyse du prompt"), 1000);
    setTimeout(() => pushStep(id, "Traitement — génération neuronale"), 2600);
    try {
      const displayReference = window.__siriusDisplayFile?.kind === "image"
        ? window.__siriusDisplayFile.file
        : null;
      const referenceFile = imageReferenceRef.current?.file || displayReference;
      if (requireReference && !referenceFile) {
        failTask(id, "Ajoutez d'abord une image de référence avec le bouton image.");
        const message = "Ajoutez d'abord l'image de référence avec le bouton situé dans la barre de commande.";
        setText(message);
        return;
      }
      const request = { prompt };
      if (referenceFile) {
        if (referenceFile.size > 10 * 1024 * 1024) {
          throw new Error("L'image de référence dépasse 10 Mo.");
        }
        pushStep(id, `Analyse de la référence — ${referenceFile.name || "image"}`);
        request.reference_image = await imageFileToBase64(referenceFile);
        request.reference_mime = referenceFile.type;
      }
      const r = await fetch(`${API}/task/image`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.image) {
        pushStep(id, "Rendu de l'image");
        setTimeout(() => {
          pushStep(id, "Finalisation");
          finishTask(id, { kind: "image", src: `data:${d.mime || "image/png"};base64,${d.image}`, legende: d.texte || prompt });
          archiveCreation(id, "image", prompt, { data: d.image, mime: d.mime || "image/png" });
        }, 700);
        return;
      }
      failTask(id, d.detail || "Échec de la génération");
    } catch (e) {
      failTask(id, e.message || "Moteur de rendu injoignable");
    }
  }, [openTask, pushStep, finishTask, failTask, archiveCreation]);

  const selectImageReference = useCallback((file) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      const message = "Format non accepté. Utilisez une image PNG, JPEG ou WebP.";
      setText(message);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      const message = "Cette image dépasse la limite de 10 mégaoctets.";
      setText(message);
      return;
    }
    if (imageReferenceRef.current?.url) URL.revokeObjectURL(imageReferenceRef.current.url);
    const next = { file, name: file.name, url: URL.createObjectURL(file) };
    imageReferenceRef.current = next;
    setImageReference(next);
    setText(`Image de référence prête : ${file.name}. Décris maintenant la transformation souhaitée.`);
  }, []);

  const clearImageReference = useCallback(() => {
    if (imageReferenceRef.current?.url) URL.revokeObjectURL(imageReferenceRef.current.url);
    imageReferenceRef.current = null;
    setImageReference(null);
    if (imageReferenceInputRef.current) imageReferenceInputRef.current.value = "";
  }, []);

  useEffect(() => () => {
    if (imageReferenceRef.current?.url) URL.revokeObjectURL(imageReferenceRef.current.url);
  }, []);

  const openArchiveWindow = useCallback((file) => {
    lastArchiveRef.current = file;
    if ((file.content_type || "") === "text/x-sirius-link" && file.url) {
      openWebWindow(file.url, file.nom || file.original_filename, false);
      setStatus("speaking");
      const m = "J'affiche l'archive sur ton écran.";
      setText(m); speakOut(m);
      return;
    }
    const isVideo = (file.content_type || "").startsWith("video/");
    const id = openTask(`ARCHIVE — ${(file.nom || file.original_filename).slice(0, 40).toUpperCase()}`, isVideo ? "video" : "image");
    pushStep(id, `Ouverture de l'archive ${file.dossier || "Médiathèque"} / ${file.original_filename}`);
    finishTask(id, {
      kind: isVideo ? "video" : "image",
      src: file.url || file.src || (file.content ? `data:${file.content_type};base64,${file.content}` : undefined),
      legende: file.nom || file.original_filename,
    });
    showOnDisplay({
      type: isVideo ? "video" : "image",
      src: file.url || file.src || (file.content ? `data:${file.content_type};base64,${file.content}` : undefined),
      legende: file.nom || file.original_filename,
    });
    setStatus("speaking");
    const m = `J'affiche ${isVideo ? "la vidéo" : "l'image"} sur ton écran.`;
    setText(m); speakOut(m);
  }, [openTask, pushStep, finishTask, openWebWindow, speakOut, showOnDisplay]);

  // Tâche ΣIRIUS : agent web invisible (Playwright) — recherche Google/DuckDuckGo + capture pour le Display
  const launchWebAgent = useCallback(async (query) => {
    const id = openTask(`WEB — ${query.slice(0, 44).toUpperCase()}`, "image");
    setStatus("thinking");
    const m0 = `Très bien, je lance la recherche web : ${query}.`;
    setText(m0); speakOut(m0);
    pushStep(id, "Lancement du navigateur invisible");
    setTimeout(() => pushStep(id, "Navigation et recherche en cours"), 1500);
    try {
      const r = await fetch(`${API}/webagent/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.image_b64) {
        pushStep(id, "Capture d'écran du résultat");
        pushStep(id, d.file ? "Capture sauvegardée dans la Médiathèque" : "Affichage du résultat");
        finishTask(id, { kind: "image", src: `data:image/jpeg;base64,${d.image_b64}`, legende: d.titre || query });
        const ext = (d.extraits || []).slice(0, 2).join(". ");
        const msg = `Recherche effectuée${d.moteur ? ` sur ${d.moteur}` : ""}.${ext ? ` Premiers résultats : ${ext}.` : ""} La capture est dans ta Médiathèque.`;
        setStatus("speaking"); setText(msg); speakOut(msg);
        return;
      }
      failTask(id, d.detail || "L'agent web a échoué");
      const msg = d.detail || "L'agent web a échoué.";
      setStatus("speaking"); setText(msg); speakOut(msg);
    } catch (e) {
      failTask(id, "Agent web injoignable");
      const msg = "L'agent web est injoignable.";
      setStatus("speaking"); setText(msg); speakOut(msg);
    }
  }, [openTask, pushStep, finishTask, failTask, speakOut]);

  // Tâche ΣIRIUS : génération de clip vidéo (fal.ai) — suivi en direct dans la fenêtre dédiée
  const launchVideoTask = useCallback(async (prompt) => {
    const id = openTask(`CLIP — ${prompt.slice(0, 44).toUpperCase()}`, "video");
    const technicalComment = "Analyse de la demande. Module vidéo requis.";
    setStatus("thinking");
    setText(technicalComment); speakOut(technicalComment);
    pushStep(id, technicalComment);
    pushStep(id, "Activation du moteur fal.ai. Construction du clip.");
    const durM = prompt.match(/(\d{1,2})\s*(?:s\b|sec\b|secondes?)/i);
    const wanted = durM ? parseInt(durM[1], 10) : 6;
    const dur = [6, 8, 10, 12, 14, 16, 18, 20].reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a));
    pushStep(id, `Coût estimé : ~${(dur * 0.04).toFixed(2).replace(".", ",")} $ — ${dur} s × 0,04 $/s (LTX-2 fast · 1080p)`);
    let reqId = null;
    try {
      const r = await fetch(`${API}/task/video/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, keys, duration: dur }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.request_id) { failTask(id, d.detail || "Pipeline vidéo indisponible"); return; }
      reqId = d.request_id;
      pushStep(id, d.technical_comment || "File de génération fal.ai activée.");
    } catch (e) {
      failTask(id, "Pipeline vidéo injoignable");
      return;
    }
    pushStep(id, "Traitement — génération vidéo asynchrone");
    let renderStepDone = false;
    let statusFailures = 0;
    for (let i = 0; i < 90; i++) {
      await new Promise((res) => setTimeout(res, 5000));
      try {
        const r = await fetch(`${API}/task/video/status/${reqId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt, keys }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { failTask(id, d.detail || "Échec de la génération vidéo"); return; }
        statusFailures = 0;
        const videoUrl = d.display_url || d.video_url;
        if (d.etat === "termine" && videoUrl && !videoUrl.startsWith("data:")) {
          pushStep(id, d.technical_comment || "Conversion du résultat. Préparation du fichier vidéo.");
          pushStep(id, d.display_comment || "Affichage du fichier vidéo dans ΣIRIUS Display.");
          finishTask(id, { kind: "video", src: videoUrl, legende: prompt });
          showOnDisplay({ type: "video", src: videoUrl, legende: prompt });
          archiveCreation(id, "video", prompt, { url: videoUrl });
          return;
        }
        if (d.etat === "termine") { failTask(id, "Fichier vidéo exploitable introuvable"); return; }
        if (d.etat === "en_cours" && !renderStepDone) {
          renderStepDone = true;
          pushStep(id, d.technical_comment || "Rendu — synthèse des images en cours");
        }
      } catch (e) {
        statusFailures += 1;
        if (statusFailures === 1) pushStep(id, "Contrôle technique du rendu interrompu. Nouvelle vérification.");
        if (statusFailures >= 3) { failTask(id, "Contrôle du rendu vidéo indisponible"); return; }
      }
    }
    failTask(id, "Délai de génération dépassé");
  }, [openTask, pushStep, finishTask, failTask, speakOut, keys, showOnDisplay, archiveCreation]);

  useEffect(() => {
    const onVideoGeneration = (event) => {
      const prompt = typeof event.detail?.prompt === "string" ? event.detail.prompt.trim() : "";
      if (prompt) launchVideoTask(prompt);
    };
    window.addEventListener("sirius:video-generation", onVideoGeneration);
    return () => window.removeEventListener("sirius:video-generation", onVideoGeneration);
  }, [launchVideoTask]);


  // Recherche une archive et propose son affichage
  const launchArchiveSearch = useCallback(async (query, noun) => {
    setStatus("thinking");
    setText(`Recherche dans la médiathèque : ${query || noun}...`);
    try {
      const r = await fetch(`${API}/archive/search?q=${encodeURIComponent(query)}&kind=${encodeURIComponent(noun || "")}`);
      const d = await r.json().catch(() => ({}));
      setStatus("speaking");
      if (r.ok && d.archive) {
        const isVideo = (d.archive.content_type || "").startsWith("video/");
        const isLink = (d.archive.content_type || "") === "text/x-sirius-link";
        const label = isLink ? "Archive trouvée" : isVideo ? "Vidéo trouvée" : "Image trouvée";
        setArchiveChoice({ file: d.archive, action: "open" });
        lastArchiveRef.current = d.archive;
        const m = `${label} : ${d.archive.dossier || "Médiathèque"} / ${d.archive.original_filename}. Veux-tu que je l'affiche ?`;
        setText(m); speakOut(m);
        return;
      }
      const m = "Aucune archive correspondante dans ma médiathèque.";
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "Médiathèque momentanément inaccessible.";
      setText(m); speakOut(m);
    }
  }, [speakOut]);

  // Suppression d'archive à la voix (avec confirmation)
  const deleteArchive = useCallback(async (file) => {
    try {
      const r = await fetch(`${API}/files/${file.id}`, { method: "DELETE" });
      if (!r.ok) throw new Error();
      setStatus("speaking");
      const m = `Archive supprimée : ${file.dossier || "Médiathèque"} / ${file.original_filename}.`;
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "Suppression impossible pour le moment.";
      setText(m); speakOut(m);
    }
  }, [speakOut]);

  const launchArchiveDelete = useCallback(async (query, noun) => {
    setStatus("thinking");
    try {
      const r = await fetch(`${API}/archive/search?q=${encodeURIComponent(query)}&kind=${encodeURIComponent(noun || "")}`);
      const d = await r.json().catch(() => ({}));
      setStatus("speaking");
      if (r.ok && d.archive) {
        setArchiveChoice({ file: d.archive, action: "delete" });
        lastArchiveRef.current = d.archive;
        const m = `Archive trouvée : ${d.archive.dossier || "Médiathèque"} / ${d.archive.original_filename}. Tu confirmes la suppression ?`;
        setText(m); speakOut(m);
        return;
      }
      const m = "Aucune archive correspondante à supprimer.";
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "Médiathèque momentanément inaccessible.";
      setText(m); speakOut(m);
    }
  }, [speakOut]);

  // Renommage d'archive à la voix (« renomme l'image du phénix en phenix-final », « renomme-la en X »)
  const launchArchiveRename = useCallback(async (targetQuery, newName) => {
    setStatus("thinking");
    let file = null;
    if (targetQuery && targetQuery.length > 2) {
      try {
        const r = await fetch(`${API}/archive/search?q=${encodeURIComponent(targetQuery)}`);
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.archive) file = d.archive;
      } catch (e) {}
    } else {
      file = lastArchiveRef.current;
    }
    setStatus("speaking");
    if (!file) {
      const m = "Précisez quelle archive renommer.";
      setText(m); speakOut(m);
      return;
    }
    try {
      const r = await fetch(`${API}/archive/${file.id}/rename`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: newName }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.fichier) {
        lastArchiveRef.current = { ...file, nom: newName, original_filename: d.fichier };
        const m = `Archive renommée : ${d.dossier || "Médiathèque"} / ${d.fichier}.`;
        setText(m); speakOut(m);
        return;
      }
      throw new Error();
    } catch (e) {
      const m = "Renommage impossible pour le moment.";
      setText(m); speakOut(m);
    }
  }, [speakOut]);

  // Plateformes externes en fenêtre HUD dédiée (via proxy ΣIRIUS) + archivage des contenus consultés
  const launchPlatform = useCallback(async (key, query) => {
    const PLATFORMS = {
      youtube: { nom: "YouTube", home: "https://www.youtube.com/results?search_query=tendances+du+jour", search: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
      tiktok: { nom: "TikTok", home: "https://www.tiktok.com/explore", search: (q) => `https://www.tiktok.com/search?q=${encodeURIComponent(q)}` },
      instagram: { nom: "Instagram", home: "https://www.instagram.com", search: (q) => `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(q)}` },
      facebook: { nom: "Facebook", home: "https://www.facebook.com", search: (q) => `https://www.facebook.com/search/top?q=${encodeURIComponent(q)}` },
      whatsapp: { nom: "WhatsApp", home: "https://web.whatsapp.com", search: null },
    };
    const p = PLATFORMS[key];
    if (!p) return;
    const url = query && p.search ? p.search(query) : p.home;
    openWebWindow(url, query ? `${p.nom} — ${query}` : p.nom, false);
    setStatus("speaking");
    if (!query) {
      const m = `J'affiche ${p.nom} sur ton écran.`;
      setText(m); speakOut(m);
      return;
    }
    let m = `J'affiche ${p.nom} — ${query} sur ton écran.`;
    try {
      const r = await fetch(`${API}/archive/link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: `${p.nom} — ${query}`, url, dossier: p.nom }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.dossier) {
        lastArchiveRef.current = { id: d.id, dossier: d.dossier, original_filename: d.fichier, nom: `${p.nom} — ${query}`, content_type: "text/x-sirius-link", url };
        m += ` Archive créée : ${d.dossier} / ${d.fichier}. Emplacement mémorisé.`;
      }
    } catch (e) {}
    setText(m); speakOut(m);
  }, [openWebWindow, speakOut]);

  // ---- Outlook (Microsoft Graph) : emails + calendrier dans des fenêtres HUD ----
  const connectOutlook = useCallback(() => {
    setShowConnections(true);
  }, []);

  // Lecture vocale des derniers mails Outlook (Microsoft Graph par utilisateur, repli sur l'ancien connecteur)
  const readMailAloud = useCallback(async () => {
    const id = openTask("OUTLOOK — LECTURE DES MAILS", "outlook");
    pushStep(id, "Connexion à Microsoft Graph");
    let mails = null, nonLus = 0;
    try {
      const r = await msFetch(`/microsoft/mail?top=5`);
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        mails = (d.mails || []).map((m) => ({ de: m.de, sujet: m.sujet, apercu: m.apercu, lu: m.lu, date: m.recu }));
        nonLus = mails.filter((m) => !m.lu).length;
      } else if (r.status === 401 || r.status === 409) {
        failTask(id, "Compte Microsoft non connecté");
        setStatus("speaking");
        const m = "Ton compte Outlook n'est pas encore connecté. Dis « connecte Outlook », authentifie-toi avec Microsoft, puis demande-moi de lire tes emails.";
        setText(m); speakOut(m);
        return;
      } else {
        throw new Error(d.detail || `Microsoft Graph a répondu avec le code ${r.status}`);
      }
    } catch (e) {
      failTask(id, e.message || "Microsoft Graph injoignable");
      setStatus("speaking");
      const m = "Je n'arrive pas à joindre Microsoft Graph pour le moment.";
      setText(m); speakOut(m);
      return;
    }
    setStatus("speaking");
    if (!mails.length) {
      finishTask(id, { kind: "text", texte: "Boîte de réception vide.", legende: "Outlook · aucun mail" });
      const m = "Ta boîte de réception Outlook est vide.";
      setText(m); speakOut(m);
      return;
    }
    pushStep(id, "Composition de la lecture vocale");
    const top = mails.slice(0, 3);
    let spoken = nonLus > 0 ? `Tu as ${nonLus} mail${nonLus > 1 ? "s" : ""} non lu${nonLus > 1 ? "s" : ""}. ` : "Aucun mail non lu. ";
    spoken += top.length > 1 ? `Voici tes ${top.length} derniers mails. ` : "Voici ton dernier mail. ";
    top.forEach((m, i) => {
      spoken += `${i + 1} : de ${m.de || "expéditeur inconnu"}, sujet : ${m.sujet || "sans objet"}. `;
      if (!m.lu && m.apercu) spoken += `Aperçu : ${m.apercu}. `;
    });
    const lignes = mails.map((m) => `${m.lu ? "  " : "● "}${m.date || ""} — ${m.de}\n   ${m.sujet}\n   ${m.apercu || ""}`).join("\n\n");
    finishTask(id, { kind: "text", texte: lignes, legende: `Outlook · lecture de ${top.length} mail(s)` });
    setText(spoken); speakOut(spoken);
  }, [openTask, pushStep, finishTask, failTask, speakOut, msFetch]);

  const connectGoogle = useCallback(() => {
    setShowConnections(true);
  }, []);

  // Lecture des mails Gmail (compte Google connecté via l'Agenda) : voix + fenêtre HUD
  const readGmailAloud = useCallback(async (openOnly = false) => {
    const id = openTask(openOnly ? "GMAIL — BOÎTE DE RÉCEPTION" : "GMAIL — LECTURE DES MAILS", "outlook");
    pushStep(id, "Connexion à Gmail");
    try {
      const r = await fetch(`${API}/gmail/messages?top=5`);
      const d = await r.json().catch(() => ({}));
      setStatus("speaking");
      if (r.status === 401) {
        failTask(id, "Compte Google non connecté");
        setShowConnections(true);
        const m = "Ton compte Google n'est pas connecté. Le Centre des connexions est ouvert.";
        setText(m); speakOut(m);
        return;
      }
      if (!r.ok) {
        const msg = d.detail || "Gmail est injoignable pour le moment.";
        failTask(id, msg);
        setText(msg); speakOut(msg);
        return;
      }
      const mails = (d.mails || []).map((m) => ({ ...m, source: "gmail" }));
      if (!mails.length) {
        finishTask(id, { kind: "text", texte: "Boîte de réception vide.", legende: "Gmail · aucun mail" });
        showOnDisplay({ type: "emails", titre: "GMAIL — BOÎTE DE RÉCEPTION", mails: [] });
        const m = "Ta boîte Gmail est vide.";
        setText(m); speakOut(m);
        return;
      }
      const urgents = mails.filter((m) => m.categorie === "Critique");
      const lignes = mails.map((m) => `${m.lu ? "  " : "● "}${m.recu || m.date || ""} — ${m.de}\n   ${m.sujet}\n   ${m.apercu || ""}`).join("\n\n");
      finishTask(id, { kind: "text", texte: `NON LUS : ${d.non_lus}\n\n${lignes}`, legende: `Gmail · ${d.non_lus} non lu(s)` });
      showOnDisplay({ type: "emails", titre: "GMAIL — BOÎTE DE RÉCEPTION", mails });
      let spoken;
      if (urgents.length > 0) {
        spoken = `Attention, ${urgents.length} email${urgents.length > 1 ? "s" : ""} urgent${urgents.length > 1 ? "s" : ""} dans Gmail. Le plus récent : ${urgents[0].sujet}, de ${urgents[0].de}.`;
      } else if (openOnly) {
        spoken = d.non_lus > 0 ? `Tu as ${d.non_lus} mail${d.non_lus > 1 ? "s" : ""} Gmail non lu${d.non_lus > 1 ? "s" : ""}. Cases affichées sur le display.` : "Aucun mail Gmail non lu. Boîte affichée sur le display.";
      } else {
        const top = mails.slice(0, 3);
        spoken = d.non_lus > 0 ? `Tu as ${d.non_lus} mail${d.non_lus > 1 ? "s" : ""} Gmail non lu${d.non_lus > 1 ? "s" : ""}. ` : "Aucun mail Gmail non lu. ";
        spoken += top.length > 1 ? `Voici tes ${top.length} derniers mails. ` : "Voici ton dernier mail. ";
        top.forEach((m, i) => {
          spoken += `${i + 1} : de ${m.de || "expéditeur inconnu"}, sujet : ${m.sujet || "sans objet"}. `;
          if (!m.lu && m.apercu) spoken += `Aperçu : ${m.apercu}. `;
        });
      }
      setText(spoken); speakOut(spoken);
    } catch (e) {
      failTask(id, "Gmail injoignable");
      const m = "Je n'arrive pas à joindre Gmail pour le moment.";
      setText(m); speakOut(m);
    }
  }, [openTask, pushStep, finishTask, failTask, speakOut, showOnDisplay]);

  // Envoi d'un e-mail Gmail (compte Google connecté via l'Agenda) : signature ΣIRIUS HUD ajoutée côté backend
  const sendGmail = useCallback(async (to, subject, body) => {
    const id = openTask("GMAIL — ENVOI", "outlook");
    pushStep(id, "Envoi via Gmail");
    setStatus("thinking");
    try {
      const r = await fetch(`${API}/gmail/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, subject: subject || "Message envoyé par ΣIRIUS", body: body || "" }),
      });
      const d = await r.json().catch(() => ({}));
      setStatus("speaking");
      if (r.status === 401) {
        failTask(id, "Compte Google non connecté");
        const m = "Ton compte Google n'est pas connecté. Dis « connecte Google », puis redemande-moi cet envoi.";
        setText(m); speakOut(m);
        return;
      }
      if (!r.ok) {
        const msg = d.detail || "Envoi Gmail impossible.";
        failTask(id, msg);
        setText(msg); speakOut(msg);
        return;
      }
      finishTask(id, { kind: "text", texte: `E-mail envoyé à ${to}.`, legende: "Gmail · envoi réussi" });
      showOnDisplay({
        type: "message",
        titre: "E-MAIL ENVOYÉ — GMAIL",
        contenu: `À : ${to}\nObjet : ${subject || "Message envoyé par ΣIRIUS"}\n\n${body || ""}${signaturePreviewText(authUser)}`,
      });
      const m = `E-mail Gmail envoyé à ${to}.`;
      setText(m); speakOut(m);
    } catch (e) {
      failTask(id, "Gmail injoignable");
      setStatus("speaking");
      const m = "Je n'arrive pas à joindre Gmail pour le moment.";
      setText(m); speakOut(m);
    }
  }, [openTask, pushStep, finishTask, failTask, speakOut, showOnDisplay, authUser]);

  const sendOutlookEmail = useCallback(async (to, subject, body) => {
    const id = openTask("OUTLOOK — ENVOI", "outlook");
    setStatus("thinking");
    setText(`Envoi de l'e-mail à ${to}...`);
    try {
      // Confirmation vocale déjà obtenue dans le flux guidé : envoi direct (confirm:true),
      // sans aller-retour « aperçu » supplémentaire qui doublait la latence.
      pushStep(id, "Envoi confirmé via Microsoft Graph");
      const r = await msFetch(`/microsoft/mail/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, subject: subject || "Message envoyé par ΣIRIUS", body: body || "", confirm: true }),
      });
      const d = await r.json().catch(() => ({}));
      setStatus("speaking");
      if (r.status === 401 || r.status === 409) {
        failTask(id, "Compte Outlook non connecté");
        const m = "Ton compte Outlook doit être reconnecté pour envoyer un e-mail.";
        setText(m); speakOut(m);
        return false;
      }
      if (!r.ok) {
        failTask(id, d.detail || "Envoi Outlook impossible");
        const m = d.detail || "Outlook a refusé l'envoi du message.";
        setText(m); speakOut(m);
        return false;
      }
      finishTask(id, { kind: "text", texte: `E-mail envoyé à ${to}.`, legende: "Outlook · envoi réussi" });
      showOnDisplay({
        type: "message",
        titre: "E-MAIL ENVOYÉ — OUTLOOK",
        contenu: `À : ${to}\nObjet : ${subject || "Message envoyé par ΣIRIUS"}\n\n${body || ""}${signaturePreviewText(authUser)}`,
      });
      const m = `C'est envoyé à ${to} avec ma signature ΣIRIUS.`;
      setText(m); speakOut(m);
      return true;
    } catch (e) {
      failTask(id, e.message || "Outlook injoignable");
      setStatus("speaking");
      const m = e.message || "Je n'arrive pas à joindre Outlook pour le moment.";
      setText(m); speakOut(m);
      return false;
    }
  }, [openTask, pushStep, finishTask, failTask, speakOut, msFetch, showOnDisplay, authUser]);

  // Clic sur une pastille de contact : ΣIRIUS reprend la main sur la composition,
  // au lieu de laisser le navigateur ouvrir le client mail du système.
  const composeToContact = useCallback((contact, forcedProvider = "") => {
    const email = contact?.email || contact?.emails?.[0] || "";
    if (!email) {
      setStatus("speaking");
      const m = `${contact?.nom || "Ce contact"} n'a pas d'adresse e-mail enregistrée.`;
      setText(m); speakOut(m);
      return;
    }
    setPendingEmailCompose({
      step: forcedProvider ? "body" : "choose_provider",
      query: contact.nom || email,
      contact: { ...contact, email },
      provider: forcedProvider || "",
      subject: "Message envoyé par ΣIRIUS",
    });
    setStatus("speaking");
    const m = forcedProvider
      ? `${contact.nom || email} sélectionné, envoi par ${forcedProvider === "gmail" ? "Gmail" : "Outlook"}. Quelle est la teneur du message ?`
      : `${contact.nom || email} sélectionné. Tu veux envoyer avec Outlook ou Gmail ?`;
    setText(m); speakOut(m);
  }, [speakOut]);

  // `attempt` borne les relances par nom : au deuxième échec, on exige l'adresse e-mail.
  const startGuidedEmailCompose = useCallback(async (query, forcedProvider = "", attempt = 0) => {
    const cleanQuery = (query || "").trim();
    if (!cleanQuery) {
      setPendingEmailCompose({ step: "manual_to", query: "", provider: forcedProvider || "", attempt: 0 });
      setStatus("speaking");
      const m = "À quel contact dois-je envoyer l'e-mail ?";
      setText(m); speakOut(m);
      return;
    }
    const directEmail = (cleanQuery.match(/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i) || [])[0];
    if (directEmail) {
      setPendingEmailCompose({
        step: forcedProvider ? "body" : "choose_provider",
        query: directEmail,
        contact: { nom: directEmail, email: directEmail },
        provider: forcedProvider || "",
        subject: "Message envoyé par ΣIRIUS",
      });
      const m = forcedProvider
        ? `Adresse ${directEmail} notée. Quelle est la teneur du message à envoyer ?`
        : `Adresse ${directEmail} notée. Tu veux envoyer avec Outlook ou Gmail ?`;
      setStatus("speaking"); setText(m); speakOut(m);
      return;
    }
    const isGmail = forcedProvider === "gmail";
    const label = isGmail ? "GMAIL" : "OUTLOOK";
    const id = openTask(`${label} — CONTACT : ${cleanQuery}`, "outlook");
    pushStep(id, `Recherche du destinataire dans les contacts ${isGmail ? "Google" : "Outlook"}`);
    setStatus("thinking");
    try {
      // Le carnet interrogé doit être celui du service qui enverra le message.
      const r = isGmail
        ? await fetch(`${API}/google/contacts?top=10&query=${encodeURIComponent(cleanQuery)}`, { credentials: "include" })
        : await msFetch(`/microsoft/contacts?top=10&query=${encodeURIComponent(cleanQuery)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        const message = r.status === 401 || r.status === 403 || r.status === 409
          ? (isGmail
            ? "Ton compte Google doit être connecté pour chercher dans tes contacts. Dis « connecte Google »."
            : "Ton compte Outlook doit être connecté pour chercher dans tes contacts. Dis « connecte Outlook ».")
          : (d.detail || "Recherche de contact impossible.");
        failTask(id, message);
        setStatus("speaking"); setText(message); speakOut(message);
        return;
      }
      const contacts = (d.contacts || []).filter((c) => c.email);
      showOnDisplay({
        type: "contacts",
        titre: `${label} — CONTACTS : ${cleanQuery}`,
        contacts,
        onPickContact: (contact) => composeToContact(contact, forcedProvider),
      });
      if (!contacts.length) {
        failTask(id, "Contact introuvable");
        setStatus("speaking");
        const m = attempt > 0
          ? `Toujours rien pour ${cleanQuery}. Dicte-moi son adresse e-mail, ou dis « annule ».`
          : `Je n'ai pas trouvé ${cleanQuery} dans tes contacts ${isGmail ? "Google" : "Outlook"}. Redis-moi son nom autrement, ou donne-moi son adresse e-mail.`;
        setPendingEmailCompose({ step: "manual_to", query: cleanQuery, provider: forcedProvider || "", attempt });
        setText(m); speakOut(m);
        return;
      }
      if (contacts.length > 1) {
        finishTask(id, { kind: "text", texte: contacts.map((c, i) => `${i + 1}. ${c.nom} — ${c.email}`).join("\n"), legende: "Contacts · choix requis" });
        setPendingEmailCompose({ step: "choose_contact", query: cleanQuery, contacts, provider: forcedProvider || "" });
        setStatus("speaking");
        const m = `J'ai trouvé ${contacts.length} contacts pour ${cleanQuery}. Clique sur la bonne pastille, ou dis son numéro.`;
        setText(m); speakOut(m);
        return;
      }
      const contact = contacts[0];
      finishTask(id, { kind: "text", texte: `${contact.nom}\n${contact.email}`, legende: "Contact trouvé" });
      setPendingEmailCompose({ step: forcedProvider ? "body" : "choose_provider", query: cleanQuery, contact, provider: forcedProvider || "", subject: "Message envoyé par ΣIRIUS" });
      setStatus("speaking");
      const m = forcedProvider
        ? `J'ai trouvé ${contact.nom} dans tes contacts. Quelle est la teneur du message à envoyer ?`
        : `J'ai trouvé ${contact.nom} dans tes contacts. Tu veux envoyer avec Outlook ou Gmail ?`;
      setText(m); speakOut(m);
    } catch (e) {
      failTask(id, "Contacts injoignables");
      setStatus("speaking");
      const m = "Je n'arrive pas à lire tes contacts pour le moment.";
      setText(m); speakOut(m);
    }
  }, [openTask, pushStep, finishTask, failTask, speakOut, msFetch, showOnDisplay, composeToContact]);

  const launchOutlookMail = useCallback(async () => {    const id = openTask("OUTLOOK — BOÎTE DE RÉCEPTION", "outlook");
    pushStep(id, "Connexion à Microsoft Graph");
    try {
    const r = await msFetch(`/microsoft/mail?top=12`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        failTask(id, d.detail || "Lecture impossible");
        setStatus("speaking");
        if (r.status === 401 || r.status === 409) setShowConnections(true);
        const m = r.status === 401 || r.status === 409
          ? "Ton compte Outlook n'est pas connecté. Le Centre des connexions est ouvert."
          : (d.detail || "Je n'arrive pas à lire Outlook pour le moment.");
        setText(m); speakOut(m);
        return;
      }
      pushStep(id, "Analyse de la boîte de réception");
      const mails = (d.mails || []).map((m) => ({ ...m, source: "outlook" }));
      const nonLus = mails.filter((mail) => !mail.lu).length;
      const urgents = mails.filter((mail) => mail.categorie === "Critique");
      const lignes = mails.map((m) =>
        `${m.lu ? "  " : "● "}${m.recu || ""} — ${m.de}\n   ${m.sujet}\n   ${m.apercu || ""}`).join("\n\n") || "Boîte de réception vide.";
      finishTask(id, { kind: "text", texte: `NON LUS : ${nonLus}\n\n${lignes}`, legende: `Outlook · ${nonLus} non lu(s)` });
      showOnDisplay({ type: "emails", titre: "OUTLOOK — BOÎTE DE RÉCEPTION", mails });
      setStatus("speaking");
      let m;
      if (urgents.length > 0) {
        m = `Attention, ${urgents.length} email${urgents.length > 1 ? "s" : ""} urgent${urgents.length > 1 ? "s" : ""} dans Outlook. Le plus récent : ${urgents[0].sujet}, de ${urgents[0].de}.`;
      } else {
        m = nonLus > 0 ? `Tu as ${nonLus} email${nonLus > 1 ? "s" : ""} non lu${nonLus > 1 ? "s" : ""}. Cases affichées sur le display.` : "Aucun email non lu. Boîte affichée sur le display.";
      }
      setText(m); speakOut(m);
    } catch (e) { failTask(id, "Microsoft Graph injoignable"); }
  }, [openTask, pushStep, finishTask, failTask, speakOut, msFetch, showOnDisplay]);

  const launchOutlookContacts = useCallback(async (query = "") => {
    const cleanQuery = query.trim();
    const id = openTask(
      cleanQuery ? `OUTLOOK — CONTACTS : ${cleanQuery}` : "OUTLOOK — CONTACTS",
      "outlook"
    );
    pushStep(id, "Recherche dans les contacts Outlook");
    try {
      const r = await msFetch(`/microsoft/contacts?top=2000&query=${encodeURIComponent(cleanQuery)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        const message = r.status === 401 || r.status === 409
          ? "Ton compte Outlook doit être reconnecté pour autoriser l'accès aux contacts."
          : (d.detail || "Je n'arrive pas à lire tes contacts Outlook.");
        failTask(id, message);
        setStatus("speaking");
        setText(message);
        speakOut(message);
        return;
      }
      const contacts = d.contacts || [];
      // Les pastilles du display sont la vue de référence : la tâche n'en garde qu'un résumé.
      finishTask(id, {
        kind: "text",
        texte: `${contacts.length} contact(s) Outlook affiché(s) sur ΣIRIUS DISPLAY.`,
        legende: `Outlook · ${contacts.length} contact(s)`,
      });
      showOnDisplay({
        type: "contacts",
        titre: cleanQuery ? `OUTLOOK — CONTACTS : ${cleanQuery}` : "OUTLOOK — CONTACTS",
        contacts,
        onPickContact: (contact) => composeToContact(contact, "outlook"),
      });
      setStatus("speaking");
      const spoken = contacts.length
        ? `${contacts.length} contact${contacts.length > 1 ? "s" : ""} trouvé${contacts.length > 1 ? "s" : ""}${cleanQuery ? ` pour ${cleanQuery}` : ""}. Les cartes sont affichées sur le display.`
        : `Aucun contact${cleanQuery ? ` trouvé pour ${cleanQuery}` : ""}.`;
      setText(spoken);
      speakOut(spoken);
    } catch (e) {
      failTask(id, "Contacts Outlook injoignables");
      const message = "Je n'arrive pas à joindre les contacts Outlook pour le moment.";
      setStatus("speaking");
      setText(message);
      speakOut(message);
    }
  }, [openTask, pushStep, finishTask, failTask, speakOut, msFetch, showOnDisplay, composeToContact]);

  // Carnet d'adresses Google (People API) — même présentation que les contacts Outlook.
  const launchGoogleContacts = useCallback(async (query = "") => {
    const cleanQuery = query.trim();
    const id = openTask(cleanQuery ? `GMAIL — CONTACTS : ${cleanQuery}` : "GMAIL — CONTACTS", "outlook");
    pushStep(id, "Recherche dans les contacts Google");
    try {
      const r = await fetch(`${API}/google/contacts?top=2000&query=${encodeURIComponent(cleanQuery)}`, { credentials: "include" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        const message = r.status === 403
          ? "Google n'a pas accordé l'accès à tes contacts. Ajoute le champ contacts point readonly dans la console Google, puis redis « connecte Google »."
          : r.status === 401
            ? "Ton compte Google doit être connecté pour lire tes contacts. Dis « connecte Google »."
            : (d.detail || "Je n'arrive pas à lire tes contacts Google.");
        failTask(id, message);
        setStatus("speaking"); setText(message); speakOut(message);
        return;
      }
      const contacts = d.contacts || [];
      finishTask(id, {
        kind: "text",
        texte: `${contacts.length} contact(s) Google affiché(s) sur ΣIRIUS DISPLAY.`,
        legende: `Gmail · ${contacts.length} contact(s)`,
      });
      showOnDisplay({
        type: "contacts",
        titre: cleanQuery ? `GMAIL — CONTACTS : ${cleanQuery}` : "GMAIL — CONTACTS",
        contacts,
        onPickContact: (contact) => composeToContact(contact, "gmail"),
      });
      setStatus("speaking");
      const spoken = contacts.length
        ? `${contacts.length} contact${contacts.length > 1 ? "s" : ""} Google trouvé${contacts.length > 1 ? "s" : ""}${cleanQuery ? ` pour ${cleanQuery}` : ""}.`
        : `Aucun contact Google${cleanQuery ? ` trouvé pour ${cleanQuery}` : ""}.`;
      setText(spoken); speakOut(spoken);
    } catch (e) {
      failTask(id, "Contacts Google injoignables");
      const message = "Je n'arrive pas à joindre les contacts Google pour le moment.";
      setStatus("speaking"); setText(message); speakOut(message);
    }
  }, [openTask, pushStep, finishTask, failTask, speakOut, showOnDisplay, composeToContact]);

  // La conversation et le HUD partagent les mêmes sources et résultats partiels.
  const launchUnifiedSearch = useCallback(async (query) => {
    const cleanQuery = (query || "").trim();
    if (!cleanQuery) {
      setStatus("speaking");
      const m = "Que veux-tu que je cherche ?";
      setText(m); speakOut(m);
      return;
    }
    setWorkspaceSearch({ query: cleanQuery });
    setStatus("speaking");
    const message = `Je recherche ${cleanQuery}. Les résultats et les sources indisponibles apparaissent dans la fenêtre de recherche.`;
    setText(message); speakOut(message);
  }, [speakOut]);

  const launchOutlookAgenda = useCallback(async () => {
    const id = openTask("OUTLOOK — AGENDA (14 JOURS)", "outlook");
    pushStep(id, "Connexion à Microsoft Graph");
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (!tz) {
        failTask(id, "Fuseau horaire local indisponible");
        return;
      }
      const r = await msFetch(`/outlook/events?tz=${encodeURIComponent(tz)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { failTask(id, d.detail || "Lecture impossible"); return; }
      pushStep(id, "Lecture du calendrier");
      const evts = d.evenements || [];
      const lignes = evts.map((e) => `▸ ${e.debut} → ${e.fin.slice(-5)}\n   ${e.titre}${e.lieu ? `\n   Lieu : ${e.lieu}` : ""}`).join("\n\n") || "Aucun rendez-vous dans les 14 prochains jours.";
      finishTask(id, { kind: "text", texte: lignes, legende: `Outlook · ${evts.length} événement(s)` });
      setStatus("speaking");
      const m = evts.length ? `${evts.length} rendez-vous à venir. Prochain : ${evts[0].titre}, le ${evts[0].debut}. Agenda affiché.` : "Aucun rendez-vous à venir sur 14 jours.";
      setText(m); speakOut(m);
    } catch (e) { failTask(id, "Microsoft Graph injoignable"); }
  }, [openTask, pushStep, finishTask, failTask, speakOut, msFetch]);

  // ── Assistant e-mails Outlook : classement par importance, résumé quotidien, actions confirmées ──
  const askEmailSetupQuestion = useCallback(() => {
    setPendingEmailSetup(true);
    setStatus("speaking");
    const m = "Avant de commencer, dis-moi en une phrase : à quels horaires et à quelle fréquence "
      + "veux-tu être notifié (par exemple « le matin et le soir »), quels expéditeurs sont VIP pour toi, "
      + "comment veux-tu trier tes mails (importance, date, expéditeur ou catégorie), et si tu veux un "
      + "résumé court ou détaillé. Tu peux aussi juste dire « par défaut ».";
    setText(m); speakOut(m);
  }, [speakOut]);

  const applyEmailSetupAnswer = useCallback(async (text) => {
    const low = (text || "").toLowerCase();
    const frequency = /(chaque heure|chaque heures|chaque heur|toutes les heures|horaire)/.test(low) ? "horaire"
      : /(jamais|manuel|aucune notification|ne me pr[ée]viens pas)/.test(low) ? "manuel"
      : "quotidien";
    const times = [];
    if (/matin/.test(low)) times.push("08:00");
    if (/midi/.test(low)) times.push("12:00");
    if (/(soir|apr[èe]s[- ]midi)/.test(low)) times.push("18:00");
    if (!times.length) times.push("08:00");
    const defaultSort = /\bdate\b/.test(low) ? "date"
      : /exp[ée]diteur/.test(low) ? "expediteur"
      : /cat[ée]gorie/.test(low) ? "categorie"
      : /action/.test(low) ? "action"
      : "importance";
    const summaryLevel = /d[ée]taill[ée]/.test(low) ? "detaille" : "court";
    const vipMatches = [...low.matchAll(/vip\s*:?\s*([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/gi)].map((m) => m[1]);
    try {
      await msFetch(`/email/preferences`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notification_times: times, notification_frequency: frequency,
          default_sort: defaultSort, summary_level: summaryLevel,
        }),
      });
      for (const email of vipMatches) {
        await msFetch(`/email/preferences/sender-rule`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sender: email, rule: "vip" }),
        }).catch(() => {});
      }
    } catch (e) { /* préférences non enregistrées, on continue quand même avec les défauts */ }
    setPendingEmailSetup(false);
    const m = `Préférences enregistrées : notifications ${frequency}${times.length ? ` à ${times.join(" et ")}` : ""}, `
      + `tri par ${defaultSort}, résumé ${summaryLevel}${vipMatches.length ? `, ${vipMatches.length} VIP ajouté(s)` : ""}. `
      + "Voici tes e-mails.";
    setStatus("speaking"); setText(m); speakOut(m);
  }, [speakOut, msFetch]);

  const fetchEmailBriefing = useCallback(async () => {
    const id = openTask("OUTLOOK — MES E-MAILS", "outlook");
    pushStep(id, "Vérification des préférences");
    let prefs;
    try {
      const rp = await msFetch(`/email/preferences`);
      prefs = await rp.json().catch(() => ({}));
    } catch (e) {
      failTask(id, "Microsoft Graph injoignable"); setStatus("speaking");
      const m = "Je n'arrive pas à joindre le service e-mail pour le moment.";
      setText(m); speakOut(m); return;
    }
    if (!prefs.configured) {
      finishTask(id, { kind: "text", texte: "Première configuration de l'assistant e-mails en cours.", legende: "Outlook · configuration" });
      askEmailSetupQuestion();
      return;
    }
    pushStep(id, "Connexion à Microsoft Graph");
    let data;
    try {
      const r = await msFetch(`/microsoft/mail/briefing?top=25`);
      data = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (r.status === 401 || r.status === 409) {
          failTask(id, "Compte Microsoft non connecté");
          setStatus("speaking");
          const m = "Ton compte Outlook n'est pas encore connecté. Dis « connecte Outlook », authentifie-toi, puis redemande-moi tes e-mails.";
          setText(m); speakOut(m);
          return;
        }
        throw new Error(data.detail || `Microsoft Graph a répondu avec le code ${r.status}`);
      }
    } catch (e) {
      failTask(id, e.message || "Microsoft Graph injoignable");
      setStatus("speaking");
      const m = "Je n'arrive pas à joindre Microsoft Graph pour le moment.";
      setText(m); speakOut(m);
      return;
    }
    pushStep(id, "Classement par importance");

    const ordered = [
      ...data.urgences, ...data.reponses_attendues, ...data.actions, ...data.a_lire, ...data.reste,
    ];
    lastEmailBriefingRef.current = ordered;

    const SENSIBLE_RE = /confidentiel|sensible|priv[ée]|mot de passe|iban|coordonn[ée]es bancaires/i;
    const detaille = prefs.summary_level === "detaille";

    const describe = (m, n) => {
      const sensible = SENSIBLE_RE.test(`${m.sujet} ${m.apercu}`);
      let line = `${n}. [${m.categorie}] ${m.de} — ${m.sujet} (${m.recu || ""})`;
      line += `\n   Action : ${m.action_attendue}`;
      if (m.echeance) line += ` — Échéance : ${m.echeance}`;
      line += `\n   Pourquoi : ${m.raison}`;
      if (sensible) line += "\n   ⚠ Contenu sensible — dis « lis le message " + n + " » pour l'entendre.";
      else if (m.apercu) line += `\n   Aperçu : ${m.apercu}`;
      return line;
    };

    const sections = [
      ["URGENCES", data.urgences],
      ["RÉPONSES ATTENDUES", data.reponses_attendues],
      ["ACTIONS À FAIRE", data.actions],
      ["À LIRE", data.a_lire],
      ["RESTE (faible priorité)", data.reste],
    ];
    let n = 0;
    const texte = sections.map(([titre, list]) => {
      if (!list.length) return null;
      const lignes = list.map((m) => describe(m, ++n)).join("\n\n");
      return `── ${titre} (${list.length}) ──\n${lignes}`;
    }).filter(Boolean).join("\n\n") || "Aucun nouvel e-mail.";

    finishTask(id, {
      kind: "text", texte,
      legende: `Outlook · ${data.total_nouveaux} nouveau(x) sur ${data.total}`,
    });
    showOnDisplay({ type: "emails", titre: "OUTLOOK — MES E-MAILS", mails: ordered.map((m) => ({ ...m, source: "outlook" })) });

    setStatus("speaking");
    let spoken;
    if (!ordered.length) {
      spoken = "Aucun nouvel e-mail à te signaler.";
    } else if (!detaille) {
      const parts = [];
      if (data.urgences.length) parts.push(`${data.urgences.length} urgent${data.urgences.length > 1 ? "s" : ""}`);
      if (data.reponses_attendues.length) parts.push(`${data.reponses_attendues.length} en attente de réponse`);
      if (data.actions.length) parts.push(`${data.actions.length} à traiter`);
      if (data.a_lire.length) parts.push(`${data.a_lire.length} à lire`);
      if (data.reste.length) parts.push(`${data.reste.length} de faible priorité`);
      spoken = `Tu as ${data.total_nouveaux} nouveau${data.total_nouveaux > 1 ? "x" : ""} e-mail${data.total_nouveaux > 1 ? "s" : ""} : ${parts.join(", ")}. Détails dans la fenêtre.`;
    } else {
      spoken = `Tu as ${data.total_nouveaux} nouveaux e-mails. `;
      if (data.urgences.length) {
        spoken += `En urgence : ${data.urgences.map((m) => `${m.de}, ${m.sujet}`).join(" ; ")}. `;
      }
      if (data.reponses_attendues.length) {
        spoken += `Réponses attendues : ${data.reponses_attendues.map((m) => `${m.de}, ${m.sujet}`).join(" ; ")}. `;
      }
      spoken += "Le reste est détaillé dans la fenêtre.";
    }
    setText(spoken); speakOut(spoken);
  }, [openTask, pushStep, finishTask, failTask, speakOut, askEmailSetupQuestion, msFetch, showOnDisplay]);

  // Résout « le message 2 », « le premier », « le dernier » vers l'ID réel du dernier "Mes e-mails"
  const resolveEmailOrdinal = useCallback((text) => {
    const list = lastEmailBriefingRef.current || [];
    if (!list.length) return null;
    const low = (text || "").toLowerCase();
    if (/dernier/.test(low)) return list[list.length - 1];
    if (/premier/.test(low)) return list[0];
    const numWords = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };
    let idx = null;
    const digit = low.match(/\b(\d{1,2})\b/);
    if (digit) idx = parseInt(digit[1], 10);
    else {
      for (const [w, v] of Object.entries(numWords)) { if (new RegExp(`\\b${w}\\b`).test(low)) { idx = v; break; } }
    }
    if (!idx || idx < 1 || idx > list.length) return null;
    return list[idx - 1];
  }, []);

  const runEmailAction = useCallback(async (action, mail, extraText) => {
    if (!mail || !mail.id) {
      setStatus("speaking");
      const m = "Je ne sais pas à quel message tu fais référence. Redemande « mes e-mails » d'abord.";
      setText(m); speakOut(m);
      return;
    }
    setStatus("thinking");
    try {
      if (action === "read") {
        await msFetch(`/microsoft/mail/${mail.id}/read`, { method: "POST" }).catch(() => {});
        setStatus("speaking");
        const m = `${mail.de} — ${mail.sujet}. ${mail.apercu || "Aucun aperçu disponible."}`;
        setText(m); speakOut(m);
        return;
      }
      if (action === "summarize") {
        const r = await msFetch(`/microsoft/mail/${mail.id}/summary`);
        const d = await r.json().catch(() => ({}));
        setStatus("speaking");
        const m = d.resume || "Je n'ai pas pu résumer ce message.";
        setText(m); speakOut(m);
        return;
      }
      if (action === "mark_done") {
        await msFetch(`/microsoft/mail/${mail.id}/read`, { method: "POST" });
        setStatus("speaking");
        const m = `Message de ${mail.de} marqué comme traité.`;
        setText(m); speakOut(m);
        return;
      }
      if (action === "postpone") {
        setStatus("speaking");
        const m = `D'accord, je te reparlerai du message de ${mail.de} plus tard.`;
        setText(m); speakOut(m);
        return;
      }
      if (action === "ignore") {
        setStatus("speaking");
        const m = "Compris, j'ignore ce message.";
        setText(m); speakOut(m);
        return;
      }
      if (action === "archive" || action === "delete" || action === "reply") {
        const label = action === "archive" ? "archiver" : action === "delete" ? "supprimer" : "envoyer la réponse à";
        const path = action === "reply" ? `reply` : action;
        const body = action === "reply" ? { text: extraText || "", confirm: false } : { confirm: false };
        const r = await msFetch(`/microsoft/mail/${mail.id}/${path}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        const d = await r.json().catch(() => ({}));
        setPendingEmailAction({ action, id: mail.id, label: `${mail.de} — ${mail.sujet}`, text: extraText || "" });
        setStatus("speaking");
        const m = `Confirmes-tu vouloir ${label} le message de ${mail.de}, « ${mail.sujet} » ? Dis « oui » ou « non ».`;
        setText(m); speakOut(m);
        return;
      }
    } catch (e) {
      setStatus("speaking");
      const m = "Microsoft Graph injoignable pour cette action.";
      setText(m); speakOut(m);
    }
  }, [speakOut, msFetch]);

  const confirmPendingEmailAction = useCallback(async (confirmed) => {
    const pending = pendingEmailAction;
    setPendingEmailAction(null);
    if (!pending) return;
    if (!confirmed) {
      setStatus("speaking");
      const m = "Action annulée.";
      setText(m); speakOut(m);
      return;
    }
    setStatus("thinking");
    try {
      const path = pending.action === "reply" ? "reply" : pending.action;
      const body = pending.action === "reply" ? { text: pending.text, confirm: true } : { confirm: true };
      const r = await msFetch(`/microsoft/mail/${pending.id}/${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const ok = r.ok;
      setStatus("speaking");
      const verb = pending.action === "archive" ? "archivé" : pending.action === "delete" ? "supprimé" : "envoyée";
      const m = ok
        ? `C'est fait : ${pending.action === "reply" ? "la réponse a été " + verb : "le message a été " + verb}.`
        : "Microsoft Graph a refusé l'action.";
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "Microsoft Graph injoignable, action non effectuée.";
      setText(m); speakOut(m);
    }
  }, [pendingEmailAction, speakOut, msFetch]);

  const handlePendingEmailCompose = useCallback((command) => {
    const pending = pendingEmailCompose;
    if (!pending) return false;
    const low = command.toLowerCase();

    if (isVoiceNo(low) && pending.step !== "body") {
      setPendingEmailCompose(null);
      setStatus("speaking");
      const m = "D'accord, e-mail annulé.";
      setText(m); speakOut(m);
      return true;
    }

    if (pending.step === "manual_to") {
      const email = (command.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i) || [])[0];
      if (!email) {
        // Sans adresse dictée, on retente une recherche par nom plutôt que de boucler sur la question.
        const retry = command
          .replace(/^(?:cherche|essaie|plut[ôo]t|c'est)\s+/i, "")
          .replace(/^(?:[àa]|pour|au|aux)\s+/i, "")
          .replace(/[?!.]+$/, "")
          .trim();
        if ((pending.attempt || 0) < 1 && retry.length >= 2) {
          setPendingEmailCompose(null);
          startGuidedEmailCompose(retry, pending.provider || "", (pending.attempt || 0) + 1);
          return true;
        }
        const m = "Je n'ai pas reconnu l'adresse e-mail. Épelle-la ou dis « annule » pour arrêter.";
        setStatus("speaking"); setText(m); speakOut(m);
        return true;
      }
      setPendingEmailCompose({ ...pending, step: pending.provider ? "body" : "choose_provider", contact: { nom: email, email }, subject: "Message envoyé par ΣIRIUS" });
      const m = pending.provider
        ? "Adresse notée. Quelle est la teneur du message à envoyer ?"
        : "Adresse notée. Tu veux envoyer avec Outlook ou Gmail ?";
      setStatus("speaking"); setText(m); speakOut(m);
      return true;
    }

    if (pending.step === "choose_contact") {
      const idx = voiceNumberChoice(command, pending.contacts.length);
      const contact = idx >= 0 ? pending.contacts[idx] : pending.contacts.find((c) => low.includes((c.nom || "").toLowerCase()));
      if (!contact) {
        const m = "Je n'ai pas reconnu le contact choisi. Dis par exemple « le premier » ou « le deuxième ».";
        setStatus("speaking"); setText(m); speakOut(m);
        return true;
      }
      setPendingEmailCompose({ ...pending, step: pending.provider ? "body" : "choose_provider", contact, subject: "Message envoyé par ΣIRIUS" });
      const m = pending.provider
        ? `J'ai sélectionné ${contact.nom}. Quelle est la teneur du message à envoyer ?`
        : `J'ai sélectionné ${contact.nom}. Tu veux envoyer avec Outlook ou Gmail ?`;
      setStatus("speaking"); setText(m); speakOut(m);
      return true;
    }

    if (pending.step === "choose_provider") {
      const provider = detectMailProvider(command);
      if (!provider) {
        const m = "Tu veux que je l'envoie avec Outlook ou Gmail ?";
        setStatus("speaking"); setText(m); speakOut(m);
        return true;
      }
      setPendingEmailCompose({ ...pending, step: "body", provider });
      const m = `Très bien, avec ${provider === "gmail" ? "Gmail" : "Outlook"}. Quelle est la teneur du message à envoyer ?`;
      setStatus("speaking"); setText(m); speakOut(m);
      return true;
    }

    if (pending.step === "body") {
      const body = command.replace(/^(?:message|texte|corps)\s*[:\-]?\s*/i, "").trim();
      if (!body) {
        const m = "Je n'ai pas entendu le contenu du message. Dicte-moi le message à envoyer.";
        setStatus("speaking"); setText(m); speakOut(m);
        return true;
      }
      const next = { ...pending, step: "confirm", body, subject: pending.subject || "Message envoyé par ΣIRIUS" };
      setPendingEmailCompose(next);
      const dispatchSend = (draft) => {
        setPendingEmailCompose(null);
        const subject = (draft.subject || "").trim() || next.subject;
        const corps = (draft.body || "").trim() || next.body;
        if (next.provider === "gmail") sendGmail(next.contact.email, subject, corps);
        else sendOutlookEmail(next.contact.email, subject, corps);
      };
      showOnDisplay({
        type: "email_draft",
        titre: `E-MAIL — ${next.provider === "gmail" ? "GMAIL" : "OUTLOOK"}`,
        to: next.contact.email,
        nom: next.contact.nom,
        subject: next.subject,
        body,
        // Les retouches au clavier sont reportées dans l'état vocal : « oui, envoie » part du texte corrigé.
        onEdit: (draft) => setPendingEmailCompose((cur) => (cur ? { ...cur, ...draft } : cur)),
        onSend: dispatchSend,
        onCancel: () => {
          setPendingEmailCompose(null);
          const m = "D'accord, e-mail annulé.";
          setStatus("speaking"); setText(m); speakOut(m);
        },
      });
      const m = `Je vais envoyer à ${next.contact.nom} avec ${next.provider === "gmail" ? "Gmail" : "Outlook"} : ${body}. Tu peux corriger le texte à l'écran, puis dire « oui, envoie » ou cliquer sur ENVOYER.`;
      setStatus("speaking"); setText(m); speakOut(m);
      return true;
    }

    if (pending.step === "confirm") {
      if (isVoiceNo(low)) {
        setPendingEmailCompose(null);
        const m = "D'accord, e-mail annulé.";
        setStatus("speaking"); setText(m); speakOut(m);
        return true;
      }
      if (!isVoiceYes(low)) {
        const m = "Dis « oui, envoie » pour confirmer, ou « non » pour annuler.";
        setStatus("speaking"); setText(m); speakOut(m);
        return true;
      }
      setPendingEmailCompose(null);
      if (pending.provider === "gmail") {
        sendGmail(pending.contact.email, pending.subject, pending.body);
      } else {
        sendOutlookEmail(pending.contact.email, pending.subject, pending.body);
      }
      return true;
    }

    return false;
  }, [pendingEmailCompose, speakOut, showOnDisplay, sendGmail, sendOutlookEmail, startGuidedEmailCompose]);

  // Anticipation cognitive : propose le brouillon de réponse suivant de la file d'attente,
  // un par un, et attend « vas-y, envoie » / « non » avant tout envoi réel.
  const presentNextActionPlan = useCallback((queue) => {
    if (!queue || !queue.length) return;
    const [next, ...rest] = queue;
    setPendingActionPlan({ ...next, queue: rest });
    setStatus("speaking");
    const category = (next.categorie || "Important").toLowerCase();
    const m = `J'ai classé le mail de ${next.de || "cet expéditeur"}, sujet « ${next.sujet || "sans objet"} », ${category}. Voici un exemple de réponse : ${next.brouillon_reponse}. Si cela te convient, dis « vas-y, envoie » ; sinon, je l'ajuste.`;
    setText(m); speakOut(m);
  }, [speakOut]);

  const confirmPendingActionPlan = useCallback(async (confirmed) => {
    const pending = pendingActionPlan;
    if (!pending) return;
    const queue = pending.queue || [];
    setPendingActionPlan(null);
    if (!confirmed) {
      setStatus("speaking");
      const m = "D'accord, réponse non envoyée.";
      setText(m); speakOut(m);
      if (queue.length) presentNextActionPlan(queue);
      return;
    }
    setStatus("thinking");
    try {
      const r = await msFetch(`/microsoft/mail/${pending.id}/reply`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: pending.brouillon_reponse, confirm: true }),
      });
      setStatus("speaking");
      const m = r.ok ? "C'est fait, la réponse a été envoyée." : "Microsoft Graph a refusé l'envoi.";
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "Microsoft Graph injoignable, réponse non envoyée.";
      setText(m); speakOut(m);
    }
    if (queue.length) presentNextActionPlan(queue);
  }, [pendingActionPlan, presentNextActionPlan, speakOut, msFetch]);

  const setEmailSenderRule = useCallback(async (sender, rule) => {
    setStatus("thinking");
    try {
      await msFetch(`/email/preferences/sender-rule`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender, rule }),
      });
      setStatus("speaking");
      const labels = { vip: "VIP", prioritaire: "prioritaire", normal: "normal", indesirable: "indésirable" };
      const m = `D'accord, ${sender} est maintenant classé ${labels[rule] || rule}.`;
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "Je n'ai pas pu enregistrer cette préférence.";
      setText(m); speakOut(m);
    }
  }, [speakOut, msFetch]);

  const launchOutlookCreateEvent = useCallback(async (rest) => {
    const d = new Date();
    if (/apr[èe]s[- ]demain/.test(rest)) d.setDate(d.getDate() + 2);
    else if (/demain/.test(rest)) d.setDate(d.getDate() + 1);
    const hm = rest.match(/(\d{1,2})\s*h\s*(\d{2})?/);
    d.setHours(hm ? parseInt(hm[1], 10) : 9, hm && hm[2] ? parseInt(hm[2], 10) : 0, 0, 0);
    const titre = rest.replace(/apr[èe]s[- ]demain|demain|aujourd'hui/g, "")
      .replace(/(\d{1,2})\s*h\s*(\d{2})?/, "").replace(/^\s*[àa]\s+/, "").trim() || "Rendez-vous";
    const fin = new Date(d.getTime() + 3600000);
    const fmt = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}T${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}:00`;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz) {
      setStatus("speaking");
      const m = "Fuseau horaire local indisponible.";
      setText(m); speakOut(m);
      return;
    }
    setStatus("thinking");
    try {
      const r = await msFetch(`/outlook/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titre, start: fmt(d), end: fmt(fin), tz }),
      });
      const dd = await r.json().catch(() => ({}));
      setStatus("speaking");
      const m = r.ok ? `Rendez-vous créé : ${titre}, le ${fmt(d).slice(0, 10)} à ${fmt(d).slice(11, 16)}.` : (dd.detail || "Création impossible");
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      setText("Microsoft Graph injoignable"); speakOut("Microsoft Graph injoignable");
    }
  }, [speakOut, msFetch]);

  // ---- Intents Outlook (JSON strict) : lecture directe, actions sensibles confirmées ----
  const runOutlookExecute = useCallback(async (intent, parameters, actionToken) => {
    const id = openTask(`OUTLOOK — ${intent.replace("outlook.", "").toUpperCase()}`, "outlook");
    pushStep(id, "Exécution via Microsoft Graph");
    try {
      const r = await msFetch(`/outlook/intent/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent, parameters, actionToken: actionToken || null }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        failTask(id, d.detail || "Exécution impossible");
        setStatus("speaking"); setText(d.detail || "Exécution impossible"); speakOut(d.detail || "Exécution impossible");
        return;
      }
      const res = d.result || {};
      let texte = d.responseText || "";
      if (res.messages) {
        texte = (res.messages.map((m) => `${m.lu ? "  " : "● "}${m.date} — ${m.de}\n   ${m.sujet}\n   ${m.apercu}`).join("\n\n")) || "Aucun message.";
        if (res.non_lus !== undefined) texte = `NON LUS : ${res.non_lus}\n\n${texte}`;
      }
      if (res.dossiers) texte = res.dossiers.map((f) => `▸ ${f.nom} — ${f.non_lus} non lu(s) / ${f.total} message(s)`).join("\n");
      if (res.corps) texte = `DE : ${res.de}\nSUJET : ${res.sujet}\nDATE : ${res.date}\n\n${res.corps}`;
      finishTask(id, { kind: "text", texte, legende: (d.responseText || "").slice(0, 90) });
      setStatus("speaking"); setText(d.responseText); speakOut(d.responseText);
    } catch (e) { failTask(id, "Microsoft Graph injoignable"); }
  }, [openTask, pushStep, finishTask, failTask, speakOut, msFetch]);

  const launchOutlookIntent = useCallback(async (command) => {
    setStatus("thinking");
    try {
      const r = await msFetch(`/outlook/intent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: command, keys }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setStatus("speaking");
        const m = d.detail || "Commande Outlook non comprise.";
        setText(m); speakOut(m);
        return;
      }
      if (d.requiresConfirmation) {
        setOutlookChoice({ intent: d.intent, parameters: d.parameters, token: d.actionToken });
        setStatus("speaking"); setText(d.responseText); speakOut(d.responseText);
        return;
      }
      runOutlookExecute(d.intent, d.parameters, null);
    } catch (e) {
      setStatus("speaking");
      setText("Microsoft Graph injoignable"); speakOut("Microsoft Graph injoignable");
    }
  }, [keys, runOutlookExecute, speakOut, msFetch]);

  // Lance directement la requête sur le service choisi
  // Spotify connecté → VRAIE lecture via l'API (appareil actif requis, Premium pour la lecture à distance)
  const launchMusic = useCallback(async (query, source) => {
    if (source === "spotify" && spotifyRef.current && spotifyRef.current.access_token) {
      if (spotifyRequestRef.current) return;
      spotifyRequestRef.current = true;
      setStatus("thinking");
      setText(`Lancement de « ${query} » sur Spotify...`);
      try {
        const r = await fetch(`${API}/spotify/play`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...spotifyRef.current, query, device_id: playerDeviceRef.current || "" }),
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok) {
          if (d.access_token) saveSpotify({ ...spotifyRef.current, access_token: d.access_token });
          setStatus("speaking");
          const m = `Lecture de ${d.title}${d.artist ? `, de ${d.artist}` : ""}, sur Spotify.`;
          setText(m); speakOut(m);
          return;
        }
        setStatus("speaking");
        if (d.error === "no_device") {
          const m = "Aucun appareil Spotify disponible. Reconnecte ton compte Spotify pour activer mon lecteur intégré, ou ouvre l'application Spotify.";
          setText(m); speakOut(m);
          return;
        }
        if (d.error === "premium") {
          const m = "La lecture à distance nécessite Spotify Premium. J'ouvre la recherche à la place.";
          setText(m); speakOut(m);
          try { window.open("https://open.spotify.com/search/" + encodeURIComponent(query), "_blank"); } catch (e) {}
          return;
        }
        if (r.status === 401 || d.error === "scope") {
          const m = "Reconnecte ton compte Spotify (bouton en haut à droite) pour m'autoriser à lancer la lecture.";
          setText(m); speakOut(m);
          return;
        }
        if (d.error === "not_found") {
          const m = `Je n'ai trouvé aucun titre pour « ${query} » sur Spotify.`;
          setText(m); speakOut(m);
          return;
        }
      } catch (e) {} finally {
        spotifyRequestRef.current = false;
      }
      // Erreur inattendue → repli sur la recherche web
    }
    const url = source === "youtube"
      ? "https://www.youtube.com/results?search_query=" + encodeURIComponent(query)
      : "https://open.spotify.com/search/" + encodeURIComponent(query);
    try { window.open(url, "_blank"); } catch (e) {}
    setStatus("speaking");
    const msg = `Je lance « ${query} » sur ${source === "youtube" ? "YouTube" : "Spotify"}.`;
    setText(msg);
    speakOut(msg);
  }, [speakOut, saveSpotify]);

// Détermine la requête puis demande le service (sauf préférence enregistrée)
  const openMusic = useCallback((command) => {
    const rawCmd = typeof command === 'string' ? command : (command?.text || "");
    const low = rawCmd.toLowerCase();
    
    let query = "";
    if (/(d[ée]tente|relax|calme|zen|chill)/.test(low)) query = "ambiance relaxante lofi";
    else if (/(concentration|travail|focus|[ée]tudier|bosser)/.test(low)) query = "musique concentration focus lofi";
    else if (/(pluie)/.test(low)) query = "bruit de pluie pour dormir";
    else if (/(dormir|sommeil|nuit)/.test(low)) query = "musique pour dormir";
    else {
      // On retire les mots déclencheurs et on garde le reste comme recherche
      query = low
        .replace(/\b(sirius|mets[- ]?moi|mets|met|mettre|joue[r]?|lance[r]?|s'il te pla[îi]t|stp|de la|du|des|une|un|de|moi)\b/gi, " ")
        .replace(/\s+/g, " ").trim();
      if (!query || query === "musique" || query === "chanson" || query === "son" || query === "ambiance")
        query = "musique playlist tendance";
    }

    const pref = localStorage.getItem("sirius_music_source");
    if (pref === "spotify" || pref === "youtube") { launchMusic(query, pref); return; }
    
    setMusicChoice(query);
    setStatus("speaking");
    const msg = `Sur quoi je lance « ${query} » ? Spotify ou YouTube ?`;
    setText(msg);
    speakOut(msg);
  }, [launchMusic, speakOut]);

  // Connexion Spotify (popup OAuth, lecture seule)
  const connectSpotify = useCallback(async () => {
    try {
      const r = await fetch(`${API}/spotify/login`);
      const d = await r.json();
      if (!d.auth_url) throw new Error("no url");
      window.open(d.auth_url, "spotify-auth", "width=520,height=720");
      setText("Connecte-toi à Spotify dans la fenêtre qui s'ouvre...");
    } catch (e) {
      setText("Impossible de lancer la connexion Spotify pour le moment.");
    }
  }, []);

  // Réception des tokens Spotify / de la confirmation Outlook renvoyés par leur popup respective
  useEffect(() => {
    // Les popups sont des pages HTML servies par l'API (BACKEND_BASE), pas par le SPA : leur
    // window.opener.postMessage() a donc pour origine réelle celle de l'API, pas la nôtre
    // (localhost:3000 vs 127.0.0.1:8001 en dev = deux origines distinctes).
    let backendOrigin = "";
    try { backendOrigin = new URL(BACKEND_BASE).origin; } catch { /* ignore */ }
    const onMsg = (e) => {
      let allowed = e.origin === window.location.origin || e.origin === backendOrigin;
      if (!allowed) {
        // Cas Outlook : MICROSOFT_REDIRECT_URI (ex: http://localhost:8001/...) peut utiliser un
        // hôte différent de BACKEND_BASE (ex: http://127.0.0.1:8001) tout en étant le MÊME serveur
        // local — sinon ce postMessage est perdu et la connexion Outlook "réussie" côté Microsoft
        // paraît quand même avoir échoué (Sirius ne reçoit jamais la confirmation ni les jetons).
        try {
          const o = new URL(e.origin);
          const b = new URL(BACKEND_BASE);
          const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
          allowed = loopbackHosts.has(o.hostname) && loopbackHosts.has(b.hostname) && o.port === b.port;
        } catch { allowed = false; }
      }
      if (!allowed) return; // sécurité : n'accepte que notre SPA ou notre API locale
      const data = e.data;
      if (!data) return;
      if (data.type === "spotify-auth") {
        if (data.error || !data.access_token) {
          setText("La connexion Spotify a échoué. Réessayez.");
          return;
        }
        saveSpotify({ access_token: data.access_token, refresh_token: data.refresh_token });
        setStatus("speaking");
        const m = "Spotify connecté. Demandez-moi « qu'est-ce qui joue ? ».";
        setText(m); speakOut(m);
        return;
      }
      if (data.type === "microsoft-auth") {
        setStatus("speaking");
        if (data.ok && data.access_token) {
          saveMsAuth({ access_token: data.access_token, refresh_token: data.refresh_token });
        }
        const m = data.ok ? "Outlook connecté. Demandez-moi « mes e-mails »." : "La connexion Outlook a échoué. Réessayez « connecte Outlook ».";
        setText(m); speakOut(m);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [saveSpotify, saveMsAuth, speakOut]);

  // Récupère le morceau en cours sur Spotify et l'annonce
  const fetchNowPlaying = useCallback(async () => {
    const tok = spotifyRef.current;
    if (!tok || !tok.access_token) {
      setStatus("speaking");
      const m = "Connecte d'abord ton compte Spotify avec le bouton en haut à droite.";
      setText(m); speakOut(m);
      return;
    }
    setStatus("thinking");
    setText("Je vérifie ce qui joue sur Spotify...");
    try {
      const resp = await fetch(`${API}/spotify/current`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tok),
      });
      if (resp.status === 401) {
        saveSpotify(null);
        setStatus("speaking");
        const m = "Ta session Spotify a expiré. Reconnecte-toi.";
        setText(m); speakOut(m);
        return;
      }
      const d = await resp.json();
      if (d.access_token) saveSpotify({ ...tok, access_token: d.access_token });
      setStatus("speaking");
      if (!d.title) {
        setNowPlaying(null);
        const m = "Rien ne joue sur Spotify en ce moment.";
        setText(m); speakOut(m);
        return;
      }
      setNowPlaying({ title: d.title, artist: d.artist, image: d.image, playing: d.playing, progress_ms: d.progress_ms, duration_ms: d.duration_ms });
      showCard({ type: "spotify", title: d.title, artist: d.artist, album: d.album, image: d.image, playing: d.playing });
      const m = `${d.playing ? "En écoute" : "En pause"} : ${d.title}, de ${d.artist}.`;
      setText(m); speakOut(m);
    } catch (e) {
      setStatus("speaking");
      const m = "Je n'arrive pas à joindre Spotify pour le moment.";
      setText(m); speakOut(m);
    }
  }, [saveSpotify, speakOut, showCard]);

  // Mise à jour silencieuse du bandeau « En écoute » (sans parler)
  const refreshNowPlayingBanner = useCallback(async () => {
    const tok = spotifyRef.current;
    if (!tok || !tok.access_token) return;
    try {
      const resp = await fetch(`${API}/spotify/current`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tok),
      });
      if (resp.status === 401) { saveSpotify(null); setNowPlaying(null); return; }
      const d = await resp.json();
      if (d.access_token) saveSpotify({ ...tok, access_token: d.access_token });
      if (d.title) setNowPlaying({ title: d.title, artist: d.artist, image: d.image, playing: d.playing, progress_ms: d.progress_ms, duration_ms: d.duration_ms });
      else setNowPlaying(null);
    } catch (e) {}
  }, [saveSpotify]);

  // Sondage périodique du morceau en cours quand Spotify est connecté
  useEffect(() => {
    if (!spotify || !spotify.access_token) { setNowPlaying(null); return; }
    refreshNowPlayingBanner();
    const id = setInterval(refreshNowPlayingBanner, 10000);
    return () => clearInterval(id);
  }, [spotify, refreshNowPlayingBanner]);

  // Lecteur Spotify intégré : le HUD devient un appareil Spotify Connect « ΣIRIUS HUD »
  // (Web Playback SDK — nécessite Spotify Premium ; sans Premium, repli sur les appareils externes)
  useEffect(() => {
    const refreshTok = spotify && spotify.refresh_token;
    if (!refreshTok) return;
    let player = null;
    let cancelled = false;
    const init = () => {
      if (cancelled || playerDeviceRef.current) return;
      try {
        player = new window.Spotify.Player({
          name: "ΣIRIUS HUD",
          volume: 0.8,
          getOAuthToken: async (cb) => {
            try {
              const r = await fetch(`${API}/spotify/refresh`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ refresh_token: spotifyRef.current && spotifyRef.current.refresh_token }),
              });
              const d = await r.json();
              if (d.access_token) {
                saveSpotify({ ...spotifyRef.current, access_token: d.access_token });
                cb(d.access_token);
              }
            } catch (e) {}
          },
        });
        player.addListener("ready", ({ device_id }) => { playerDeviceRef.current = device_id; });
        player.addListener("not_ready", () => { playerDeviceRef.current = null; });
        player.addListener("account_error", () => { playerDeviceRef.current = null; }); // pas de Premium
        player.addListener("initialization_error", () => {});
        player.addListener("authentication_error", () => {});
        player.connect();
      } catch (e) {}
    };
    if (window.Spotify && window.Spotify.Player) init();
    else {
      window.onSpotifyWebPlaybackSDKReady = init;
      if (!document.getElementById("spotify-sdk")) {
        const s = document.createElement("script");
        s.id = "spotify-sdk";
        s.src = "https://sdk.scdn.co/spotify-player.js";
        s.async = true;
        document.body.appendChild(s);
      }
    }
    return () => {
      cancelled = true;
      if (player) { try { player.disconnect(); } catch (e) {} }
      playerDeviceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotify && spotify.refresh_token, saveSpotify]);

  // Ouverture / restauration vocale d'un module (« ouvre la bourse », « affiche thémis »)
  const moduleItemsRef = useRef([]);
  const openModuleByName = useCallback((raw) => {
    const item = executeModuleOpen(
      raw,
      moduleItemsRef.current,
      MODULE_ALIASES,
      document.querySelectorAll(".holo-dock-pill"),
      (module) => {
        if (module.id === "display") { pinDisplay(); setDisplayOpen(true); }
        else if (module.id === "vision") setShowVision(true);
        else if (module.id === "haccp" && /\bduerp\b|document unique|risques professionnels/i.test(raw)) {
          setHaccpSource({ kind: "duerp" });
          setHaccp({ sujet: "", auto: false });
        }
        else if (module.id === "haccp" && /personnel|formation|incendie|[ée]vacuation|v[ée]rification/i.test(raw)) {
          setHaccpSource({ kind: "safety" });
          setHaccp({ sujet: "", auto: false });
        }
        else module.run();
      },
    );
    if (!item) return false;
    setShowModulesMenu(false);
    setShowCmdPalette(false);

    // Les modules ont leur propre fenêtre ; ΣIRIUS Display reste réservé aux réponses.
    const msg = item.id === "cartographie"
      ? "J'ouvre la cartographie des événements OSIRIS autour de ΣIRIUS."
      : item.id === "display"
        ? "J'ouvre ΣIRIUS Display."
        : `J'ouvre le module ${moduleDisplayName(item)}.`;
    setText(msg);
    speakOut(msg);
    return true;
  }, [speakOut, pinDisplay]);

  const reportModuleOpenFailure = useCallback(() => {
    const message = "Je n'ai pas identifié de module à ouvrir sur cet appareil. Voici la liste des modules disponibles.";
    setShowModulesMenu(true);
    setStatus("speaking");
    setText(message);
    speakOut(message);
  }, [speakOut]);

  // Actions ponctuelles (rechargement, capture, caméra) : jamais ouvertes dans une cascade.
  const CASCADE_SKIP = useMemo(() => new Set(["reload", "capture-interface", "capture-region", "open-capture-folder", "vision", "install", "packager"]), []);

  const cancelCascadeRef = useRef(() => {});
  useEffect(() => () => cancelCascadeRef.current(), []);

  // Ouverture en cascade : les fenêtres se déploient une à une pour rester lisibles.
  const openModulesCascade = useCallback((rawFilter = "") => {
    const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const filter = norm(rawFilter).trim();
    const items = (moduleItemsRef.current || []).filter((it) => {
      if (CASCADE_SKIP.has(it.id)) return false;
      if (!filter) return true;
      return norm(`${it.label} ${it.id} ${it.group}`).includes(filter);
    });
    if (!items.length) return false;
    cancelCascadeRef.current();
    cancelCascadeRef.current = startModuleCascade(items);
    const msg = `J'ouvre ${items.length} modules en cascade.`;
    setText(msg);
    speakOut(msg);
    return true;
  }, [speakOut, CASCADE_SKIP]);

// Compréhension naturelle : commandes simples en local, Groq réservé aux intents ambigus.
  const resolveIntent = useCallback(async (command) => {
    if (!command || isBusy.current) return;
    const sessionSignal = renderVoiceSignal;
    if (sessionSignal.aborted) return;
    setVoicePhase("thinking");
    setStatus("thinking");
    isBusy.current = true;
    const normalized = command.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const localIntent = (() => {
      if (isWorkBriefingCommand(command)) return { action: "daily_briefing", say: "Je prépare ton briefing de travail." };
      if (/\b(?:silence|tais[- ]toi|arrete\s+(?:de\s+)?(?:parler|lire|lecture))\b/.test(normalized)) return { action: "stop_reading" };
      if (/\b(?:range|reduis|minimise)\b.*\b(?:tout|fenetres?|modules?)\b/.test(normalized)) return { action: "minimize_all" };
      if (/\b(?:coupe|arrete)\b.*\b(?:musique|ambiance)\b/.test(normalized)) return { action: "stop_music" };
      if (/\b(?:relance|reprends|remets|lance)\b.*\b(?:musique|ambiance)\b/.test(normalized)) return { action: "play_music" };
      if (/\b(?:ouvre|affiche|lance)\b.*\bspotify\b/.test(normalized)) return { action: "spotify", say: "J'ouvre le lecteur Spotify." };
      return null;
    })();

    const maybeUiCommand = /\b(?:ouvre|ouvrir|affiche|afficher|lance|lancer|ferme|fermer|reduit|reduis|minimise|range|connecte|deconnecte|arrete|coupe|relance|active|desactive)\b/.test(normalized);

    try {
      if (isOperationalCommand(command)) {
        await cloudAnswer(command, { signal: sessionSignal });
        return;
      }
      if (localIntent && executeIntent(localIntent)) {
        setMetrics((m) => ({ ...m, nlu: { intent: `local · ${localIntent.action}`, count: m.nlu.count } }));
        return;
      }

      if (!maybeUiCommand) {
        await cloudAnswer(command, { signal: sessionSignal });
        return;
      }

      const intentResponse = await requestAssistantIntent(command, { signal: sessionSignal });
      const d = intentResponse.data;
      if (sessionSignal.aborted) return;

      if (intentResponse.ok && d && d.action && d.action !== "none" && executeIntent(d)) {
        setMetrics((m) => ({ ...m, nlu: { intent: `groq · ${d.action}`, count: m.nlu.count } }));
        return;
      }

      await cloudAnswer(command, { signal: sessionSignal });

    } catch (e) {
      if (sessionSignal.aborted) return;
      if (isAbortError(e)) {
        await cloudAnswer(command, { signal: sessionSignal });
        return;
      }
      console.error("[ΣIRIUS NLU] Erreur intent :", e);
      await cloudAnswer(command, { signal: sessionSignal });
    } finally {
      // ⚡ SECURITE ABSOLUE : Débloque le réacteur et ferme le flou visuel dans 100% des cas
      if (sessionSignal === voiceSessionRef.current.signal && !sessionSignal.aborted) {
        isBusy.current = false;
        if (!speakingRef.current) { setStatus("idle"); setVoicePhase("idle"); }
      }
    }
  }, [executeIntent, cloudAnswer, renderVoiceSignal]);

  // Confirmation vocale générale : après « ouvre / ferme / affiche… », si Sirius n'a rien dit,
  // il lit le court message de résultat affiché (les fenêtres sont annoncées par l'observateur).
  const actionWatchRef = useRef(0);
  const lastActionCommandRef = useRef({ command: "", at: 0 });
  const watchActionConfirmation = useCallback((command) => {
    lastActionCommandRef.current = { command, at: Date.now() };
    if (!isWindowCommand(command) || localStorage.getItem("sirius_action_confirm") === "off") return;
    const spokenNow = () => (typeof spokenCount === "function" ? spokenCount() : 0);
    const id = ++actionWatchRef.current;
    const before = snapshotWindows();
    const spokenBefore = spokenNow();
    const textBefore = textRef.current;
    const check = (attempt) => {
      if (id !== actionWatchRef.current || voiceSessionRef.current.stopped) return;
      if (spokenNow() !== spokenBefore) return; // Sirius a déjà répondu : pas de doublon
      if (isBusy.current) {
        if (attempt < 12) setTimeout(() => check(attempt + 1), 700);
        return;
      }
      if (windowChangeConfirmation(command, before, snapshotWindows())) return;
      if (attempt < 2) { setTimeout(() => check(attempt + 1), 700); return; } // modules chargés à la demande
      const shown = shortStatusToSpeak(textRef.current, textBefore, command);
      if (shown) speakOut(shown);
    };
    setTimeout(() => check(0), 900);
  }, [speakOut]);

  // Annonce proactive : toute fenêtre ouverte ou fermée (voix, doigt, souris) est confirmée à voix haute,
  // sauf si Sirius vient de parler (sa propre réponse fait déjà office de confirmation).
  useEffect(() => {
    if (booting) return undefined;
    return observeWindowChanges((previous, next) => {
      if (localStorage.getItem("sirius_action_confirm") === "off") return;
      if (voiceSessionRef.current.stopped || speakingRef.current || isBusy.current) return;
      const spokeAt = typeof lastSpokenAt === "function" ? lastSpokenAt() : 0;
      if (Date.now() - spokeAt < 3000) return;
      const recent = lastActionCommandRef.current;
      const command = Date.now() - recent.at < 6000 ? recent.command : "";
      const msg = windowChangeConfirmation(command, previous, next);
      if (msg) speakOut(msg, { quick: true });
    });
  }, [booting, speakOut]);

  // Dialogues historiques en cours : leur réponse (« oui », un nom de produit…) reste traitée localement.
  const legacyDialogRef = useRef(false);
  legacyDialogRef.current = Boolean(
    archiveChoice || outlookChoice || musicChoice || pendingEmailCompose || pendingEmailSetup || pendingEmailAction || pendingActionPlan,
  );
  const miseEnPlaceRef = useRef({ names: [], at: 0, loading: false });
  const routeContext = useCallback(() => {
    const cache = miseEnPlaceRef.current;
    if (!cache.loading && Date.now() - cache.at > 10 * 60 * 1000) {
      cache.loading = true;
      loadVoiceLabelContext()
        .then((loaded) => { miseEnPlaceRef.current = { names: loaded?.names || [], at: Date.now(), loading: false }; })
        .catch(() => { miseEnPlaceRef.current = { ...miseEnPlaceRef.current, at: Date.now(), loading: false }; });
    }
    const display = window.__siriusDisplayFile;
    return {
      ...(cache.names.length ? { mise_en_place: cache.names } : {}),
      ...(display?.name ? { display_file: String(display.name).slice(0, 160) } : {}),
      ...(dlcLabelPendingRef.current ? { pending: "haccp.PRINT_DLC produit" } : {}),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris",
      platform: window.Capacitor?.isNativePlatform?.() ? "android" : window.siriusNative ? "electron" : "web",
    };
  }, []);
  const dispatcherRef = useRef(null);
  if (!dispatcherRef.current) dispatcherRef.current = createCommandDispatcher(() => routeHandlersRef.current);

  // Porte HERMES : confirmation en attente → réflexes locaux → routeur IA → dispatcher.
  // Retourne false quand la grammaire historique doit traiter la phrase (dialogue en cours).
  const routeThroughHermes = useCallback((command) => {
    const speak = (message) => { setText(message); setStatus("speaking"); speakOut(message); };
    const confirmation = pendingRouteConfirmRef.current;
    if (confirmation) {
      pendingRouteConfirmRef.current = null;
      const answer = command.toLowerCase();
      const trace = { command_id: confirmation.commandId, route: confirmation.route, source: "confirmation" };
      if (isVoiceNo(answer)) {
        logCommand({ ...trace, status: "cancelled", text: command });
        speak("Annulé, rien n'a été fait.");
        return true;
      }
      if (isVoiceYes(answer)) {
        Promise.resolve()
          .then(confirmation.run)
          .then((status) => logCommand({ ...trace, status: typeof status === "string" ? status : "accepted" }))
          .catch((failure) => {
            logCommand({ ...trace, status: "failed", detail: failure?.message });
            speak("L'action confirmée a échoué. Rien d'autre n'a été tenté.");
          });
        return true;
      }
      // Autre phrase : la confirmation expire sans rien exécuter, la nouvelle demande est routée.
      logCommand({ ...trace, status: "cancelled", detail: "confirmation abandonnée" });
    }

    const legacyDialog = legacyDialogRef.current || Boolean(
      chronosConfirmationRef.current || workPreviewPendingRef.current || dlcLabelPendingRef.current
      || haccpActivityPendingRef.current || lastBulletinRef.current?.focused,
    );
    const reflex = detectReflex(command);
    if (reflex && !(reflex === "cancel" && legacyDialog)) {
      const commandId = newCommandId();
      if (reflex === "stop") {
        cancelSpeech();
        setStatus("idle");
        setText("D'accord, je me tais.");
      } else if (reflex === "cancel") {
        speak("Annulé.");
      } else {
        const decision = reprintDecision(lastLabelPrintRef.current);
        showOnDisplay({ type: "message", titre: "ÉTIQUETTES DLC", contenu: decision.message });
        speak(decision.message);
      }
      logCommand({ command_id: commandId, status: reflex === "stop" ? "succeeded" : "cancelled", text: command, source: `reflex.${reflex}` });
      return true;
    }
    if (legacyDialog) return false;

    const signal = renderVoiceSignal;
    const commandId = newCommandId();
    const fallback = (detail) => {
      if (signal.aborted || voiceSessionRef.current.stopped) return;
      logCommand({ command_id: commandId, status: "failed", text: command, source: "hermes", detail: `secours hors ligne : ${detail}` });
      processCommandRef.current?.(command, true, { offline: true });
    };
    setVoicePhase("thinking");
    setStatus("thinking");
    logCommand({ command_id: commandId, status: "received", text: command, source: "client" });
    requestCommandRoute(command, { commandId, context: routeContext(), signal })
      .then(async (response) => {
        if (signal.aborted || voiceSessionRef.current.stopped) return;
        const route = response?.ok ? extractRoute(response.data) : null;
        if (!route) { fallback(response?.ok ? "route invalide" : `HTTP ${response?.status}`); return; }
        const outcome = await dispatcherRef.current.dispatch(route, { commandId, text: command });
        if (outcome.status === "unhandled") fallback(outcome.detail || "route non gérée");
        else if (outcome.thrown) speak(`Commande non exécutée : ${outcome.detail}`);
      })
      .catch((failure) => { if (!isAbortError(failure)) fallback(failure?.message || "routeur injoignable"); });
    return true;
  }, [renderVoiceSignal, speakOut, showOnDisplay, routeContext]);

  const processCommand = useCallback((command, sessionReady = false, options = {}) => {
    if (!command) return;
    if (!sessionReady) {
      voiceSessionRef.current.stop();
      voiceSessionRef.current.resume();
      cancelSpeech();
      clearTimeout(window._siriusTTSTimer);
      clearTimeout(autoListenTimerRef.current);
      stopCaptureRef.current();
      stopInterruptListenerRef.current();
      cancelCascadeRef.current();
      voiceSeriesPendingRef.current = false;
      speakingRef.current = false;
      isBusy.current = false;
      setResumedCommand(command);
      refreshVoiceSession((revision) => revision + 1);
      return;
    }
    if (renderVoiceSignal.aborted) return;
    setVoiceMessage("");
    const portrait = portraitCommand(command);
    if (portrait) {
      setVoicePhase("idle");
      setStatus("idle");
      if (portrait.remote) {
        if (portraitOwner) setPortraitShareUser(portrait.visible ? portraitOwner : "");
        else setVoiceMessage("Activez l’écran déporté depuis le HUD sur le PC connecté.");
      } else if (portrait.visible) {
        setShowAvatar(true);
      } else {
        closeAvatar();
      }
      return;
    }
    watchActionConfirmation(command);
    if (!options.offline && !options.labelsRouted && routeThroughHermes(command)) return;
    let enrichedCommand = command;
    const low = command.toLowerCase();
    const closeCommand = low.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    const agendaReply = chronosConfirmation(command, chronosConfirmationRef.current);
    if (agendaReply) {
      chronosConfirmationRef.current = null;
      workPreviewPendingRef.current = false;
      void resolveIntent(agendaReply);
      return;
    }
    chronosConfirmationRef.current = null;
    const previewReply = workPreviewFollowup(command, workPreviewPendingRef.current);
    workPreviewPendingRef.current = false;
    if (previewReply) {
      void resolveIntent(previewReply);
      return;
    }
    // Étiquettes DLC à la voix : le routeur LLM reconnaît « il me faut deux étiquettes sauce tomate ».
    const pendingLabels = dlcLabelPendingRef.current;
    dlcLabelPendingRef.current = null;
    if (!options.labelsRouted && (pendingLabels || mentionsLabel(command))) {
      releaseBulletinFocus(lastBulletinRef.current);
      setText("Étiquette DLC : analyse de la demande…");
      setStatus("thinking");
      handleVoiceLabelCommand(command, { pending: pendingLabels })
        .catch((failure) => ({ message: `Étiquette non confirmée : ${failure.message}` }))
        .then((outcome) => {
          if (voiceSessionRef.current.stopped) return;
          if (!outcome) {
            processCommandRef.current?.(command, true, { ...options, labelsRouted: true });
            return;
          }
          if (outcome.lastPrint) lastLabelPrintRef.current = outcome.lastPrint;
          if (outcome.needsProduct) dlcLabelPendingRef.current = { count: outcome.count };
          showOnDisplay({ type: "message", titre: "ÉTIQUETTES DLC", contenu: outcome.message });
          setText(outcome.message);
          setStatus("speaking");
          speakOut(outcome.message);
        });
      return;
    }
    if (isOperationalCommand(command) && !isNamedModuleOpenRequest(command, moduleItemsRef.current, MODULE_ALIASES)) {
      releaseBulletinFocus(lastBulletinRef.current);
      void resolveIntent(command);
      return;
    }
    if (/(?:qu.est.ce qui ne va pas|qu.est.ce qui va pas|pourquoi|explique|erreurs?|problemes?).*(?:presentation|demarrage)|(?:presentation|demarrage).*(?:erreurs?|problemes?|ne va pas)|^qu.est.ce qui ne va pas[ ?.!]*$/.test(closeCommand)) {
      const message = explainStartupDiagnostic(window.__siriusStartupDiagnostic);
      showOnDisplay({ type: "message", titre: "CONTRÔLES DU DÉMARRAGE", contenu: message });
      speakOut(message);
      return;
    }
    if (/^(?:sirius[, ]*)?(?:ferme|fermer|fermez)(?:[- ]moi)?(?:\s+(?:(?:la|le|cette|ce)\s+)?(?:fenetre|module)(?:\s+(?:ouverte?|actif|active|actuel|actuelle|au premier plan))?)?[.!?]*$/.test(closeCommand)) {
      cancelCascadeRef.current();
      const name = closeForegroundWindow();
      const message = name ? `Je ferme ${name}.` : "Aucune fenêtre ouverte à fermer.";
      setText(message);
      setStatus("speaking");
      speakOut(message, { quick: true });
      return;
    }

    if (isWorkBriefingCommand(command) && runBriefingRef.current) {
      releaseBulletinFocus(lastBulletinRef.current);
      if (isResumeWorkCommand(command)) setShowWorkDossiers(true);
      setMetrics((m) => ({
        ...m,
        nlu: { intent: "briefing · travail", count: m.nlu.count + 1 },
        ctx: { exchanges: m.ctx.exchanges + 1 },
      }));
      void runBriefingRef.current();
      return;
    }

    const newsScope = newsBulletinScope(command);
    if (newsScope) {
      releaseBulletinFocus(lastBulletinRef.current);
      void launchNewsBulletin(newsScope);
      return;
    }

    const followUp = bulletinFollowUp(command, lastBulletinRef.current);
    if (followUp?.restartScope) {
      void launchNewsBulletin(followUp.restartScope);
      return;
    }
    if (followUp?.resumeAt !== undefined || followUp?.navigateAt !== undefined) {
      void speakBulletin(lastBulletinRef.current, followUp.navigateAt ?? followUp.resumeAt);
      return;
    }
    if (followUp?.analysis) {
      lastBulletinRef.current.focused = false;
      void answerBulletinQuestion(followUp.analysis);
      return;
    }
    if (followUp) {
      setText(followUp.text);
      setStatus("speaking");
      speakOut(followUp.text);
      return;
    }
    releaseBulletinFocus(lastBulletinRef.current);

    if (isDisplayReadCommand(command)) {
      void readOwnDisplay();
      return;
    }

    // « Sirius, lis Zeus Cortex » : lecture à voix haute d'une fenêtre ouverte
    const readTarget = parseReadPanelCommand(command);
    if (readTarget !== null && readPanelAloud(readTarget)) {
      setStatus("idle");
      setText(readTarget ? `Lecture de « ${readTarget} ».` : "Lecture de la fenêtre.");
      return;
    }

    const asksBriefingDetail = /(?:plus de d[ée]tails|pr[ée]cisions?|d[ée]veloppe|explique|qu'est[- ]ce qui s'est pass[ée]|que sait[- ]on|parle[- ]moi davantage|approfondis)/.test(low)
      && /(?:incident|[ée]v[ée]nement|actualit[ée]|info|cette|ce sujet|ce point|paris|ukraine|guerre|march[ée]|m[ée]t[ée]o)/.test(low);
    if (asksBriefingDetail) {
      try {
        const rawBriefingContext = localStorage.getItem("sirius_last_briefing_context");
        let briefingContext = localStorage.getItem("sirius_last_briefing") === todayStr() ? rawBriefingContext : "";
        if (rawBriefingContext?.startsWith("{")) {
          const parsed = JSON.parse(rawBriefingContext);
          briefingContext = parsed?.saved_at && Date.now() - parsed.saved_at <= BRIEFING_CONTEXT_TTL_MS ? parsed.text : "";
        }
        if (briefingContext) {
          enrichedCommand = `${command}\n\nCONTEXTE DU DERNIER BRIEFING :\n${briefingContext}\n\nIdentifie le sujet demandé dans ce contexte. Donne les précisions utiles et, si l'information est évolutive, vérifie-la avec une recherche web récente.`;
        }
      } catch (_) {}
    }

    // Mode contextuel adaptatif : suivi du rythme d'activité
    cmdTimesRef.current = [...cmdTimesRef.current.filter((t) => Date.now() - t < 120000), Date.now()];

    // Suivi analytique : intention détectée + compteur d'échanges
    const mark = (intent) => {
      setMetrics((m) => ({
        ...m,
        nlu: { intent, count: m.nlu.count + 1 },
        ctx: { exchanges: m.ctx.exchanges + 1 },
      }));
    };

    if (pendingEmailCompose && handlePendingEmailCompose(command)) {
      mark("email · composition guidée");
      return;
    }

    // Assistant e-mails : réponse à la question de préférences posée une seule fois
    if (pendingEmailSetup) {
      mark("email · préférences");
      applyEmailSetupAnswer(command).then(() => fetchEmailBriefing());
      return;
    }

    // Assistant e-mails : confirmation d'une action sensible (archiver/supprimer/répondre)
    if (pendingEmailAction) {
      if (/\b(oui|ouais|vas[- ]y|envoie|envoi|ok|d'accord|confirme|je confirme|bien s[ûu]r)\b/.test(low)) {
        mark("email · confirmation");
        confirmPendingEmailAction(true);
        return;
      }
      if (/\b(non|annule|laisse|pas maintenant|surtout pas)\b/.test(low)) {
        mark("email · annulation");
        confirmPendingEmailAction(false);
        return;
      }
    }

    // Anticipation cognitive : confirmation d'un brouillon de réponse proposé proactivement
    if (pendingActionPlan) {
      if (/\b(oui|ouais|vas[- ]y|envoie|envoi|ok|d'accord|confirme|je confirme|bien s[ûu]r)\b/.test(low)) {
        mark("plan d'action · confirmation");
        confirmPendingActionPlan(true);
        return;
      }
      if (/\b(non|annule|laisse|pas maintenant|surtout pas)\b/.test(low)) {
        mark("plan d'action · refus");
        confirmPendingActionPlan(false);
        return;
      }
    }

    // Assistant e-mails Outlook (classement, résumé quotidien, actions) — commande exacte du
    // cahier des charges : traité en priorité, avant tout autre routage.
    if (/^\s*mes\s+e[- ]?mails?\s*[?!.]*\s*$/.test(low) || /r[ée]sume?\s+mes\s+e[- ]?mails?/.test(low)) {
      mark("email · mes e-mails"); fetchEmailBriefing(); return;
    }
    const emailOrdinalRe = /\b(?:message|mail|e-?mail|courriel)\s+((?:\d{1,2}|premier|dernier|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix))\b/;
    const ordinalMatch = low.match(emailOrdinalRe);
    if (ordinalMatch && /\b(lis|r[ée]sume?|archive|supprime|efface|marque|reporte|ignore|r[ée]ponds?|r[ée]pond)\b/.test(low)) {
      const mail = resolveEmailOrdinal(ordinalMatch[1]);
      if (/r[ée]sume?/.test(low)) { mark("email · résumé"); runEmailAction("summarize", mail); return; }
      if (/\blis\b/.test(low)) { mark("email · lecture"); runEmailAction("read", mail); return; }
      if (/archive/.test(low)) { mark("email · archive"); runEmailAction("archive", mail); return; }
      if (/(supprime|efface)/.test(low)) { mark("email · suppression"); runEmailAction("delete", mail); return; }
      if (/marque/.test(low)) { mark("email · traité"); runEmailAction("mark_done", mail); return; }
      if (/reporte/.test(low)) { mark("email · report"); runEmailAction("postpone", mail); return; }
      if (/ignore/.test(low)) { mark("email · ignore"); runEmailAction("ignore", mail); return; }
      const replyM = command.match(/r[ée]ponds?(?:\s+au\s+\S+\s+\S+)?\s*[:,]?\s*(.+)/i);
      if (/r[ée]ponds?/.test(low)) { mark("email · réponse"); runEmailAction("reply", mail, replyM ? replyM[1].trim() : ""); return; }
    }
    const senderRuleM = low.match(/classe\s+(?:l['’]exp[ée]diteur\s+)?([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})\s+(?:comme\s+)?(vip|prioritaire|normal|ind[ée]sirable)/);
    if (senderRuleM) {
      mark("email · classement expéditeur");
      setEmailSenderRule(senderRuleM[1], senderRuleM[2].replace("é", "e"));
      return;
    }

    // Musique d'ambiance (moteur procédural local) : traité ICI en priorité, AVANT l'intent
    // Groq, car « musique d'ambiance » contient le mot « musique » et serait sinon intercepté
    // par la détection média/Spotify côté serveur (qui ouvrirait le mauvais panneau).
    if (/(coupe|arr[êe]te|stoppe?|[ée]teins|enl[èe]ve).{0,12}(musique|ambiance|fond sonore)/.test(low)) {
      mark("ambiance off");
      if (ambientRef.current) ambientRef.current.pause();
      const m = "Musique d'ambiance coupée.";
      setStatus("speaking"); setText(m); speakOut(m);
      return;
    }
    if (/(remets?|relance|reprends?|rallume|r[ée]active).{0,12}(musique|ambiance|fond sonore)/.test(low)) {
      mark("ambiance on");
      if (ambientRef.current) ambientRef.current.play().catch(() => {});
      const m = "Musique d'ambiance relancée.";
      setStatus("speaking"); setText(m); speakOut(m);
      return;
    }
    if (/(mets?|joue|passe|lance|active|remets?).{0,24}(chant\s+)?gr[ée]gorien/.test(low) ||
        /(mets?|joue|passe|lance|active|remets?).{0,20}(musique|ambiance)\s+[ée]pique/.test(low) ||
        /(mets?|joue|passe|lance|active|remets?).{0,20}(ambiance|musique d'ambiance).{0,12}(normale|habituelle|[ée]pique)/.test(low)) {
      mark("ambiance · piste");
      const choice = /gr[ée]gorien/.test(low) ? "gregorien" : "epique";
      localStorage.setItem("sirius_ambient_track", choice);
      if (ambientRef.current) { try { ambientRef.current.pause(); ambientRef.current.src = ""; } catch (e) {} }
      const na = new AmbientEngine(choice);
      const sv = parseFloat(localStorage.getItem("sirius_ambient_volume") || "0.12");
      na.volume = isNaN(sv) ? 0.12 : sv;
      na.play().catch(() => {});
      ambientRef.current = na;
      window.__siriusAmbient = na;
      const m = choice === "gregorien" ? "Chant grégorien en ambiance." : "Thème ΣIRIUS en ambiance.";
      setStatus("speaking"); setText(m); speakOut(m);
      return;
    }
    const ambVolPct = low.match(/(?:musique|ambiance|fond sonore).{0,24}?(\d{1,3})\s*(?:%|pour ?cent)/) ||
                      low.match(/volume.{0,18}(?:musique|ambiance).{0,14}?(\d{1,3})/);
    if (ambVolPct ||
        /(baisse|diminue|r[ée]duis|monte|augmente).{0,18}(la |le |du |de la )?(musique|ambiance|fond sonore)/.test(low) ||
        /(musique|ambiance|fond sonore).{0,14}(plus fort|moins fort|[àa] fond)/.test(low)) {
      mark("ambiance · volume");
      const stored = parseFloat(localStorage.getItem("sirius_ambient_volume") || "0.12");
      const cur = ambientRef.current ? ambientRef.current.volume : (isNaN(stored) ? 0.12 : stored);
      let nv;
      if (ambVolPct) nv = Math.min(100, Math.max(0, parseInt(ambVolPct[1], 10))) / 100;
      else if (/[àa] fond/.test(low)) nv = 1;
      else if (/(baisse|diminue|r[ée]duis|moins fort)/.test(low)) nv = Math.max(0.02, cur - 0.08);
      else nv = Math.min(1, cur + 0.12);
      nv = Math.round(nv * 100) / 100;
      localStorage.setItem("sirius_ambient_volume", String(nv));
      if (ambientRef.current) ambientRef.current.volume = nv;
      const m = `Volume de l'ambiance réglé à ${Math.round(nv * 100)} pour cent.`;
      setStatus("speaking"); setText(m); speakOut(m);
      return;
    }

    const unifiedSearchM = low.match(/(?:cherche|recherche|trouve)\w*(?:[- ]moi)?\s+(?:tout\s+sur|partout)\s+(.+)/);
    if (unifiedSearchM) {
      mark("recherche · unifiée");
      launchUnifiedSearch(unifiedSearchM[1].replace(/[?!.]+$/, "").trim());
      return;
    }

    const gmailSendM = low.match(/envoie (?:un )?(?:e-?mail|mail|courriel|message)\s+gmail\s+[àa]\s+(\S+@\S+)(?:\s*(?:,|:)?\s*(?:objet|sujet)\s*[:\-]?\s*(.+?))?(?:\s*(?:,|:)?\s*(?:message|corps|texte)\s*[:\-]?\s*(.+))?$/);
    if (gmailSendM) {
      mark("gmail · envoi");
      sendGmail(gmailSendM[1].trim(), (gmailSendM[2] || "").trim(), (gmailSendM[3] || "").trim());
      return;
    }
    // Un verbe de liaison + le nom du service suffit : les tournures sont trop variées
    // (« connecte Google », « connecte-toi à mon compte Gmail », « relie mon compte Google »…).
    if (CONNECT_VERB.test(low) && /\b(?:google|gmail|g[- ]?mail)\b/.test(low)) {
      mark("google · connexion"); connectGoogle(); return;
    }
    if (CONNECT_VERB.test(low) && /\b(?:outlook|microsoft|hotmail)\b/.test(low)) {
      mark("outlook · connexion"); connectOutlook(); return;
    }
    // Les contacts passent AVANT le bloc Gmail : « affiche mes contacts Gmail » contient
    // « gmail » et serait sinon traité comme une demande de boîte de réception.
    if (isContactCommand(command)) {
      const provider = detectMailProvider(command);
      mark(provider === "gmail" ? "gmail · contacts" : "outlook · contacts");
      const contactQuery = extractContactQuery(command);
      if (provider === "gmail") launchGoogleContacts(contactQuery);
      else launchOutlookContacts(contactQuery);
      return;
    }
    // Outlook : connexion, lecture des mails, agenda, envoi, création de rendez-vous.
    // Gmail : ouverture, lecture. Traité ICI (avant l'intent Groq) pour les mêmes raisons que
    // la musique d'ambiance : ces phrases contiennent des mots (« mail », « outlook »...) que la
    // détection média/intent générique côté serveur pourrait mal classer.
    if (/gmail|bo[îi]te google|mails? google/.test(low)) {
      if (/\b(?:lis|lis-moi|lire|lecture)\b/.test(low)) {
        mark("gmail · lecture");
        readGmailAloud(false);
        return;
      }
      if (/(montre|affiche|liste)/.test(low)) {
        mark("gmail · boîte HUD");
        readGmailAloud(true);
        return;
      }
      if (/(ouvre|acc[èe]de|va sur|lance)/.test(low)) {
        mark("gmail · onglet");
        try { window.open("https://mail.google.com", "_blank"); } catch (e) { /* popup bloquée */ }
        const m = "J'ouvre ta boîte Gmail dans un nouvel onglet.";
        setStatus("speaking"); setText(m); speakOut(m);
        return;
      }
    }
    if (/^(?:microsoft\s+)?outlook[\s?!.]*$/.test(low)) {
      mark("outlook · ouverture"); launchOutlookMail(); return;
    }
    // Un envoi d'e-mail ne doit JAMAIS partir vers le LLM : sans destinataire, Sirius le demande.
    const sendM = extractEmailRecipientQuery(command);
    if (sendM || isSendEmailCommand(command)) {
      mark("email · composition guidée");
      startGuidedEmailCompose(sendM, detectMailProvider(command));
      return;
    }
    if (/(?:supprime|efface|d[ée]truis)\w*\s+(?:le\s|ce\s|la\s)?(?:dernier\s)?(?:e-?mail|mail|courriel)/.test(low)) {
      mark("outlook · suppression"); launchOutlookIntent(command); return;
    }
    if (/(?:cherche|recherche|trouve)\w*\s+(?:les\s|des\s|mes\s)?(?:e-?mails?|mails?|courriels?)/.test(low)) {
      mark("outlook · recherche"); launchOutlookIntent(command); return;
    }
    if (/(?:lis|ouvre|affiche|montre)\w*(?:[- ]moi)?\s+(?:le\s|ce\s)?(?:dernier\s)?(?:e-?mail|mail|courriel)\s+(?:de|d')/.test(low)) {
      mark("outlook · lecture mail"); launchOutlookIntent(command); return;
    }
    if (/(?:liste|affiche|montre)\w*(?:[- ]moi)?\s+(?:mes\s|les\s)?dossiers(?:\s+(?:outlook|mails?|e-?mails?|de messagerie))/.test(low)) {
      mark("outlook · dossiers"); launchOutlookIntent(command); return;
    }
    const rdvM = low.match(/ajoute (?:un )?rendez-vous\s+(.+)/);
    if (rdvM) {
      mark("outlook · rendez-vous"); launchOutlookCreateEvent(rdvM[1].replace(/[?!.]+$/, "").trim()); return;
    }
    // Ouverture directe d'Outlook (jamais Google Calendar) : agenda Outlook d'abord, sinon boîte mail
    if (/(?:ouvre|lance|affiche|montre)[\wàâéèêëîïôùûç' -]*\b(?:agenda|calendrier)[\wàâéèêëîïôùûç' -]*\boutlook|outlook[\wàâéèêëîïôùûç' -]*\b(?:agenda|calendrier)/.test(low)) {
      mark("outlook · agenda"); launchOutlookAgenda(); return;
    }
    if (/(?:ouvre|lance|affiche|montre|acc[èe]de à)\s+(?:le\s+|la\s+|mon\s+|ma\s+)?(?:module\s+|messagerie\s+)?outlook/.test(low)) {
      mark("outlook · ouverture"); launchOutlookMail(); return;
    }
    // Lecture vocale des mails : « lis mes mails », « lis-moi mes derniers mails outlook »...
    if (/\b(?:lis|lis-moi|lire|lecture)\b[\wàâéèêëîïôùûç' -]*\b(?:e-?mails?|mails?|courriels?)/.test(low)) {
      mark("outlook · lecture vocale"); readMailAloud(); return;
    }
    if (/(?:mes|les)\s+(?:e-?mails?|mails?|courriels?)|emails? non lus?|bo[îi]te de r[ée]ception/.test(low)) {
      mark("outlook · emails"); launchOutlookMail(); return;
    }
    if (/(?:mes|mon)\s+(?:rendez-vous|agenda|calendrier)|prochains? rendez-vous/.test(low)) {
      mark("outlook · agenda"); launchOutlookAgenda(); return;
    }

    mark("analyse...");

  // Routage des modules (galerie, HACCP, ATLAS, médiathèque…) puis résolution d'intention en dernier recours
    if (handleCommandRef.current) handleCommandRef.current(enrichedCommand);
    else resolveIntent(enrichedCommand);
  }, [
    resolveIntent, speakOut, readGmailAloud, sendGmail, launchUnifiedSearch, connectOutlook, connectGoogle, launchOutlookMail, launchOutlookContacts, launchGoogleContacts,
    launchOutlookIntent, launchOutlookCreateEvent, launchOutlookAgenda, readMailAloud,
    pendingEmailSetup, pendingEmailAction, pendingEmailCompose, handlePendingEmailCompose, applyEmailSetupAnswer, fetchEmailBriefing,
    confirmPendingEmailAction, resolveEmailOrdinal, runEmailAction, setEmailSenderRule,
    pendingActionPlan, confirmPendingActionPlan, startGuidedEmailCompose,
    renderVoiceSignal, watchActionConfirmation, readOwnDisplay, showOnDisplay, launchNewsBulletin, speakBulletin, answerBulletinQuestion,
    routeThroughHermes, portraitOwner, closeAvatar,
  ]);

  processCommandRef.current = processCommand;
  useEffect(() => {
    if (!resumedCommand) return;
    setResumedCommand(null);
    processCommand(resumedCommand, true);
  }, [resumedCommand, processCommand]);

// ⚡ PIPELINE DE COMMANDE SÉCURISÉ (Inclus : Archives, Proactivité & Sécurité)
  const handleCommand = async (command, intent = null) => {
    if (!command || (typeof command === "string" && !command.trim())) return;
    if (renderVoiceSignal.aborted) return;

    // 00) Normalisation UNE SEULE FOIS pour tout le pipeline
    const low = (typeof command === "string" ? command : command?.text || "").toLowerCase().trim();
    if (isOperationalCommand(low) && !isNamedModuleOpenRequest(command, moduleItemsRef.current, MODULE_ALIASES)) {
      await resolveIntent(typeof command === "string" ? command : command.text);
      return;
    }

    // Suivi analytique : intention détectée + compteur d'échanges (partagé dans tout le pipeline)
    const mark = (intentLabel) => {
      setMetrics((m) => ({
        ...m,
        nlu: { intent: intentLabel, count: m.nlu.count + 1 },
        ctx: { exchanges: m.ctx.exchanges + 1 },
      }));
    };

    // 01) Proactivité & Maintien de l'activité utilisateur
    lastActivityRef.current = Date.now();
    idleNotifiedRef.current = false;
    window.dispatchEvent(new CustomEvent("sirius:activity"));

    if (pendingEmailCompose && handlePendingEmailCompose(command)) {
      mark("email · composition guidée");
      return;
    }

    // 02) Modes système : secours / frugal / diagnostic / vision
    if (/\bmode (de )?secours\b|safe ?mode/.test(low)) {
      mark("système · mode secours");
      setSystemMode("safe", "manual", "activation manuelle").then((d) => {
        const m = (d && d.responseText) || "Mode restreint activé.";
        setStatus("speaking"); setText(m); speakOut(m);
      });
      return;
    }

    // 03) Gestion des confirmations interactives (Dialogue d'archive)
    if (archiveChoice) {
      const pending = archiveChoice;
      setArchiveChoice(null);

      if (/\b(oui|ouais|vas[- ]y|affiche|montre|ok|d'accord|bien s[ûu]r|confirme)\b/.test(low)) {
        if (pending.action === "delete") {
          mark("archive · suppression");
          deleteArchive(pending.file);
        } else {
          mark("archive · affichage");
          openArchiveWindow(pending.file);
        }
        return;
      }

      if (/\b(non|annule|laisse|pas maintenant|plus tard)\b/.test(low)) {
        mark("archive · refus");
        setStatus("speaking");
        const m = pending.action === "delete" ? "Suppression annulée." : "Très bien, l'archive reste en réserve.";
        setText(m);
        speakOut(m);
        return;
      }
    }

    // 04) Apprentissage ΣIRIUS PRIME (Enregistrement en arrière-plan)
    fetch(`${API}/prime/log`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: typeof command === "string" ? command : command?.text, intent: intent || "" }),
    }).catch(() => {});

    // 00bis) Action Outlook sensible en attente : « oui » → exécution réelle
    if (outlookChoice) {
      const pending = outlookChoice;
      setOutlookChoice(null);
      if (/\b(oui|ouais|vas[- ]y|envoie|envoi|ok|d'accord|confirme|je confirme|bien s[ûu]r)\b/.test(low)) {
        mark("outlook · confirmation");
        runOutlookExecute(pending.intent, pending.parameters, pending.token);
        return;
      }
      if (/\b(non|annule|laisse|pas maintenant|surtout pas)\b/.test(low)) {
        mark("outlook · annulation");
        setStatus("speaking");
        const m = "Action Outlook annulée.";
        setText(m); speakOut(m);
        return;
      }
    }
    
    if (sysMode !== "normal" && /\bmode normal\b|d[ée]sactive le mode (secours|frugal|restreint)|frugal off/.test(low)) {
      mark("système · retour normal");
      setSystemMode("normal", "manual").then((d) => {
        const m = (d && d.responseText) || "Retour au fonctionnement normal.";
        setStatus("speaking"); setText(m); speakOut(m);
      });
      return;
    }
    if (/\bmode frugal\b|frugal on/.test(low)) {
      mark("système · mode frugal");
      setSystemMode("frugal", "manual", "activation manuelle").then((d) => {
        const m = d?.error ? d.responseText : "Mode frugal activé : animations réduites, réponses courtes, appels IA limités.";
        setStatus("speaking"); setText(m); speakOut(m);
      });
      return;
    }
    if (/^diagnostic( syst[èe]me)?$|pourquoi es[- ]tu en mode (secours|restreint)/.test(low.trim())) {
      mark("système · diagnostic");
      getSystemDiagnostic().then((message) => {
        setStatus("speaking"); setText(message); speakOut(message);
      });
      return;
    }
    if (/active (la |ta )?(vision|cam[ée]ra)|que vois[- ]tu|qu'?est[- ]ce que tu vois|regarde[- ]?(moi )?(ça|ceci|cela)\b|regarde[- ]moi\b|ouvre (la |ta )?cam[ée]ra/.test(low)) {
      mark("système · vision");
      if (sysMode === "safe") {
        const m = "Vision indisponible en mode de secours.";
        setStatus("speaking"); setText(m); speakOut(m);
        return;
      }
      const auto = /que vois[- ]tu|qu'?est[- ]ce que tu vois|regarde[- ]?(moi )?(ça|ceci|cela)\b/.test(low);
      setVisionAuto(auto);
      setShowVision(true);
      const m = auto ? "Un instant, j'observe ce que tu me montres." : "Module vision activé. J'observe via la caméra dès que tu l'autorises.";
      setStatus("speaking"); setText(m); speakOut(m);
      return;
    }
    const moduleRequest = parseModuleOpenRequest(command);
    if (moduleRequest) {
      if (openModuleByName(command)) {
        mark("module · ouverture");
        return;
      }
      if (moduleRequest.explicit) {
        mark("module · non identifié");
        reportModuleOpenFailure();
        return;
      }
    }
    // 0) Panneau ZEUS CORTEX
    if (/montre[\s-]*(moi)?[\s-]*(ton|le)?[\s-]*cortex/.test(low)) {
      mark("cortex");
      setShowCortex(true);
      const m = "Accès autorisé. Voici mon cortex, ΣIRIUS t'écoute.";
      setText(m); speakOut(m);
      return;
    }
    // 0bis) Commande vocale des modules : « ouvre le panthéon », « montre le nexus »...
    const moduleCmds = [
      [/panth[ée]on/, () => setShowPantheon(true), () => setShowPantheon(false), "Panthéon ouvert. Supervision globale en ligne."],
      [/nexus/, () => setShowNexus(true), () => setShowNexus(false), "Nexus céleste ouvert. Connexions inter-modules affichées."],
      [/oracle/, () => setShowOracle(true), () => setShowOracle(false), "Oracle divin ouvert. Consultation des prédictions."],
      [/\bprime\b|apprentissage/, () => setShowPrime(true), () => setShowPrime(false), "ΣIRIUS Prime ouvert. Mémoire et apprentissage."],
      [/compagnon|mode dev\b/, () => setShowDev(true), () => setShowDev(false), "Compagnon dev ouvert. Colle ton code."],
      [/gestion.*m[ée]moire|m[ée]moire longue|gestionnaire.*m[ée]moire/, () => setShowMemoryMgr(true), () => setShowMemoryMgr(false), "Gestionnaire de mémoire ouvert. Tes souvenirs sont sous ton contrôle."],
      [/(lance|d[ée]marre|ouvre|relance).{0,14}installation|assistant d'installation|diagnostic d'installation|v[ée]rifie (ton |l')installation/, () => setShowInstall(true), () => setShowInstall(false), "Assistant d'installation lancé. Vérification de tous les systèmes."],
      [/argus|surveillance (du )?syst[èe]me|r[ée]paration automatique|analyse (le|les) (syst[èe]me|erreurs)/, () => setShowArgus(true), () => setShowArgus(false), "ARGUS activé. Analyse des systèmes en cours."],
      [/installe (ce |un |mon )?script|installateur de scripts?|analyse (ce |mon )?script/, () => setShowScripts(true), () => setShowScripts(false), "Installateur de scripts ouvert. Colle ton script pour analyse de sécurité."],
      [/keraunos|domotique|maison connect[ée]e/, () => setShowKeraunos(true), () => setShowKeraunos(false), "KERAUNOS ouvert. Contrôle domotique en ligne."],
      [/\batlas\b|module carte/, () => { setAtlasQuery(""); setAtlasRoute(null); setShowAtlas(true); }, () => setShowAtlas(false), "ATLAS ouvert. Carte et navigation en ligne."],
      [/h[ée]pha[iï]stos|auto.?maintenance|diagnostic (complet|syst[èe]me)|forge/, () => setShowHephaistos(true), () => setShowHephaistos(false), "HÉPHAÏSTOS activé. Forge de diagnostic en ligne."],
      [/syst[èe]me solaire|plan[èe]tes|zone espace|module espace/, () => setShowEspace(true), () => setShowEspace(false), "Zone ESPACE activée. Système solaire holographique en ligne."],
    ];
    if (/(ouvre|montre|affiche|lance|active)/.test(low)) {
      for (const [re, open, , msg] of moduleCmds) {
        if (re.test(low)) {
          mark("module");
          open();
          setText(msg); speakOut(msg);
          return;
        }
      }
    }
    if (/(ferme|quitte|masque)/.test(low)) {
      for (const [re, , close] of moduleCmds) {
        if (re.test(low)) {
          mark("module");
          close();
          const m = "Panneau fermé.";
          setText(m); speakOut(m);
          return;
        }
      }
    }
    // 0septies) Musique d'ambiance : « coupe la musique » / « remets la musique »
    if (/(coupe|arr[êe]te|stoppe?|[ée]teins|enl[èe]ve).{0,12}(musique|ambiance|fond sonore)/.test(low)) {
      mark("ambiance off");
      if (ambientRef.current) ambientRef.current.pause();
      setStatus("speaking");
      const m = "Musique d'ambiance coupée.";
      setText(m); speakOut(m);
      return;
    }
    if (/(remets?|relance|reprends?|rallume|r[ée]active).{0,12}(musique|ambiance|fond sonore)/.test(low)) {
      mark("ambiance on");
      if (ambientRef.current) ambientRef.current.play().catch(() => {});
      setStatus("speaking");
      const m = "Musique d'ambiance relancée.";
      setText(m); speakOut(m);
      return;
    }
    // 0ambiance-ter) Choix de la piste d'ambiance : « mets le chant grégorien », « mets la musique épique »
    if (/(mets?|joue|passe|lance|active|remets?).{0,24}(chant\s+)?gr[ée]gorien/.test(low) ||
        /(mets?|joue|passe|lance|active|remets?).{0,20}(musique|ambiance)\s+[ée]pique/.test(low) ||
        /(mets?|joue|passe|lance|active|remets?).{0,20}(ambiance|musique d'ambiance).{0,12}(normale|habituelle|[ée]pique)/.test(low)) {
      mark("ambiance · piste");
      const choice = /gr[ée]gorien/.test(low) ? "gregorien" : "epique";
      localStorage.setItem("sirius_ambient_track", choice);
      if (ambientRef.current) { try { ambientRef.current.pause(); ambientRef.current.src = ""; } catch (e) {} }
      const na = new AmbientEngine(choice);
      const sv = parseFloat(localStorage.getItem("sirius_ambient_volume") || "0.12");
      na.volume = isNaN(sv) ? 0.12 : sv;
      na.play().catch(() => {});
      ambientRef.current = na;
      window.__siriusAmbient = na;
      setStatus("speaking");
      const m = choice === "gregorien" ? "Chant grégorien en ambiance." : "Thème ΣIRIUS en ambiance.";
      setText(m); setStatus("speaking"); speakOut(m);
      return;
    }
    // 0ambiance-quater) Volume de l'ambiance : « baisse la musique », « monte la musique », « musique à 50 % »
    const ambVolPct = low.match(/(?:musique|ambiance|fond sonore).{0,24}?(\d{1,3})\s*(?:%|pour ?cent)/) ||
                      low.match(/volume.{0,18}(?:musique|ambiance).{0,14}?(\d{1,3})/);
    if (ambVolPct ||
        /(baisse|diminue|r[ée]duis|monte|augmente).{0,18}(la |le |du |de la )?(musique|ambiance|fond sonore)/.test(low) ||
        /(musique|ambiance|fond sonore).{0,14}(plus fort|moins fort|[àa] fond)/.test(low)) {
      mark("ambiance · volume");
      const stored = parseFloat(localStorage.getItem("sirius_ambient_volume") || "0.12");
      const cur = ambientRef.current ? ambientRef.current.volume : (isNaN(stored) ? 0.12 : stored);
      let nv;
      if (ambVolPct) nv = Math.min(100, Math.max(0, parseInt(ambVolPct[1], 10))) / 100;
      else if (/[àa] fond/.test(low)) nv = 1;
      else if (/(baisse|diminue|r[ée]duis|moins fort)/.test(low)) nv = Math.max(0.02, cur - 0.08);
      else nv = Math.min(1, cur + 0.12);
      nv = Math.round(nv * 100) / 100;
      localStorage.setItem("sirius_ambient_volume", String(nv));
      if (ambientRef.current) ambientRef.current.volume = nv;
      setStatus("speaking");
      const m = `Volume de l'ambiance réglé à ${Math.round(nv * 100)} pour cent.`;
      setText(m); speakOut(m);
      return;
    }
    // 0keraunos) Domotique : « allume le salon », « éteins la lampe », « lumière à 50 % », « lance la scène soirée »
    const domoVerb = /\b(allume[sz]?|allumer|rallume[sz]?|[ée]teins|[ée]teindre|[ée]teignez)\b/.test(low) ||
      /(mets?|r[èe]gle|baisse|monte).{0,24}(luminosit[ée]|lumi[èe]re|lampe)/.test(low) ||
      /lance.{0,12}sc[èe]ne/.test(low) ||
      /(coupe|d[ée]sactive).{0,16}(lumi[èe]re|lampe|prise|ventilateur|chauffage|plafonnier|spot)/.test(low);
    if (domoVerb && !/(musique|ambiance|cam[ée]ra|vision|micro|[ée]cran|documentaire|mode )/.test(low)) {
      mark("domotique");
      setStatus("thinking");
      const pid = progress.start("Commande domotique", { silent: true });
      progress.log(pid, "Analyse de l'ordre et recherche de l'appareil…", 30);
      fetch(`${API}/ha/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: command }),
      }).then((r) => r.json()).then((d) => {
        const m = d.speech || "Commande domotique traitée.";
        if (d.ok) progress.done(pid, m);
        else progress.error(pid, m);
        setStatus("speaking"); setText(m); speakOut(m);
        if (d.ok === false && /pas encore connect/.test(m)) setShowKeraunos(true);
      }).catch(() => {
        progress.error(pid, "Module domotique injoignable");
        const m = "Le module domotique ne répond pas.";
        setStatus("speaking"); setText(m); speakOut(m);
      });
      return;
    }
    // 0undecies-haccp) Analyse HACCP : « analyse HACCP du poulet rôti », « HACCP de la chaîne du froid »
    if (/\bhaccp\b|s[ée]curit[ée] alimentaire|conformit[ée] (?:hygi|sanitaire|alimentaire)/.test(low)) {
      if (/(?:ouvre|montre|affiche|lance|active)\s+(?:le\s+)?(?:module\s+)?haccp\s*$/.test(low)) {
        mark("haccp");
        setHaccp({ sujet: "", auto: false });
        const m = "Module HACCP ouvert — hygiène et sécurité alimentaire.";
        setStatus("speaking"); setText(m); speakOut(m);
        return;
      }
      const haccpM = low.match(/haccp\s+(?:du|de la|de l'|des|de|pour le|pour la|sur le|sur la|sur|le|la|les)?\s*(.+)/) ||
                     low.match(/(?:s[ée]curit[ée]|hygi[èe]ne)\s+alimentaire\s+(?:du|de la|de l'|des|de|pour|sur)?\s*(.+)/) ||
                     low.match(/(?:analyse|v[ée]rifie|contr[ôo]le)\s+(?:la\s+)?(?:conformit[ée]\s+)?(?:hygi[èe]ne\s+)?(?:de\s+)?(.+)/);
      const sujet = ((haccpM && haccpM[1]) || "").replace(/[?!.]+$/, "").replace(/\bhaccp\b/gi, "").trim();
      mark("haccp");
      if (sujet) {
        setHaccp({ sujet, auto: true });
        const m = `J'ouvre l'analyse HACCP pour ${sujet}.`;
        setStatus("speaking"); setText(m); speakOut(m);
      } else {
        setHaccp({ sujet: "", auto: false });
        const m = "Module HACCP ouvert — hygiène et sécurité alimentaire.";
        setStatus("speaking"); setText(m); speakOut(m);
      }
      return;
    }

    // 0undecies) Mini-documentaire : « documentaire sur X », « raconte-moi l'histoire de X »
    const docM = low.match(/(?:mini[- ]documentaire|documentaire)\s+(?:sur|de|du|des|de la|de l')\s+(.+)/) ||
                 low.match(/raconte[- ]moi l'histoire\s+(?:de la|de l'|du|des|de)\s+(.+)/);
    if (docM) {
      mark("documentaire");
      const sujet = (docM[1] || "").replace(/[?!.]+$/, "").trim();
      if (sujet) { launchDocumentary(sujet); return; }
    }
    // 0decies) Bulletin tech Hacker News : « bulletin tech », « hacker news », « tendances tech »
    if (/(bulletin tech|hacker news|tendances? tech)/.test(low)) {
      mark("bulletin tech");
      launchTechBulletin();
      return;
    }
    // 0octies-a) Panneau ACTUALITÉS plein écran : « ouvre les actualités », « module actualités », « flux d'actualités »
    if (/(module actualit[ée]s?|ouvre (?:les? |le )?(?:flux d'?)?actualit[ée]s?|flux d'?actualit[ée]s?|panneau (?:des? )?actualit[ée]s?)/.test(low)) {
      mark("actualités · panneau");
      setShowNews(true);
      const m = "Voici le flux d'actualités en direct.";
      setStatus("speaking"); setText(m); speakOut(m);
      return;
    }
    // 0octies-b) Pipeline de vente HERMÈS AGORA# : « pipeline de vente », « mes deals », « suivi des deals »
    if (/(pipeline (?:de |commercial)?vente|pipeline commercial|mes deals|suivi des deals|mes prospects)/.test(low)) {
      mark("agora · pipeline");
      setShowAgora(true);
      const m = "Pipeline de vente ouvert. Hermès Agora surveille tes relances.";
      setStatus("speaking"); setText(m);
      cancelSpeech(); speakAsCharacter(m, { module: "HERMÈS AGORA#" });
      return;
    }
    // 0octies-c) Consultation vocale HERMÈS AGORA# : « agora, … », « hermès agora … », « conseil de vente … »
    const agoraM = low.match(/^(?:herm[èe]s\s+)?agora[\s,:]+(.+)/) ||
                   low.match(/(?:conseil (?:de )?vente|conseil commercial|plan de vente|aide[- ]moi à vendre)\s*[:,]?\s*(.*)/);
    if (agoraM) {
      mark("agora · consultation");
      launchAgora((agoraM[1] || "").replace(/[?!.]+$/, "").trim());
      return;
    }
    // 0octies) Actualités en direct : « les actualités », « les news tech »...
    const newsM = low.match(/(?:actualit[ée]s?|les news|les infos|quoi de neuf|^(?:actus|infos|nouvelles)$)(?:\s+(?:sur|de la|de|du|des|en)\s+(.+))?/);
    if (newsM) {
      mark("actualités");
      launchNews((newsM[1] || "").replace(/[?!.]+$/, "").trim());
      return;
    }
    // 0nonies) Fiche pays : « capitale du Japon », « population du Brésil », « fiche pays Norvège »
    const capM = low.match(/capitale\s+(?:du|de la|de l'|des|de)\s+(.+)/);
    const popM = low.match(/population\s+(?:du|de la|de l'|des|de)\s+(.+)/);
    const ficheM = low.match(/(?:fiche pays|infos? pays|parle[- ]moi du pays)\s+(?:du|de la|de l'|des|de)?\s*(.+)/);
    if (capM || popM || ficheM) {
      mark("fiche pays");
      const cname = ((capM || popM || ficheM)[1] || "").replace(/[?!.]+$/, "").trim();
      if (cname) { launchCountry(cname, capM ? "capitale" : popM ? "population" : ""); return; }
    }
    // 0terdecies) Galerie des archives : « liste tes archives » + navigation vocale
    if (/liste[sz]?\s+(?:tes|mes|les)\s+archives|galerie\s+(?:des\s+|d')?archives/.test(low)) {
      mark("archives · galerie");
      setShowGallery(true);
      setGalleryNav(null);
      setStatus("speaking");
      const m = "Galerie des archives ouverte.";
      setText(m); speakOut(m);
      return;
    }
    if (showGallery) {
      if (/^\s*retour\b|reviens en arri[èe]re/.test(low)) {
        mark("archives · retour");
        setGalleryNav({ type: "back", seq: Date.now() });
        return;
      }
      const galM = low.match(/(?:ouvre|montre)(?:[- ]moi)?\s+(?:le\s+dossier\s+|la\s+section\s+|les\s+|mes\s+)([a-z0-9à-ÿ' -]{3,})/);
      if (galM && !/(site|page|panth|nexus|oracle|prime|cortex|m[ée]diath|fichier|document|analytique)/.test(galM[1])) {
        mark("archives · dossier");
        setGalleryNav({ type: "folder", q: galM[1].replace(/[?!.]+$/, "").trim(), seq: Date.now() });
        return;
      }
    }
    // 0septdecies) Outlook : connexion, emails, agenda, création de rendez-vous, envoi
    // 0gmail) Gmail : « ouvre gmail » (nouvel onglet), « lis mes mails gmail » (voix + fenêtre), « montre ma boîte gmail » (fenêtre), « envoie un mail gmail à... » (envoi réel)
    const unifiedSearchM2 = low.match(/(?:cherche|recherche|trouve)\w*(?:[- ]moi)?\s+(?:tout\s+sur|partout)\s+(.+)/);
    if (unifiedSearchM2) {
      mark("recherche · unifiée");
      launchUnifiedSearch(unifiedSearchM2[1].replace(/[?!.]+$/, "").trim());
      return;
    }
    const gmailSendM2 = low.match(/envoie (?:un )?(?:e-?mail|mail|courriel|message)\s+gmail\s+[àa]\s+(\S+@\S+)(?:\s*(?:,|:)?\s*(?:objet|sujet)\s*[:\-]?\s*(.+?))?(?:\s*(?:,|:)?\s*(?:message|corps|texte)\s*[:\-]?\s*(.+))?$/);
    if (gmailSendM2) {
      mark("gmail · envoi");
      sendGmail(gmailSendM2[1].trim(), (gmailSendM2[2] || "").trim(), (gmailSendM2[3] || "").trim());
      return;
    }
    if (CONNECT_VERB.test(low) && /\b(?:google|gmail|g[- ]?mail)\b/.test(low)) {
      mark("google · connexion"); connectGoogle(); return;
    }
    if (CONNECT_VERB.test(low) && /\b(?:outlook|microsoft|hotmail)\b/.test(low)) {
      mark("outlook · connexion"); connectOutlook(); return;
    }
    if (isContactCommand(command)) {
      const provider = detectMailProvider(command);
      mark(provider === "gmail" ? "gmail · contacts" : "outlook · contacts");
      const contactQuery = extractContactQuery(command);
      if (provider === "gmail") launchGoogleContacts(contactQuery);
      else launchOutlookContacts(contactQuery);
      return;
    }
    if (/gmail|bo[îi]te google|mails? google/.test(low)) {
      if (/\b(?:lis|lis-moi|lire|lecture)\b/.test(low)) {
        mark("gmail · lecture");
        readGmailAloud(false);
        return;
      }
      if (/(montre|affiche|liste)/.test(low)) {
        mark("gmail · boîte HUD");
        readGmailAloud(true);
        return;
      }
      if (/(ouvre|acc[èe]de|va sur|lance)/.test(low)) {
        mark("gmail · onglet");
        try { window.open("https://mail.google.com", "_blank"); } catch (e) { /* popup bloquée */ }
        const m = "J'ouvre ta boîte Gmail dans un nouvel onglet.";
        setStatus("speaking"); setText(m); speakOut(m);
        return;
      }
    }
    if (/^(?:microsoft\s+)?outlook[\s?!.]*$/.test(low)) {
      mark("outlook · ouverture"); launchOutlookMail(); return;
    }
    const sendM = extractEmailRecipientQuery(command);
    if (sendM || isSendEmailCommand(command)) {
      mark("email · composition guidée");
      startGuidedEmailCompose(sendM, detectMailProvider(command));
      return;
    }
    if (/(?:supprime|efface|d[ée]truis)\w*\s+(?:le\s|ce\s|la\s)?(?:dernier\s)?(?:e-?mail|mail|courriel)/.test(low)) {
      mark("outlook · suppression"); launchOutlookIntent(command); return;
    }
    if (/(?:cherche|recherche|trouve)\w*\s+(?:les\s|des\s|mes\s)?(?:e-?mails?|mails?|courriels?)/.test(low)) {
      mark("outlook · recherche"); launchOutlookIntent(command); return;
    }
    if (/(?:lis|ouvre|affiche|montre)\w*(?:[- ]moi)?\s+(?:le\s|ce\s)?(?:dernier\s)?(?:e-?mail|mail|courriel)\s+(?:de|d')/.test(low)) {
      mark("outlook · lecture mail"); launchOutlookIntent(command); return;
    }
    if (/(?:liste|affiche|montre)\w*(?:[- ]moi)?\s+(?:mes\s|les\s)?dossiers(?:\s+(?:outlook|mails?|e-?mails?|de messagerie))/.test(low)) {
      mark("outlook · dossiers"); launchOutlookIntent(command); return;
    }
    const rdvM = low.match(/ajoute (?:un )?rendez-vous\s+(.+)/);
    if (rdvM) {
      mark("outlook · rendez-vous"); launchOutlookCreateEvent(rdvM[1].replace(/[?!.]+$/, "").trim()); return;
    }
    // Ouverture directe d'Outlook (jamais Google Calendar) : agenda Outlook d'abord, sinon boîte mail
    if (/(?:ouvre|lance|affiche|montre)[\wàâéèêëîïôùûç' -]*\b(?:agenda|calendrier)[\wàâéèêëîïôùûç' -]*\boutlook|outlook[\wàâéèêëîïôùûç' -]*\b(?:agenda|calendrier)/.test(low)) {
      mark("outlook · agenda"); launchOutlookAgenda(); return;
    }
    if (/(?:ouvre|lance|affiche|montre|acc[èe]de à)\s+(?:le\s+|la\s+|mon\s+|ma\s+)?(?:module\s+|messagerie\s+)?outlook/.test(low)) {
      mark("outlook · ouverture"); launchOutlookMail(); return;
    }
    // Lecture vocale des mails : « lis mes mails », « lis-moi mes derniers mails outlook »...
    if (/\b(?:lis|lis-moi|lire|lecture)\b[\wàâéèêëîïôùûç' -]*\b(?:e-?mails?|mails?|courriels?)/.test(low)) {
      mark("outlook · lecture vocale"); readMailAloud(); return;
    }
    if (/(?:mes|les)\s+(?:e-?mails?|mails?|courriels?)|emails? non lus?|bo[îi]te de r[ée]ception/.test(low)) {
      mark("outlook · emails"); launchOutlookMail(); return;
    }
    if (/(?:mes|mon)\s+(?:rendez-vous|agenda|calendrier)|prochains? rendez-vous/.test(low)) {
      mark("outlook · agenda"); launchOutlookAgenda(); return;
    }
    // 0quaterdecies) Plateformes externes : « ouvre YouTube », « ouvre TikTok sur les chiens »...
    const platM = low.match(/(?:ouvre|lance|acc[èe]de à)\s+(?:la\s+plateforme\s+|mes\s+messages\s+|les\s+messages\s+)?(youtube|you tube|tik ?tok|instagram|insta\b|facebook|whatsapp|whats app)(?:\s+(?:sur|pour|avec|à propos de)\s+(.+))?/);
    if (platM) {
      mark("plateforme");
      const key = platM[1].replace(/\s/g, "").replace(/^insta$/, "instagram");
      launchPlatform(key, (platM[2] || "").replace(/[?!.]+$/, "").trim());
      return;
    }
    // 0quindecies) Suppression d'archive : « supprime l'image du phénix »
    const delNoun = (low.match(/(vid[ée]o|clip|image|photo|illustration|archive|cr[ée]ation|lien)/) || [])[1];
    const delM = low.match(/(?:supprime|efface|retire)(?:[- ]moi)?\s+(?:la\s+|le\s+|l')?(?:vid[ée]o|clip|image|photo|illustration|archive|cr[ée]ation|lien)\s*(?:sur|de la|de l'|du|des|de|d')?\s*(.*)/);
    if (delM) {
      mark("archive · suppression");
      launchArchiveDelete((delM[1] || "").replace(/[?!.]+$/, "").trim(), delNoun || "");
      return;
    }
    // 0sexdecies) Renommage d'archive : « renomme l'image du phénix en X », « renomme-la en X »
    const renM = low.match(/renomme(?:[- ](?:la|le))?\s*(.*?)\s*\ben\s+(.+)$/);
    if (renM) {
      mark("archive · renommage");
      const target = (renM[1] || "")
        .replace(/^(?:l'|la\s+|le\s+)?(?:vid[ée]o|clip|image|photo|illustration|archive|cr[ée]ation|lien)?\s*(?:sur|de la|de l'|du|des|de|d')?\s*/, "")
        .trim();
      launchArchiveRename(target, renM[2].replace(/[?!.]+$/, "").trim());
      return;
    }
    // 0terdecies) Réouverture d'archive : « affiche la vidéo sur les chiens », « montre l'image du dragon »
    const archM = low.match(/(?:affiche|montre|r[ée]?ouvre|r[ée]affiche|retrouve|ressors)(?:[- ]moi)?\s+(?:la\s+|le\s+|l'|une?\s+|mon\s+|ma\s+)?(vid[ée]o|clip|animation|image|photo|illustration|dessin|logo|affiche|rendu|analyse|d[ée]monstration|archive|cr[ée]ation)\s*(?:sur|de la|de l'|du|des|de|d'|à propos de)?\s*(.*)/);
    if (archM) {
      mark("archive · recherche");
      launchArchiveSearch((archM[2] || "").replace(/[?!.]+$/, "").trim(), archM[1]);
      return;
    }
    // 0terdecies) Fenêtres de tâches ΣIRIUS : créations d'images et de clips vidéo
    const imgEditM = low.match(/(?:transforme|modifie|retouche|adapte|recr[ée]e|refais)(?:[- ]moi)?\s+(?:cette\s+|l['’])?(?:image|photo|illustration)\s*(?:pour|en|avec|afin de|comme)?\s*(.*)/);
    const vidTaskM = low.match(/(?:cr[ée]{1,2}|g[ée]n[èe]re|fais|r[ée]alise|produis|monte)(?:[- ]moi)?\s+(?:une?\s+|le\s+|la\s+)?(?:clip|vid[ée]o|animation|court[- ]m[ée]trage)\s*(?:de|d'|du|des|sur|avec|repr[ée]sentant|montrant)?\s*(.*)/);
    const imgTaskM = low.match(/(?:cr[ée]{1,2}|g[ée]n[èe]re|fais|dessine|imagine|produis)(?:[- ]moi)?\s+(?:une?\s+|l')?(?:image|photo|illustration|logo|affiche|dessin)\s*(?:de|d'|du|des|sur|avec|repr[ée]sentant|montrant)?\s*(.*)/);
    if (imgEditM) {
      mark("tâche · transformation image");
      launchImageTask((imgEditM[1] || "").replace(/[?!.]+$/, "").trim() || command, true);
      return;
    }
    if (vidTaskM) {
      mark("tâche · clip");
      launchVideoTask((vidTaskM[1] || "").replace(/[?!.]+$/, "").trim() || command);
      return;
    }
    if (imgTaskM) {
      mark("tâche · image");
      launchImageTask((imgTaskM[1] || "").replace(/[?!.]+$/, "").trim() || command);
      return;
    }
    // Météo temps réel : « météo à Rosny », « quel temps fait-il à Lyon », « météo »...
    const meteoM = low.match(/(?:(?:quel(?:le)?\s+)?temps(?:\s+fait[- ]il)?|m[ée]t[ée]o|pr[ée]vision(?:s)?(?:\s+m[ée]t[ée]o)?|bulletin\s+m[ée]t[ée]o)(?:\s+(?:[àa]\s+|pour\s+|sur\s+|de\s+|proche\s+de\s+))?(.+)?/);
    if (meteoM || /^m[ée]t[ée]o[\s?!.]*$/.test(low)) {
      mark("météo");
      const rawCity = (meteoM && meteoM[1] && meteoM[1].replace(/[?!.]+$/, "").trim()) || "";
      launchWeather(rawCity || undefined);
      return;
    }
    // DISPLAY ASK : questions vocales (avec suivi de conversation) sur le fichier affiché dans le ΣIRIUS DISPLAY
    const dispCtx = window.__siriusDisplayFile;
    const dispChat = window.__siriusDisplayChat || [];
    const dispFollowUp = dispChat.length > 0 &&
      /^(et |mais |aussi |combien|comment|pourquoi|quel|quelle|quels|quelles|quand |o[ùu] |donne|pr[ée]cise|d[ée]taille|ensuite|encore|traduis|liste|cite|compare)/.test(low);
    if (dispCtx && (/(fichier|document|le pdf|photo|le display|[àa] l'?[ée]cran|que vois|tu vois|l[àa][- ]dessus|de quoi (parle|s'agit)|r[ée]sume|explique[- ]moi (ce|cette|le|la))/.test(low) || dispFollowUp)) {
      mark("display · question fichier");
      (async () => {
        setStatus("thinking");
        setText(`ΣIRIUS interroge ${dispCtx.name}…`);
        try {
          const r = await fetch(`${API}/display/ask`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: command, context: dispCtx, keys, history: dispChat.slice(-8) }),
          });
          const d = await r.json().catch(() => ({}));
          const msg = r.ok && d.answer ? d.answer : (d.detail || "Je n'arrive pas à interroger le fichier affiché.");
          if (r.ok && d.answer) {
            window.__siriusDisplayChat = [...dispChat, { role: "user", content: command }, { role: "assistant", content: msg }].slice(-12);
          }
          setStatus("speaking"); setText(msg); speakOut(msg);
        } catch {
          const msg = "Le module d'interrogation du fichier est injoignable.";
          setStatus("speaking"); setText(msg); speakOut(msg);
        }
      })();
      return;
    }
    // 0themis-bilan) THÉMIS# bilan financier vocal : « bilan financier », « rappels d'échéances »
    if (/(bilan (financier|comptable|de (l'|mon |ton )?entreprise)|rappels? d.?[ée]ch[ée]ances?|[ée]ch[ée]ances? (de paiement|à venir)|situation financi[èe]re)/.test(low)) {
      mark("themis · bilan");
      (async () => {
        try {
          const r = await fetch(`${API}/themis/bilan`);
          const d = await r.json();
          const msg = r.ok && d.speech ? d.speech : "Le bilan financier est indisponible pour le moment.";
          setStatus("speaking"); setText(msg); speakOut(msg);
        } catch {
          const msg = "Le module comptable de Thémis est injoignable.";
          setStatus("speaking"); setText(msg); speakOut(msg);
        }
      })();
      return;
    }
    // 0themis) THÉMIS# : gestion d'entreprise « ouvre thémis », « module entreprise », « mes factures », « mes devis »
    if (/(th[ée]mis|module entreprise|gestion (d')?entreprise|mes (factures|devis|commandes|stocks|clients)|ouvre (les |la )?(factur|devis|comptabilit))/.test(low)) {
      mark("themis · entreprise");
      setShowThemis(true);
      return;
    }
    // 0novodecies-bis) PROMO# : storyboard vidéo promo « storyboard », « vidéo promo », « promo »
    if (/(storyboard|vid[ée]o promo|module promo|ouvre (la |le )?promo)/.test(low)) {
      mark("promo · storyboard");
      setShowPromo(true);
      return;
    }
    // 0novodecies) TRAILER# : clichés cinématiques « clichés trailer », « bande annonce », « vidéo de présentation », « teaser »
    if (/(clich[ée]s?|trailer|bande[- ]?annonce|teaser|vid[ée]o de pr[ée]sentation|clips? cin[ée]ma)/.test(low)) {
      mark("trailer · clichés");
      setShowTrailer(true);
      return;
    }
    // 0octodecies-bis) PACKAGER# universel : « installe ΣIRIUS partout », « installateur universel »
    if (/(installe[- ]?(moi\s+)?sirius\s+partout|installateur universel|t[ée]l[ée]charge (l'|un )?installateur)/.test(low)) {
      mark("packager · installateur universel");
      setPackagerAutoInstall(true);
      setShowPackager(true);
      return;
    }
    // 0octodecies) PACKAGER# : « prépare le package », « génère l'installateur », « package multi-plateforme »
    if (/(pr[ée]pare (le )?package|g[ée]n[èe]re (l'|un )?installateur|package multi[- ]?plateforme|cr[ée]e (le )?livrable)/.test(low)) {
      mark("packager · livrable");
      setShowPackager(true);
      return;
    }
    // 0septdecies bis) Ouverture d'un module quelconque, à l'unité ou en cascade
    const OPEN_VERB = /(?:ouvre|ouvrir|affiche|afficher|montre|montrer|lance|lancer|d[ée]ploie|d[ée]ployer|pr[ée]sente|pr[ée]senter)/;
    const cascadeM = low.match(new RegExp(`^(?:sirius[, ]*)?${OPEN_VERB.source}\\w*(?:[- ]moi)?\\s+(?:tous\\s+|toutes\\s+|l'ensemble\\s+(?:de\\s+)?)?(?:les\\s+|tes\\s+|mes\\s+)?(.*?)\\s*modules?\\b(.*)$`));
    if (cascadeM && /(en cascade|tous|toutes|l'ensemble|un par un|un a un|un à un)/.test(low)) {
      if (openModulesCascade(cascadeM[1])) { mark("modules · cascade"); return; }
    }
    const moduleM = low.match(new RegExp(`^(?:sirius[, ]*)?${OPEN_VERB.source}\\w*(?:[- ]moi)?\\s+(?:le\\s+|la\\s+|l'|mon\\s+|ma\\s+)?module\\s+(.+)$`));
    if (moduleM && openModuleByName(moduleM[1])) { mark("module · ouverture"); return; }

    // 0septdecies) Galerie MYTHOS : « galerie mythos », « montre les personnages », « affiche les modules », « le panthéon », « les dieux »
    if (/(galerie mythos|montre[- ]?(moi)? les personnages|(le\s+)?panth[ée]on des dieux|montre[- ]?(moi)? les dieux|galerie des personnages)/.test(low)
      || /(?:affiche|montre|ouvre|liste|pr[ée]sente)[a-z]*(?:[- ]moi)?\s+(?:les |mes |tes |tous les |la liste des )?modules\b.*$/.test(low)) {
      mark("mythos · galerie");
      setShowMythosGallery(true);
      speakOut("Voici le Panthéon de mes modules.");
      return;
    }
    // 0quindecies) HERACLES# : investigation OSINT « enquête sur X », « vérifie l'email X », « analyse le numéro X », « qui est X »
    if (isCartographieOpenCommand(command) && openModuleByName(command)) {
      mark("cartographie · événements OSIRIS");
      return;
    }
    const domainAnalysis = parseDomainAnalysisCommand(command);
    if (domainAnalysis) {
      mark("heracles · analyse passive de domaine");
      setHeraclesInput(`domain:${domainAnalysis.domain}`);
      setShowHeracles(true);
      const message = domainAnalysis.domain
        ? `J'ouvre HÉRACLÈS pour préparer des recherches passives sur ${domainAnalysis.domain}. Confirme ton autorisation avant de les ouvrir.`
        : "J'ouvre HÉRACLÈS. Indique un domaine que tu possèdes ou que tu es autorisé à vérifier.";
      setText(message);
      speakOut(message);
      return;
    }
    const herM = low.match(/(?:enqu[êe]te|investigue|osint)\s+(?:sur\s+|à propos de\s+)?(.+)/) ||
      low.match(/(?:v[ée]rifie|analyse|contr[ôo]le)\s+(?:l['e]\s*)?(?:email|adresse|mail|pseudo|compte|num[ée]ro|t[ée]l[ée]phone|identit[ée])\s+(?:de\s+)?(.+)/) ||
      low.match(/qui\s+(?:est|se cache derri[èe]re)\s+(.+)/);
    if (herM) {
      mark("heracles · osint");
      setHeraclesInput((herM[1] || "").replace(/[?!.]+$/, "").trim());
      setShowHeracles(true);
      const hm = "HERACLES ouvert. Confirme que ta démarche est légitime, puis lance l'enquête sur ce pseudo.";
      setText(hm); speakOut(hm);
      return;
    }
    // 0atlas) ATLAS# : « montre-moi Paris sur la carte », « carte de Lyon », « montre-moi Paris », « ouvre la carte »
    if (/^(?:ouvre|affiche|montre)(?:[- ]moi)?\s+(?:la\s+)?carte\s*$/.test(low)) {
      mark("atlas · carte");
      setAtlasQuery(""); setAtlasRoute(null); setShowAtlas(true);
      const am = "ATLAS ouvert. Carte et navigation en ligne.";
      setText(am); speakOut(am);
      return;
    }
    const atlasM = low.match(/(?:montre|affiche|mets)(?:[- ]moi)?\s+(.+?)\s+sur\s+(?:la\s+|l')?(?:carte|map|atlas)/) ||
      low.match(/(?:carte|plan)\s+(?:de\s+la\s+|de\s+l'|de\s+|du\s+|des\s+|d')(.+)/) ||
      low.match(/^(?:montre|affiche)[- ]?(?:moi)?\s+(?!.*(?:photo|image|vid[ée]o|film|musique|chanson|fichier|document|m[ée]t[ée]o|heure|date|actualit|news|cortex|panth[ée]on|nexus|oracle|m[ée]moire|archive|module|carte|display|[ée]cran|journal|t[âa]che|script|cl[ée]|code|dossier|galerie|espace|plan[èe]te|syst[èe]me))(?:la ville de\s+|le\s+|la\s+|l')?([a-zà-ÿœ' -]{2,40})$/);
    if (atlasM) {
      const place = (atlasM[1] || "").replace(/[?!.]+$/, "").trim();
      if (place) {
        mark("atlas · carte");
        setAtlasQuery(place); setAtlasRoute(null); setShowAtlas(true);
        const am = `Module ATLAS activé — affichage de ${place} sur la carte.`;
        setText(am); speakOut(am);
        return;
      }
    }
    const atlasNavM = low.match(/(?:emm[èe]ne[- ]moi|conduis[- ]moi|guide[- ]moi)\s+(?:à|a|vers|jusqu'à|au|en)\s+(.+)/);
    if (atlasNavM) {
      mark("atlas · navigation");
      setAtlasRoute({ from: "", to: atlasNavM[1].replace(/[?!.]+$/, "").trim() });
      setAtlasQuery(""); setShowAtlas(true);
      const am = "Module ATLAS activé — calcul du trajet depuis ta position.";
      setText(am); speakOut(am);
      return;
    }
    // 0quaterdecies) ATLAS# itinéraire « itinéraire de X à Y », puis LOCUS# géolocalisation « localise X »
    const routeM = low.match(/(?:itin[ée]raire|trajet|route)\s+(?:de|depuis|entre)\s+(.+?)\s+(?:à|a|vers|jusqu'à|et)\s+(.+)/) ||
      low.match(/combien de temps (?:de|entre|depuis)\s+(.+?)\s+(?:à|a|vers|jusqu'à|et)\s+(.+)/);
    if (routeM) {
      mark("atlas · itinéraire");
      setAtlasRoute({ from: routeM[1].replace(/[?!.]+$/, "").trim(), to: routeM[2].replace(/[?!.]+$/, "").trim() });
      setAtlasQuery(""); setShowAtlas(true);
      const rm = "Module ATLAS activé — calcul de l'itinéraire en cours.";
      setText(rm); speakOut(rm);
      return;
    }
    const locusM = low.match(/(?:localise|g[ée]olocalise|g[ée]ocode)(?:[- ]moi)?\s+(.+)/) ||
      low.match(/o[ùu]\s+(?:se trouve|se situe|est situ[ée]?e?)\s+(?:la\s+|le\s+|l'|les\s+)?(.+)/) ||
      low.match(/(?:donne|trouve|cherche)(?:[- ]moi)?\s+les\s+coordonn[ée]es\s+(?:gps\s+)?(?:de la|de l'|du|des|de|d')?\s*(.+)/);
    if (locusM) {
      mark("locus · géocodage");
      setLocusQuery((locusM[1] || "").replace(/[?!.]+$/, "").trim());
      setShowLocus(true);
      const lm = "Module LOCUS activé — géocodage en cours.";
      setText(lm); speakOut(lm);
      return;
    }
    // 0spotify) « ouvre spotify » : lecteur intégré dans une fenêtre HUD (ne capte pas « lance X sur spotify »)
    if (/(?:ouvre|affiche|montre|lance|d[ée]marre)\s+(?:le\s+|mon\s+)?(?:lecteur\s+|module\s+)?spotify\s*[?!.]*$/.test(low)) {
      mark("spotify · lecteur");
      setShowSpotifyWin(true);
      const m = "Lecteur Spotify ouvert dans le HUD.";
      setText(m); speakOut(m);
      return;
    }
    if (/(?:ferme|quitte|masque)\s+(?:le\s+)?(?:lecteur\s+)?spotify\s*[?!.]*$/.test(low)) {
      mark("spotify · fermeture");
      setShowSpotifyWin(false);
      const m = "Lecteur Spotify fermé.";
      setText(m); speakOut(m);
      return;
    }

    // 0réveil) Réveil matinal : « réveille-moi à 7h30 », « active/désactive le réveil », « ouvre le réveil »
    if (/r[ée]veil/.test(low)) {
      const tm = low.match(/(\d{1,2})\s*(?:h(?:eures?)?|:)\s*(\d{1,2})?/);
      if (tm && /(r[èé]gle|mets?|programme|fixe|cale|r[ée]veille|active|place)/.test(low)) {
        mark("réveil · réglage");
        const h = Math.min(23, parseInt(tm[1], 10) || 0);
        const mn = Math.min(59, parseInt(tm[2] || "0", 10));
        const time = `${String(h).padStart(2, "0")}:${String(mn).padStart(2, "0")}`;
        localStorage.setItem("sirius_reveil", JSON.stringify({ on: true, time }));
        localStorage.removeItem("sirius_reveil_last");
        const m = `Réveil matinal réglé à ${h} heure${h > 1 ? "s" : ""}${mn ? ` ${mn}` : ""}. Je lancerai les infos du jour, la météo et tes mails à cette heure.`;
        setStatus("speaking"); setText(m); speakOut(m);
        return;
      }
      if (/(d[ée]sactive|coupe|annule|enl[èe]ve|arr[êe]te|supprime)/.test(low)) {
        mark("réveil · off");
        let cur = {}; try { cur = JSON.parse(localStorage.getItem("sirius_reveil")) || {}; } catch (e) { /* config illisible */ }
        localStorage.setItem("sirius_reveil", JSON.stringify({ ...cur, on: false }));
        const m = "Réveil matinal désactivé.";
        setStatus("speaking"); setText(m); speakOut(m);
        return;
      }
      if (/(active|allume|remets|r[ée]arme)/.test(low)) {
        mark("réveil · on");
        let cur = { time: "07:30" }; try { cur = { time: "07:30", ...(JSON.parse(localStorage.getItem("sirius_reveil")) || {}) }; } catch (e) { /* config illisible */ }
        localStorage.setItem("sirius_reveil", JSON.stringify({ ...cur, on: true }));
        localStorage.removeItem("sirius_reveil_last");
        const m = `Réveil matinal activé à ${cur.time.replace(":", " heures ")}.`;
        setStatus("speaking"); setText(m); speakOut(m);
        return;
      }
      if (/(ouvre|montre|affiche|configure)/.test(low)) {
        mark("réveil · ouverture");
        setShowReveil(true);
        const m = "Voici la configuration du réveil matinal.";
        setText(m); speakOut(m);
        return;
      }
    }
    // 0webagent) ΣIRIUS Web Agent : « cherche X sur le web/google », « recherche web X et montre-moi »
    const webAgentM = low.match(/(?:cherche|recherche|trouve)(?:[- ]moi)?\s+(.+?)\s+sur\s+(?:le\s+)?(?:web|internet|google|duckduckgo)\b/) ||
      low.match(/(?:recherche|cherche)\s+web\s+(.+)/) ||
      low.match(/(?:fais|lance)\s+une\s+recherche\s+(?:web\s+|internet\s+)?(?:sur|de|pour)\s+(.+)/);
    if (webAgentM) {
      mark("webagent · recherche");
      const q = (webAgentM[1] || "").replace(/\s*(?:et\s+)?montre[- ]?(?:le\s+)?moi.*$/, "").replace(/[?!.]+$/, "").trim();
      if (q) { launchWebAgent(q); return; }
    }
    // 0duodecies) ΣIRIUS WebBrowser : URL directe ou « ouvre le site / la page / navigue vers X »
    const urlM = command.match(/https?:\/\/\S+|www\.\S+|\b[a-z0-9-]{2,}\.(?:com|org|net|fr|io|dev|eu|info|gouv\.fr)(?:\/\S*)?/i);
    const navM = low.match(/(?:navigue vers|ouvre (?:le site|la page)|cherche et ouvre)\s+(.+)/);
    if (urlM || navM) {
      mark("webbrowser");
      launchWebBrowser(urlM ? urlM[0] : navM[1].replace(/[?!.]+$/, "").trim());
      return;
    }
    // 0) Choix musique en attente : « spotify » ou « youtube »
    if (musicChoice) {
      if (/(spotify|spoti)/.test(low)) { const q = musicChoice; setMusicChoice(null); launchMusic(q, "spotify"); return; }
      if (/(youtube|you tube|utube|tube)/.test(low)) { const q = musicChoice; setMusicChoice(null); launchMusic(q, "youtube"); return; }
    }
    // 0bis) Spotify : qu'est-ce qui joue ?
    if (/(qu['’ ]?est[- ]?ce qui (joue|passe)|c['’ ]?est quoi (cette|la) (chanson|musique|morceau)|quel (morceau|titre|chanson)|titre en cours|chanson en cours|qui chante|now playing)/.test(low)) {
      mark("musique · spotify");
      fetchNowPlaying();
      return;
    }
    // 0ter) Tableau analytique des performances
    if (/(tableau|panneau|rapport|affiche|montre|ouvre).{0,15}analytique|analytique|(tes|les) performances|diagnostic (du )?pipeline/.test(low)) {
      mark("analytique");
      setShowAnalytics(true);
      setStatus("speaking");
      const m = "Voici mon tableau analytique de performances.";
      setText(m); speakOut(m);
      return;
    }
    // 0sexies) Médiathèque (fichiers & médias)
    if (/(ouvre|montre|affiche).{0,12}(m[ée]diath[èe]que|mes fichiers|mes documents|mes m[ée]dias)|m[ée]diath[èe]que/.test(low)) {
      mark("médiathèque");
      setShowFiles(true);
      setStatus("speaking");
      const m = "Voici ta médiathèque.";
      setText(m); speakOut(m);
      return;
    }
    // 0quinquies-ter) PLANS# intérieur : « aménage le séjour en style japandi », « décore ma chambre »…
    if (/(am[ée]nage|d[ée]core|d[ée]corer|am[ée]nager)[- ]?(?:moi|nous)?\s+(?:le|la|les|l'|mon|ma|mes|un|une|notre)?\s*(s[ée]jour|salon|chambre|cuisine|pi[eè]ce|salle|bureau|appartement|maison|logement|entr[ée]e|studio|int[ée]rieur)|architecture\s+d['’ ]\s*int[ée]rieur|(ouvre|lance).{0,12}(mode\s+)?int[ée]rieur/.test(low)) {
      mark("plans");
      const direct = /(am[ée]nage|d[ée]core)/.test(low);
      setPlansMode("interieur");
      setPlansPrompt(direct ? command : "");
      setShowPlans(true);
      setStatus("speaking");
      const m = direct ? "Je prépare une proposition d'aménagement." : "J'ouvre l'atelier d'intérieur. Choisis une pièce et une ambiance.";
      setText(m); speakOut(m);
      return;
    }
    // 0quinquies-bis) PLANS# : « dessine-moi le plan d'un garage de 6 sur 4… »
    const planMatch = low.match(/(?:dessine|trace|g[éè]n[èe]re|cr[ée]e|fais|montre)[- ]?(?:moi|nous)?\s*(?:le|un|les|des)?\s*plans?\s+(?:de|d'|du|d'une?|pour)\s*(.+)/);
    if (planMatch || /(ouvre|lance).{0,12}(module\s+)?plans?\b/.test(low)) {
      mark("plans");
      const sujet = planMatch && planMatch[1] ? planMatch[1].trim() : "";
      setPlansMode("structure");
      setPlansPrompt(sujet ? command : "");
      setShowPlans(true);
      setStatus("speaking");
      const m = sujet ? "Très bien, je trace ce plan coté sous tes yeux." : "J'ouvre le module plans. Décris-moi les pièces et leurs dimensions.";
      setText(m); speakOut(m);
      return;
    }
    // 0quinquies) Architecte visuel : « dessine-moi l'architecture de... »
    const archMatch = low.match(/(?:dessine|g[éè]n[èe]re|cr[ée]e|fais|montre)[- ]?(?:moi|nous)?\s*(?:l['e]\s*|une?\s*|le\s*)?(?:architecture|diagramme|sch[ée]ma)\s*(?:de|d'|du|pour)?\s*(.*)/);
    if (archMatch || /(ouvre|lance).{0,10}(architecte|l'architecte)/.test(low)) {
      mark("architecte");
      const sujet = archMatch && archMatch[1] ? archMatch[1].trim() : "";
      setArchitectPrompt(sujet ? command : "");
      setShowArchitect(true);
      setStatus("speaking");
      const m = sujet ? "Très bien, je dessine cette architecture sous tes yeux." : "J'ouvre l'architecte visuel. Décris-moi les pièces et dis-moi ce que tu veux construire.";
      setText(m); speakOut(m);
      return;
    }
    // 0quater) Mode brainstorming (activation / retour normal)
    if (/(mode normal|stop brainstorm|arr[êe]te le brainstorm|fin du brainstorm|quitte le brainstorm|termine le brainstorm)/.test(low)) {
      mark("mode normal");
      switchMode("normal");
      setStatus("speaking");
      const m = "Fin de la séance. Je repasse en mode assistant classique.";
      setText(m); speakOut(m);
      return;
    }
    if (/(mode|active|lance|passe en).{0,14}brainstorm|brainstorming/.test(low)) {
      mark("brainstorming");
      switchMode("brainstorm");
      setStatus("speaking");
      const m = "Mode brainstorming activé. Balance ton idée, je vais la challenger comme un associé.";
      setText(m); speakOut(m);
      return;
    }
    // 1) Ouvrir les réglages / changer le profil
    if (/((change|changer|modifie|modifier|ouvre|ouvrir|affiche|afficher|r[ée]gle).*(profil|r[ée]glage|param[èe]tre|cl[ée]s?))|((mon|mes) (profil|r[ée]glages?|param[èe]tres?|cl[ée]s?))/.test(low)) {
      mark("réglages");
      setShowSetup(true);
      setStatus("idle");
      setText("J'ouvre tes réglages. Tu peux modifier ton profil et tes clés.");
      speakOut("J'ouvre tes réglages.");
      return;
    }
    // 2) Mémoire : effacer
    if (/(oublie tout|oublie moi|efface ta m[ée]moire|vide ta m[ée]moire|efface ce que tu sais|oublie ce que tu sais|efface tout ce que tu sais)/.test(low)) {
      mark("mémoire · effacement");
      saveMemory([]);
      // Réinitialise aussi l'historique côté serveur + nouvelle session
      fetch(`${API}/chat/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId.current }),
      }).catch(() => {});
      sessionId.current = "sirius-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
      setStatus("speaking");
      const m = "C'est fait, j'ai tout effacé. Je ne sais plus rien sur toi.";
      setText(m); speakOut(m);
      return;
    }
 // 3) Mémoire : enregistrer — avant le rappel, car « note ça dans ta mémoire » contient « ta mémoire ».
    const memorize = parseMemorizeCommand(command);
    if (memorize) {
      mark("mémoire · enregistrement");
      const fait = memorize.fact;
      if (!fait) {
        setStatus("speaking");
        const ask = "D'accord. Qu'est-ce que je dois retenir ? Dis par exemple « note ça : ma fille s'appelle Emma ».";
        setText(ask); speakOut(ask);
        return;
      }
      const next = [...memoryRef.current.filter((f) => f.t.toLowerCase() !== fait.toLowerCase()), { t: fait, d: todayStr() }].slice(-30);
      saveMemory(next);
      addPopup({ kind: "memory", titre: "MÉMOIRE ENREGISTRÉE", contenu: fait });
      setStatus("speaking");
      const m = `C'est noté : ${fait}.`;
      setText(m); speakOut(m);
      return;
    }
 // 4) Mémoire : rappeler
    if (/(qu['’ ]?est[- ]?ce que tu sais (sur|de) moi|que sais[- ]?tu (sur|de) moi|qu['’ ]?est[- ]?ce que tu retiens|que retiens[- ]?tu|ta m[ée]moire|tu sais quoi sur moi)/.test(low)) {
      mark("mémoire · rappel");
      setStatus("speaking");
      const m = memoryRef.current.length
        ? `Voici ce que je sais sur toi : ${memoryRef.current.map((f) => f.t).join(". ")}.`
        : "Je ne retiens encore rien sur toi. Dis « note ça dans ta mémoire : … » pour m'apprendre quelque chose.";
      setText(m); speakOut(m);
      return;
    }
    // Ouverture / restauration vocale d'un module : « ouvre la bourse », « affiche thémis »
    const openM = low.match(/^(?:sirius[, ]*)?(?:ouvre|ouvrir|affiche|afficher|montre|montrer|lance|lancer|deploie|deployer|presente|presenter|restaure|restaurer|rouvre)\w*(?:[- ]moi)?\s+(?:le |la |les |l'|mon |ma |une? )?(?:module |fen[êe]tre |panneau )?(.+)$/);
    if (openM && openModuleByName(openM[1])) {
      mark("ouverture module");
      return;
    }
    // Rangement des fenêtres : « range tout », « réduis tout », « minimise les fenêtres »
    if (/(range|ranger|r[ée]duis|r[ée]duire|minimise|ramasse)\b.*\b(tout|toutes? les fen[êe]tres|les fen[êe]tres)/.test(low)) {
      mark("rangement");
      const n = minimizeAll();
      const msg = n === 0 ? "Rien à ranger, aucune fenêtre ouverte." : n === 1 ? "C'est rangé, une fenêtre réduite en pastille." : `C'est rangé, ${n} fenêtres réduites en pastilles.`;
      setText(msg);
      speakOut(msg);
      return;
    }

    // Aucun module ne correspond : on bascule sur la compréhension naturelle.
    await resolveIntent(command);
  };
  handleCommandRef.current = handleCommand;

  // ── HERMES : un gestionnaire par route { module, action, params }. Aucun ne relit le texte brut
  // pour comprendre la demande ; le texte n'est transmis qu'aux services qui en ont besoin comme contenu.
  const say = (message, options) => { setStatus("speaking"); setText(message); speakOut(message, options); };
  const answerRouted = async (text, route, commandId) => {
    const signal = renderVoiceSignal;
    isBusy.current = true;
    try {
      await cloudAnswer(text, { signal, route, commandId });
    } finally {
      if (signal === voiceSessionRef.current.signal && !signal.aborted) {
        isBusy.current = false;
        if (!speakingRef.current) { setStatus("idle"); setVoicePhase("idle"); }
      }
    }
  };
  const askRouteConfirmation = (question, run, route, commandId) => {
    pendingRouteConfirmRef.current = { run, route, commandId };
    say(question);
    return "awaiting_confirmation";
  };
  const ambientVolume = ({ percent, direction }) => {
    const stored = parseFloat(localStorage.getItem("sirius_ambient_volume") || "0.12");
    const current = ambientRef.current ? ambientRef.current.volume : (isNaN(stored) ? 0.12 : stored);
    let next;
    if (Number.isInteger(percent)) next = Math.min(100, Math.max(0, percent)) / 100;
    else if (direction === "max") next = 1;
    else if (direction === "down") next = Math.max(0.02, current - 0.08);
    else next = Math.min(1, current + 0.12);
    next = Math.round(next * 100) / 100;
    localStorage.setItem("sirius_ambient_volume", String(next));
    if (ambientRef.current) ambientRef.current.volume = next;
    say(`Volume de l'ambiance réglé à ${Math.round(next * 100)} pour cent.`);
  };
  const readAlarm = (fallback = {}) => {
    try { return { ...fallback, ...(JSON.parse(localStorage.getItem("sirius_reveil")) || {}) }; } catch (e) { return { ...fallback }; }
  };
  const homeCommand = async (text, route) => {
    setStatus("thinking");
    try {
      const r = await fetch(`${API}/ha/command`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: String(text || "").slice(0, 300).padEnd(2, "."), route }),
      });
      const d = await r.json().catch(() => ({}));
      const m = d.speech || (r.ok ? "Commande domotique traitée." : "Commande domotique refusée.");
      say(m);
      if (d.ok === false && /pas encore connect/.test(m)) setShowKeraunos(true);
      return d.ok ? "succeeded" : "failed";
    } catch (e) {
      say("Le module domotique ne répond pas.");
      return "failed";
    }
  };
  const routedOutlookAction = async (text, route) => {
    setStatus("thinking");
    try {
      const r = await msFetch(`/outlook/intent`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, keys, route }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { say(d.detail || "Action Outlook impossible."); return "failed"; }
      if (d.requiresConfirmation) {
        // Confirmation Graph existante : jeton à usage unique, consommé une seule fois par runOutlookExecute.
        setOutlookChoice({ intent: d.intent, parameters: d.parameters, token: d.actionToken });
        say(d.responseText);
        return "awaiting_confirmation";
      }
      runOutlookExecute(d.intent, d.parameters, null);
      return "accepted";
    } catch (e) {
      say("Microsoft Graph injoignable");
      return "failed";
    }
  };
  const graphLocal = (value) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 19) : null;
  };
  const createOutlookEvent = async ({ title, start, end }) => {
    const from = graphLocal(start);
    const to = end ? graphLocal(end) : graphLocal(new Date(Date.parse(start) + 3600000).toISOString());
    if (!from || !to) { say("Horaire du rendez-vous invalide. Rien n'a été créé."); return "failed"; }
    setStatus("thinking");
    try {
      const r = await msFetch(`/outlook/events`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titre: title, start: from, end: to, tz: "UTC" }),
      });
      const d = await r.json().catch(() => ({}));
      const when = new Date(start);
      say(r.ok
        ? `Rendez-vous créé : ${title}, le ${when.toLocaleDateString("fr-FR")} à ${when.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`
        : (d.detail || "Création impossible"));
      return r.ok ? "succeeded" : "failed";
    } catch (e) {
      say("Microsoft Graph injoignable");
      return "failed";
    }
  };
  const routedChat = (params, { route, commandId, text }) => answerRouted(text, route, commandId);

  routeHandlersRef.current = {
    "ui.OPEN_MODULE": ({ module }) => (openModuleByName(module) ? "succeeded" : (reportModuleOpenFailure(), "failed")),
    "ui.CLOSE_MODULE": ({ module }) => {
      cancelCascadeRef.current();
      if (module) return executeIntent({ action: "close_module", target: module }) ? "succeeded" : (say("Je ne trouve pas cette fenêtre ouverte.", { quick: true }), "failed");
      const name = closeForegroundWindow();
      say(name ? `Je ferme ${name}.` : "Aucune fenêtre ouverte à fermer.", { quick: true });
      return name ? "succeeded" : "failed";
    },
    "ui.MINIMIZE_MODULE": ({ module }) => (executeIntent({ action: "minimize_module", target: module }) ? "succeeded" : (say("Je ne trouve pas cette fenêtre à réduire."), "failed")),
    "ui.MINIMIZE_ALL": () => { executeIntent({ action: "minimize_all" }); return "succeeded"; },
    "ui.OPEN_CASCADE": ({ filter }) => (openModulesCascade(filter || "") ? "succeeded" : (say("Aucun module ne correspond à cette cascade."), "failed")),
    "ui.OPEN_SETTINGS": () => { setShowSetup(true); setStatus("idle"); setText("J'ouvre tes réglages. Tu peux modifier ton profil et tes clés."); speakOut("J'ouvre tes réglages."); return "succeeded"; },
    "ui.READ_DISPLAY": () => { void readOwnDisplay(); },
    "ui.READ_PANEL": ({ target }) => {
      if (!readPanelAloud(target || "")) { say("Je ne trouve pas cette fenêtre à lire."); return "failed"; }
      setStatus("idle");
      setText(target ? `Lecture de « ${target} ».` : "Lecture de la fenêtre.");
      return "succeeded";
    },
    "ui.GALLERY_BACK": () => { setShowGallery(true); setGalleryNav({ type: "back", seq: Date.now() }); },
    "ui.GALLERY_FOLDER": ({ folder }) => { setShowGallery(true); setGalleryNav({ type: "folder", q: folder, seq: Date.now() }); },

    "system.SET_MODE": async ({ mode }) => {
      const d = await setSystemMode(mode, "manual", mode === "normal" ? "" : "activation manuelle");
      const fallback = { safe: "Mode restreint activé.", frugal: "Mode frugal activé : animations réduites, réponses courtes, appels IA limités.", normal: "Retour au fonctionnement normal." }[mode];
      say((d && d.responseText) || fallback);
      return d?.error ? "failed" : "succeeded";
    },
    "system.DIAGNOSTIC": async () => { say(await getSystemDiagnostic()); return "succeeded"; },
    "system.STARTUP_DIAGNOSTIC": () => {
      const message = explainStartupDiagnostic(window.__siriusStartupDiagnostic);
      showOnDisplay({ type: "message", titre: "CONTRÔLES DU DÉMARRAGE", contenu: message });
      speakOut(message);
      return "succeeded";
    },
    "system.VISION": ({ auto }) => {
      if (sysMode === "safe") { say("Vision indisponible en mode de secours."); return "cancelled"; }
      setVisionAuto(Boolean(auto));
      setShowVision(true);
      say(auto ? "Un instant, j'observe ce que tu me montres." : "Module vision activé. J'observe via la caméra dès que tu l'autorises.");
      return "succeeded";
    },
    "voice.STOP_SPEAKING": () => { executeIntent({ action: "stop_reading" }); return "succeeded"; },

    "ambiance.STOP": () => { if (ambientRef.current) ambientRef.current.pause(); say("Musique d'ambiance coupée."); return "succeeded"; },
    "ambiance.PLAY": () => { if (ambientRef.current) ambientRef.current.play().catch(() => {}); say("Musique d'ambiance relancée."); },
    "ambiance.TRACK": ({ track }) => {
      localStorage.setItem("sirius_ambient_track", track);
      if (ambientRef.current) { try { ambientRef.current.pause(); ambientRef.current.src = ""; } catch (e) {} }
      const engine = new AmbientEngine(track);
      const stored = parseFloat(localStorage.getItem("sirius_ambient_volume") || "0.12");
      engine.volume = isNaN(stored) ? 0.12 : stored;
      engine.play().catch(() => {});
      ambientRef.current = engine;
      window.__siriusAmbient = engine;
      say(track === "gregorien" ? "Chant grégorien en ambiance." : "Thème ΣIRIUS en ambiance.");
    },
    "ambiance.VOLUME": (params) => { ambientVolume(params); return "succeeded"; },

    "media.SPOTIFY_OPEN": () => { setShowSpotifyWin(true); say("J'ouvre le lecteur Spotify."); return "succeeded"; },
    "media.SPOTIFY_CLOSE": () => { setShowSpotifyWin(false); say("Lecteur Spotify fermé."); return "succeeded"; },
    "media.NOW_PLAYING": () => { void fetchNowPlaying(); },
    "media.PLAY_MUSIC": ({ query, provider }) => {
      const source = provider || localStorage.getItem("sirius_music_source");
      if (source === "spotify" || source === "youtube") { void launchMusic(query, source); return; }
      setMusicChoice(query);
      say("Spotify ou YouTube ?");
      return "needs_clarification";
    },
    "media.MUSIC_CHOICE": ({ provider }) => {
      if (!musicChoice) { say("Dis-moi d'abord quelle musique lancer."); return "needs_clarification"; }
      const query = musicChoice;
      setMusicChoice(null);
      void launchMusic(query, provider);
    },
    "media.PLATFORM": ({ platform, query }) => { void launchPlatform(platform, query || ""); },

    "info.NEWS_BULLETIN": ({ scope }) => { void launchNewsBulletin({ monde: "international", local: "all" }[scope] || scope || "all"); },
    "info.NEWS": ({ topic }) => { void launchNews(topic || ""); },
    "info.NEWS_PANEL": () => { setShowNews(true); say("Voici le panneau d'actualités."); return "succeeded"; },
    "info.TECH_BULLETIN": () => { void launchTechBulletin(); },
    "info.WEATHER": ({ city }) => { void launchWeather(city || undefined); },
    "info.COUNTRY": ({ country, aspect }) => { void launchCountry(country, aspect || ""); },
    "info.DOCUMENTARY": ({ subject }) => { void launchDocumentary(subject); },
    "info.WORK_BRIEFING": ({ resume }) => {
      if (!runBriefingRef.current) { say("Le briefing de travail n'est pas encore prêt."); return "failed"; }
      if (resume) setShowWorkDossiers(true);
      void runBriefingRef.current();
    },

    "maps.OPEN": () => { setAtlasQuery(""); setAtlasRoute(null); setShowAtlas(true); say("J'ouvre ATLAS."); return "succeeded"; },
    "maps.SHOW_PLACE": ({ place }) => { setAtlasRoute(null); setAtlasQuery(place); setShowAtlas(true); say(`Je te montre ${place} sur la carte.`); return "succeeded"; },
    "maps.NAVIGATE": ({ to }) => { setAtlasRoute({ from: "", to }); setShowAtlas(true); say(`Itinéraire vers ${to}.`); return "succeeded"; },
    "maps.ROUTE": ({ from, to }) => { setAtlasRoute({ from, to }); setShowAtlas(true); say(`Itinéraire de ${from} à ${to}.`); return "succeeded"; },
    "maps.LOCATE": ({ query }) => { setLocusQuery(query); setShowLocus(true); say(`Je localise ${query}.`); return "succeeded"; },

    "web.SEARCH_AGENT": ({ query }) => { void launchWebAgent(query); },
    "web.OPEN_URL": ({ url }) => { void launchWebBrowser(url); },
    "web.UNIFIED_SEARCH": ({ query }) => { void launchUnifiedSearch(query); },

    "osint.INVESTIGATE": ({ target }) => {
      setHeraclesInput(target);
      setShowHeracles(true);
      say(`J'ouvre HÉRACLÈS sur ${target}. Utilise-le uniquement dans un cadre légitime et autorisé.`);
      return "succeeded";
    },
    "osint.DOMAIN": ({ domain }) => {
      setHeraclesInput(domain ? `domain:${domain}` : "");
      setShowHeracles(true);
      say(domain ? `Analyse du domaine ${domain} dans HÉRACLÈS.` : "J'ouvre HÉRACLÈS. Quel domaine veux-tu analyser ?");
      return "succeeded";
    },

    "creative.IMAGE": ({ prompt }) => { void launchImageTask(prompt); },
    "creative.IMAGE_EDIT": ({ prompt }) => { void launchImageTask(prompt, true); },
    "creative.VIDEO": ({ prompt }) => { void launchVideoTask(prompt); },
    "creative.PLANS": ({ mode, subject }) => {
      setPlansMode(mode);
      setPlansPrompt(subject || "");
      setShowPlans(true);
      say(subject ? "Très bien, je prépare ces plans." : "J'ouvre PLANS#. Décris-moi le projet.");
      return "succeeded";
    },
    "creative.ARCHITECT": ({ subject }) => {
      setArchitectPrompt(subject || "");
      setShowArchitect(true);
      say(subject ? "Très bien, je dessine cette architecture sous tes yeux." : "J'ouvre l'architecte visuel. Décris-moi les pièces et dis-moi ce que tu veux construire.");
      return "succeeded";
    },

    "archives.GALLERY": () => { setGalleryNav(null); setShowGallery(true); say("Voici la galerie."); return "succeeded"; },
    "archives.SEARCH": ({ query, kind }) => { void launchArchiveSearch(query, kind || ""); },
    // La suppression pose archiveChoice : rien n'est effacé avant le « oui » de l'utilisateur.
    "archives.DELETE": async ({ query, kind }) => { await launchArchiveDelete(query, kind || ""); return "awaiting_confirmation"; },
    "archives.RENAME": ({ target, name }) => { void launchArchiveRename(target, name); },

    "memory.REMEMBER": ({ fact }) => {
      if (!fact) { say("D'accord. Qu'est-ce que je dois retenir ? Dis par exemple « note ça : ma fille s'appelle Emma »."); return "needs_clarification"; }
      const next = [...memoryRef.current.filter((f) => f.t.toLowerCase() !== fact.toLowerCase()), { t: fact, d: todayStr() }].slice(-30);
      saveMemory(next);
      addPopup({ kind: "memory", titre: "MÉMOIRE ENREGISTRÉE", contenu: fact });
      say(`C'est noté : ${fact}.`);
      return "succeeded";
    },
    "memory.RECALL": () => {
      say(memoryRef.current.length
        ? `Voici ce que je sais sur toi : ${memoryRef.current.map((f) => f.t).join(". ")}.`
        : "Je ne retiens encore rien sur toi. Dis « note ça dans ta mémoire : … » pour m'apprendre quelque chose.");
      return "succeeded";
    },
    "memory.FORGET_ALL": (params, { route, commandId }) => askRouteConfirmation(
      "Tu veux vraiment que j'efface toute ma mémoire sur toi ? Dis oui pour confirmer.",
      () => {
        saveMemory([]);
        fetch(`${API}/chat/reset`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: sessionId.current }),
        }).catch(() => {});
        sessionId.current = "sirius-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
        say("C'est fait, j'ai tout effacé. Je ne sais plus rien sur toi.");
        return "succeeded";
      },
      route, commandId,
    ),

    "mail.BRIEFING": () => { void fetchEmailBriefing(); },
    "mail.OPEN": ({ provider }) => {
      if (provider === "outlook") { void launchOutlookMail(); return; }
      try { window.open("https://mail.google.com", "_blank"); } catch (e) { /* popup bloquée */ }
      say("J'ouvre ta boîte Gmail dans un nouvel onglet.");
      return "succeeded";
    },
    "mail.READ_ALOUD": ({ provider }) => { void (provider === "gmail" ? readGmailAloud(false) : readMailAloud()); },
    "mail.SHOW_INBOX": ({ provider }) => { void (provider === "gmail" ? readGmailAloud(true) : launchOutlookMail()); },
    // runEmailAction garde sa confirmation propre (archiver / supprimer / répondre) via pendingEmailAction.
    "mail.ACT_ON_MESSAGE": ({ ordinal, operation, reply_text: replyText }) => {
      const list = lastEmailBriefingRef.current || [];
      const mail = ordinal <= list.length ? list[ordinal - 1] : null;
      void runEmailAction(operation, mail, replyText || "");
      if (!mail) return "failed";
      return ["archive", "delete", "reply"].includes(operation) ? "awaiting_confirmation" : "accepted";
    },
    "mail.SENDER_RULE": ({ email, category }) => { void setEmailSenderRule(email, category); },
    "mail.COMPOSE": ({ recipient, provider }) => { void startGuidedEmailCompose(recipient || null, provider || ""); },
    "mail.CONNECT": ({ provider }) => { if (provider === "google") connectGoogle(); else connectOutlook(); },
    "mail.CONTACTS": ({ provider, query }) => { void (provider === "google" ? launchGoogleContacts(query || "") : launchOutlookContacts(query || "")); },
    "mail.OUTLOOK_ACTION": (params, { route, text }) => routedOutlookAction(text, route),

    "agenda.OUTLOOK_OPEN": () => { void launchOutlookAgenda(); },
    "agenda.OUTLOOK_CREATE": (params, { route, commandId }) => {
      const when = new Date(params.start);
      return askRouteConfirmation(
        `Je crée « ${params.title} » dans Outlook le ${when.toLocaleDateString("fr-FR")} à ${when.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}. Tu confirmes ?`,
        () => createOutlookEvent(params),
        route, commandId,
      );
    },
    // Agenda ΣIRIUS : le serveur (CHRONOS) applique sa propre confirmation et son anti-doublon.
    "agenda.*": routedChat,

    "home.*": (params, { route, text }) => homeCommand(text, route),

    "haccp.OPEN": () => { setHaccp({ sujet: "", auto: false }); say("Module HACCP ouvert — hygiène et sécurité alimentaire."); return "succeeded"; },
    "haccp.ANALYZE": ({ subject }) => { setHaccp({ sujet: subject, auto: true }); say(`Analyse HACCP : ${subject}.`); return "succeeded"; },
    "haccp.PRINT_DLC": async (params) => {
      const pending = dlcLabelPendingRef.current;
      dlcLabelPendingRef.current = null;
      setText("Étiquette DLC : préparation…");
      setStatus("thinking");
      const outcome = await printRoutedDlc(params, { pending });
      if (outcome.lastPrint) lastLabelPrintRef.current = outcome.lastPrint;
      if (outcome.needsProduct) dlcLabelPendingRef.current = { count: outcome.count };
      showOnDisplay({ type: "message", titre: "ÉTIQUETTES DLC", contenu: outcome.message });
      say(outcome.message);
      if (outcome.needsProduct) return "needs_clarification";
      if (!outcome.lastPrint) return "failed";
      const { status, transport } = outcome.lastPrint;
      return { status: outcome.status, detail: outcome.detail || `impression ${transport || "non attribuée"} : ${status}` };
    },
    "haccp.*": routedChat,

    "work.*": routedChat,
    "finance.*": routedChat,

    "business.THEMIS_REPORT": async () => {
      try {
        const r = await fetch(`${API}/themis/bilan`);
        const d = await r.json();
        say(r.ok && d.speech ? d.speech : "Le bilan financier est indisponible pour le moment.");
        return r.ok && d.speech ? "succeeded" : "failed";
      } catch {
        say("Le module comptable de Thémis est injoignable.");
        return "failed";
      }
    },
    "business.THEMIS_OPEN": () => { setShowThemis(true); return "succeeded"; },
    "business.AGORA_PIPELINE": () => { setShowAgora(true); say("Voici ton pipeline commercial AGORA."); return "succeeded"; },
    "business.AGORA_ADVICE": ({ question }) => { void launchAgora(question || ""); },
    "business.PROMO": () => { setShowPromo(true); say("J'ouvre le storyboard PROMO#."); return "succeeded"; },
    "business.TRAILER": () => { setShowTrailer(true); say("J'ouvre le module bande-annonce."); return "succeeded"; },
    "business.PACKAGER": ({ auto_install: autoInstall }) => { setPackagerAutoInstall(Boolean(autoInstall)); setShowPackager(true); say("J'ouvre le packager."); return "succeeded"; },

    "alarm.SET": ({ hour, minute }) => {
      const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      localStorage.setItem("sirius_reveil", JSON.stringify({ on: true, time }));
      localStorage.removeItem("sirius_reveil_last");
      say(`Réveil matinal réglé à ${hour} heure${hour > 1 ? "s" : ""}${minute ? ` ${minute}` : ""}. Je lancerai les infos du jour, la météo et tes mails à cette heure.`);
      return "succeeded";
    },
    "alarm.ENABLE": () => {
      const current = readAlarm({ time: "07:30" });
      localStorage.setItem("sirius_reveil", JSON.stringify({ ...current, on: true }));
      localStorage.removeItem("sirius_reveil_last");
      say(`Réveil matinal activé à ${current.time.replace(":", " heures ")}.`);
      return "succeeded";
    },
    "alarm.DISABLE": () => {
      localStorage.setItem("sirius_reveil", JSON.stringify({ ...readAlarm(), on: false }));
      say("Réveil matinal désactivé.");
      return "succeeded";
    },
    "alarm.OPEN": () => { setShowReveil(true); say("Voici la configuration du réveil matinal."); return "succeeded"; },

    "assistant.CHAT": routedChat,
    "assistant.CLARIFY": ({ question }) => { say(question); return "needs_clarification"; },
    "assistant.DISPLAY_QUESTION": async (params, { text }) => {
      const dispCtx = window.__siriusDisplayFile;
      if (!dispCtx) { say("Aucun fichier n'est affiché dans ΣIRIUS Display."); return "failed"; }
      const dispChat = window.__siriusDisplayChat || [];
      setStatus("thinking");
      setText(`ΣIRIUS interroge ${dispCtx.name}…`);
      try {
        const r = await fetch(`${API}/display/ask`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: text, context: dispCtx, keys, history: dispChat.slice(-8) }),
        });
        const d = await r.json().catch(() => ({}));
        const msg = r.ok && d.answer ? d.answer : (d.detail || "Je n'arrive pas à interroger le fichier affiché.");
        if (r.ok && d.answer) {
          window.__siriusDisplayChat = [...dispChat, { role: "user", content: text }, { role: "assistant", content: msg }].slice(-12);
        }
        say(msg);
        return r.ok && d.answer ? "succeeded" : "failed";
      } catch {
        say("Le module d'interrogation du fichier est injoignable.");
        return "failed";
      }
    },
    "assistant.SET_CONVERSATION_MODE": ({ mode }) => {
      switchMode(mode);
      say(mode === "brainstorm"
        ? "Mode brainstorming activé. Balance ton idée, je vais la challenger comme un associé."
        : "Fin de la séance. Je repasse en mode assistant classique.");
      return "succeeded";
    },
  };

  const sendCommand = useCallback((e) => {
    if (e) e.preventDefault();
    const text = cmd.trim();
    if (!text) return;
    cancelSpeech();
    speakingRef.current = false;
    processCommand(text);
    setCmd("");
  }, [cmd, processCommand]);

  // Enregistrement du profil + clés (1er lancement ou modification)
  const handleSetupComplete = useCallback((newProfile, newKeys) => {
    setProfile(newProfile);
    setKeys(newKeys);
    localStorage.setItem("sirius_profile", JSON.stringify(newProfile));
    saveApiKeys(newKeys);
    fetch(`${API}/auth/profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newProfile.name }),
    }).catch(() => {});
    setShowSetup(false);
    setShowGettingStarted(true);
    setText(`${greetByPhase(newProfile.name)} Choisissez une fonction pour commencer.`);
  }, []);
  
  // ---- Reconnaissance vocale navigateur (Web Speech API) ----
  const handleTranscript = useCallback((transcript, isFinal, { requireWakeWord = false, speakerVerified = false } = {}) => {
    if ((autoMicRef.current || conversationMicRef.current || handsFreeRef.current?.active)
      && !pttRef.current && !speakerVerified) {
      setVoiceValidation("rejected");
      setVoiceMessage("Commande ignorée : voix non vérifiée. Utilisez le bouton maintenu.");
      return false;
    }
    if (String(transcript || "").trim()) {
      lastActivityRef.current = Date.now();
      window.dispatchEvent(new CustomEvent("sirius:activity"));
    }
    if (speakingRef.current) return false; // Sirius parle → on ignore (évite l'écho)
    const normalizedTranscript = normalizeVoiceTranscript(transcript).trim();
    setVoiceTranscript(normalizedTranscript);
    if (!isFinal) {
      setStatus("listening");
      setText(normalizedTranscript);
      return false;
    }
    const command = extractVoiceCommand(normalizedTranscript, { requireWakeWord });
    if (!command) {
      setStatus(micOnRef.current ? "listening" : "idle");
      setVoicePhase(micOnRef.current ? "listening" : "idle");
      const missingWakeWord = requireWakeWord && !startsWithVoiceWakeWord(normalizedTranscript);
      const feedback = missingWakeWord
        ? "En mode mains-libres, dis « ΣIRIUS » puis ta demande."
        : "Je t'écoute : dis ta demande.";
      setText(feedback);
      setVoiceMessage(missingWakeWord
        ? `Reconnu : « ${normalizedTranscript} ». Dis « ΣIRIUS » puis ta demande.`
        : `Reconnu : « ${normalizedTranscript} ». Dis ta demande complète.`);
      return false;
    }
    processCommand(command);
    return true;
  }, [processCommand]);

  // Référence stable vers handleTranscript pour la reconnaissance vocale
  const handleTranscriptRef = useRef(null);
  handleTranscriptRef.current = handleTranscript;

  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    let disposed = false;
    const controller = createNativeHandsFree({
      onState: ({ phase, message, speakerVerified, speakerRejected }) => {
        if (disposed) return;
        if (phase === "diagnostic-error") {
          setVoiceMessage(message || "Conservation audio locale interrompue.");
          return;
        }
        setHandsFreePhase(phase);
        if (phase === "ready") {
          setVoicePhase("listening");
          setVoiceValidation((current) => message && current === "rejected" ? current : "idle");
          setVoiceMessage("");
        } else if (phase === "opening") {
          setVoicePhase("checking");
          setVoiceValidation("idle");
          setVoiceMessage("");
        } else if (phase === "speech") {
          setVoicePhase("listening");
        } else if (phase === "verifying") {
          setVoicePhase("verifying");
          setVoiceValidation("idle");
          setVoiceMessage("");
        } else if (phase === "transcribing") {
          setVoicePhase("transcribing");
          setVoiceValidation(speakerVerified === true ? "verified" : "idle");
        } else if (phase === "error") {
          setVoicePhase("error");
          setVoiceValidation("idle");
        } else if (phase === "stopped") {
          setVoicePhase((current) => ["checking", "listening", "verifying", "transcribing"].includes(current) ? "idle" : current);
          setVoiceValidation("idle");
        } else if (phase === "paused") {
          setVoicePhase((current) => ["checking", "verifying", "transcribing"].includes(current) ? "idle" : current);
        }
        if (speakerRejected === true) setVoiceValidation("rejected");
        if (message) setVoiceMessage(message);
      },
      onTranscript: (transcript) => {
        if (!disposed) {
          setVoicePhase("idle");
          handleTranscriptRef.current(transcript, true, { speakerVerified: true });
        }
      },
      groqKey: () => {
        const keys = loadApiKeys() || {};
        return (keys.groq_key || keys.groq || "").trim();
      },
      vocabulary: () => enabledVoiceVocabulary(voiceProfileUserRef.current),
    });
    handsFreeRef.current = controller;
    controller.available().then(({ available }) => {
      if (!disposed) setHandsFreeAvailable(available);
    }).catch((error) => {
      console.warn("Disponibilité du microphone natif :", error);
      if (!disposed) setVoiceMessage(`Micro natif indisponible : ${error.message}`);
    });
    const stopOnBackground = () => {
      if (document.hidden) void controller.stop().catch((error) => {
        if (!disposed) setVoiceMessage(`Arrêt du micro natif impossible : ${error.message}`);
      });
    };
    document.addEventListener("visibilitychange", stopOnBackground);
    return () => {
      disposed = true;
      handsFreeRef.current = null;
      document.removeEventListener("visibilitychange", stopOnBackground);
      void controller.stop().catch((error) => console.error("Arrêt du micro natif :", error));
    };
  }, []);

  useEffect(() => {
    void handsFreeRef.current?.setBlocked(
      booting || showSetup || windowHidden || pttActive || speakingRef.current || isBusy.current
      || ["thinking", "preparing", "speaking", "verifying", "transcribing", "requesting"].includes(voicePhase)
      || status === "thinking" || status === "speaking"
    );
  });

  const startServerListening = useCallback(async (preserveFeedback = false) => {
    if (serverRecorderRef.current || micOnRef.current || microphoneStartPendingRef.current || speakingRef.current) return;
    if (Date.now() < microphoneRequestCooldownRef.current) return;
    setVoiceValidation((current) => preserveFeedback && current === "rejected" ? current : "idle");
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setText("L'enregistrement vocal n'est pas disponible sur cet appareil.");
      setStatus("idle");
      setVoicePhase("idle");
      setVoiceMessage("Enregistrement vocal indisponible sur cet appareil.");
      autoMicRef.current = false;
      conversationMicRef.current = false;
      setAutoMic(false);
      return;
    }
    microphoneStartPendingRef.current = true;
    voiceSessionRef.current.resume();
    if (!preserveFeedback) setVoiceMessage("");
    setVoicePhase("requesting");
    const voiceSignal = voiceSessionRef.current.signal;
    const session = ++microphoneSessionRef.current;
    const pushToTalk = pttRef.current;
    const protectedCapture = !pushToTalk;
    const retryHandsFree = () => {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = scheduleHandsFreeRetry(
        () => autoMicRef.current && session === microphoneSessionRef.current
          && !speakingRef.current && !micOnRef.current && !pttRef.current
          && !microphoneStartPendingRef.current && !!startListenRef.current,
        () => startListenRef.current(true),
      );
    };
    // En conversation, une panne passagère relance l'écoute au lieu d'éteindre le micro.
    const stopOrRetryConversation = (error, message) => {
      if (isPermanentVoiceError(error)) voiceIdentityReadyUntilRef.current = 0;
      if (autoMicRef.current && !pushToTalk && !isPermanentVoiceError(error)
        && conversationFailuresRef.current < CONVERSATION_MAX_RETRIES) {
        const attempt = ++conversationFailuresRef.current;
        setVoiceMessage(`${message} Nouvel essai automatique (${attempt}/${CONVERSATION_MAX_RETRIES})…`);
        clearTimeout(autoListenTimerRef.current);
        autoListenTimerRef.current = setTimeout(() => {
          if (autoMicRef.current && !pttRef.current && !speakingRef.current && !micOnRef.current
            && !microphoneStartPendingRef.current && startListenRef.current) startListenRef.current(true);
        }, CONVERSATION_RETRY_MS * attempt);
        return;
      }
      setVoiceMessage(message);
      autoMicRef.current = false;
      conversationMicRef.current = false;
      setAutoMic(false);
    };
    try {
      if (protectedCapture && Date.now() >= voiceIdentityReadyUntilRef.current) {
        setVoicePhase("checking");
        await requireVoiceIdentity({ signal: voiceSignal });
        if (voiceSignal.aborted || session !== microphoneSessionRef.current) return;
        voiceIdentityReadyUntilRef.current = Date.now() + 5 * 60 * 1000;
        setVoicePhase("requesting");
      }
      const stream = await requestMicrophoneStream(navigator.mediaDevices, () =>
        session === microphoneSessionRef.current && !speakingRef.current
        && (!pushToTalk || pttRef.current), microphoneConstraints(Capacitor.getPlatform()));
      if (!stream) {
        if (!voiceSignal.aborted) { setVoicePhase("idle"); setStatus("idle"); }
        return;
      }
      serverRecorderStreamRef.current = stream;
      const preferredType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, preferredType ? { mimeType: preferredType } : undefined);
      const chunks = [];
      const savedKeys = loadApiKeys() || {};
      const userGroqKey = (savedKeys.groq_key || savedKeys.groq || "").trim();
      let streamStt = null;
      let streamSttFailed = false;
      const streamSttPromise = protectedCapture ? Promise.resolve(null) : connectStreamingStt({
        contentType: recorder.mimeType || "audio/webm",
        groqKey: userGroqKey,
        signal: voiceSignal,
        vocabulary: enabledVoiceVocabulary(voiceProfileUserRef.current),
      }).then((connection) => {
        if (!connection) {
          streamSttFailed = true;
          return null;
        }
        if (discardServerRecordingRef.current || voiceSignal.aborted || session !== microphoneSessionRef.current) {
          connection.close();
          return null;
        }
        streamStt = connection;
        serverStreamSttRef.current = connection;
        for (const chunk of chunks) {
          if (!connection.send(chunk)) {
            streamSttFailed = true;
            break;
          }
        }
        return connection;
      }).catch((error) => {
        streamSttFailed = true;
        if (!voiceSignal.aborted) {
          console.warn("Flux STT indisponible ; repli sur l'envoi audio classique.", error);
        }
        return null;
      });
      discardServerRecordingRef.current = false;
      serverRecorderRef.current = recorder;
      serverRecorderStreamRef.current = stream;
      recorder.ondataavailable = (event) => {
        if (event.data?.size) {
          chunks.push(event.data);
          if (streamStt && !streamStt.send(event.data)) streamSttFailed = true;
        }
      };
      recorder.onstop = async () => {
        if (serverRecorderRef.current !== recorder) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const silenceWatcher = serverSilenceCleanupRef.current;
        silenceWatcher?.();
        serverSilenceCleanupRef.current = null;
        clearTimeout(serverRecorderTimerRef.current);
        serverRecorderTimerRef.current = null;
        serverRecorderRef.current = null;
        serverRecorderStreamRef.current = null;
        stream.getTracks().forEach((track) => track.stop());
        setCaptureMicOn(false);
        micOnRef.current = false;
        window.__siriusMicOn = false;
        setMicOn(false);
        if (discardServerRecordingRef.current || voiceSignal.aborted) {
          streamStt?.close();
          serverStreamSttRef.current = null;
          if (!voiceSignal.aborted) {
            setStatus((current) => (current === "listening" ? "idle" : current));
            setVoicePhase("idle");
          }
          return;
        }
        if (!pushToTalk && silenceWatcher?.heardSpeech && !silenceWatcher.heardSpeech()) {
          discardServerRecordingRef.current = true;
          streamStt?.close();
          serverStreamSttRef.current = null;
          setStatus("idle");
          setVoicePhase("idle");
          setVoiceMessage("Aucune parole détectée dans cet enregistrement. Réessayez près du microphone.");
          retryHandsFree();
          return;
        }
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 800) {
          discardServerRecordingRef.current = true;
          streamStt?.close();
          serverStreamSttRef.current = null;
          setText("Je n'ai pas reçu assez de son. Rapproche-toi du microphone et réessaie.");
          setStatus("idle");
          setVoicePhase("idle");
          setVoiceMessage("Pas assez de son. Réessayez près du microphone.");
          retryHandsFree();
          return;
        }
        setStatus("thinking");
        setVoicePhase(protectedCapture ? "verifying" : "transcribing");
        if (!protectedCapture) setText("Transcription vocale ΣIRIUS en cours...");
        try {
          if (protectedCapture) {
            setVoiceValidation("idle");
            setVoiceMessage("");
            const identity = await verifyVoiceIdentity(blob, { signal: voiceSignal });
            if (voiceSignal.aborted || session !== microphoneSessionRef.current) return;
            if (identity.verified !== true) {
              setVoiceValidation("rejected");
              setVoiceMessage(identity.message || "Vérification vocale non validée : demande ignorée.");
              setStatus("idle");
              setVoicePhase("rejected");
              retryHandsFree();
              return;
            }
            setVoiceValidation("verified");
            setVoicePhase("transcribing");
            setText("Transcription vocale ΣIRIUS en cours...");
          }
          await streamSttPromise;
          if (voiceSignal.aborted || session !== microphoneSessionRef.current) return;
          let payload = null;
          if (streamStt && !streamSttFailed) {
            try {
              payload = await streamStt.finish();
            } catch (error) {
              if (error.fromServer) throw error;
              console.warn("Flux STT interrompu ; repli sur l'envoi audio classique.", error);
            }
          }
          if (!payload) {
            streamStt?.close();
            const form = new FormData();
            const extension = blob.type.includes("mp4") ? "m4a" : "webm";
            form.append("file", blob, `sirius-voice.${extension}`);
            if (userGroqKey) form.append("groq_key", userGroqKey);
            const response = await requestTranscription(form, { signal: voiceSignal, vocabulary: enabledVoiceVocabulary(voiceProfileUserRef.current) });
            payload = response.data;
            if (!response.ok) throw new Error(payload.detail || "Transcription vocale impossible.");
          }
          if (serverStreamSttRef.current === streamStt) serverStreamSttRef.current = null;
          if (voiceSignal.aborted || session !== microphoneSessionRef.current) return;
          const rawTranscript = (payload.text || payload.transcript || "").trim();
          const transcript = isWhisperHallucination(rawTranscript) ? "" : rawTranscript;
          conversationFailuresRef.current = 0;
          if (!transcript) {
            setText("Je n'ai pas distingué de parole. Réessayez plus près du microphone.");
            setStatus("idle");
            setVoicePhase("rejected");
            setVoiceMessage("Aucune parole distinguée. Réessayez près du microphone.");
            retryHandsFree();
            return;
          }
          if (!handleTranscriptRef.current(transcript, true, {
            requireWakeWord: autoMicRef.current && !conversationMicRef.current && !pushToTalk,
            speakerVerified: protectedCapture,
          })) retryHandsFree();
        } catch (error) {
          if (serverStreamSttRef.current === streamStt) serverStreamSttRef.current = null;
          streamStt?.close();
          if (voiceSignal.aborted) return;
          console.error("Erreur transcription ΣIRIUS :", error);
          setVoiceValidation("idle");
          setText(error.message || "La transcription vocale ΣIRIUS est indisponible.");
          setStatus("idle");
          setVoicePhase("error");
          stopOrRetryConversation(error, error.message || "Transcription indisponible — réessayez.");
        }
      };
      recorder.onerror = () => {
        if (voiceSignal.aborted || serverRecorderRef.current !== recorder) return;
        streamStt?.close();
        serverStreamSttRef.current = null;
        serverSilenceCleanupRef.current?.();
        serverSilenceCleanupRef.current = null;
        discardServerRecordingRef.current = true;
        setText("L'enregistrement du microphone a été interrompu.");
        setStatus("idle");
        setVoicePhase("idle");
        stopOrRetryConversation(null, "Enregistrement du microphone interrompu.");
        clearTimeout(serverRecorderTimerRef.current);
        serverRecorderTimerRef.current = null;
        micOnRef.current = false;
        setCaptureMicOn(false);
        window.__siriusMicOn = false;
        setMicOn(false);
        serverRecorderRef.current = null;
        serverRecorderStreamRef.current = null;
        stream.getTracks().forEach((track) => track.stop());
      };
      recorder.onstart = () => {
        if (voiceSignal.aborted || session !== microphoneSessionRef.current
          || serverRecorderRef.current !== recorder || recorder.state !== "recording") return;
        if (pushToTalk) pttBeep(false);
        setVoiceTranscript("");
        micOnRef.current = true;
        window.__siriusMicOn = true;
        setMicOn(true);
        setCaptureMicOn(true);
        setStatus("listening");
        setVoicePhase("listening");
        setText("Je t'écoute. Cet extrait audio sera envoyé au serveur ΣIRIUS pour transcription.");
      };
      recorder.start(250);
      if (!pushToTalk) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
          try {
            serverSilenceCleanupRef.current = stopRecorderAfterSilence(stream, recorder, AudioContextClass);
          } catch (error) {
            console.warn("Détection du silence indisponible ; capture limitée à 15 secondes.", error);
          }
        }
      }
      serverRecorderTimerRef.current = setTimeout(() => {
        if (serverRecorderRef.current === recorder && recorder.state === "recording") recorder.stop();
      }, 15000);
    } catch (error) {
      if (voiceSignal.aborted) return;
      console.error("Impossible d'ouvrir le microphone :", error);
      clearTimeout(serverRecorderTimerRef.current);
      serverRecorderTimerRef.current = null;
      micOnRef.current = false;
      window.__siriusMicOn = false;
      setMicOn(false);
      setCaptureMicOn(false);
      serverRecorderRef.current = null;
      serverStreamSttRef.current?.close();
      serverStreamSttRef.current = null;
      if (serverRecorderStreamRef.current) {
        serverRecorderStreamRef.current.getTracks().forEach((track) => track.stop());
        serverRecorderStreamRef.current = null;
      }
      const captureError = error?.name === "NotAllowedError"
        ? "Accès au micro refusé. Autorisez le microphone dans les paramètres de ΣIRIUS."
        : error.message || "Impossible d'ouvrir le microphone sur cet appareil.";
      setText(captureError);
      setStatus("idle");
      setVoicePhase("error");
      if (isPermanentVoiceError(error) || !autoMicRef.current) microphoneRequestCooldownRef.current = Date.now() + 5000;
      stopOrRetryConversation(error, captureError);
    } finally {
      microphoneStartPendingRef.current = false;
    }
  }, []);

  // Arrête l'écoute en cours
  const stopListening = useCallback(() => {
    stopNativeCaptureRef.current();
    microphoneSessionRef.current += 1;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (phraseSilenceTimerRef.current) {
      clearTimeout(phraseSilenceTimerRef.current);
      phraseSilenceTimerRef.current = null;
    }
    const serverRecorder = serverRecorderRef.current;
    if (serverRecorder) {
      discardServerRecordingRef.current = true;
      serverRecorderRef.current = null;
      if (serverRecorder.state !== "inactive") serverRecorder.stop();
    }
    serverStreamSttRef.current?.close();
    serverStreamSttRef.current = null;
    serverSilenceCleanupRef.current?.();
    serverSilenceCleanupRef.current = null;
    clearTimeout(serverRecorderTimerRef.current);
    serverRecorderTimerRef.current = null;
    if (serverRecorderStreamRef.current) {
      serverRecorderStreamRef.current.getTracks().forEach((track) => track.stop());
      serverRecorderStreamRef.current = null;
    }
    micOnRef.current = false;
    window.__siriusMicOn = false;
    setMicOn(false);
    setCaptureMicOn(false);
    if (rec) {
      rec.onend = null;
      rec.onerror = null;
      rec.onresult = null;
      rec.onstart = null;
      try { rec.abort(); } catch (e) { console.warn("Arrêt de la reconnaissance vocale :", e); }
    }
    setStatus((current) => (current === "listening" ? "idle" : current));
  }, []);
  stopCaptureRef.current = stopListening;

  const stopVoice = useCallback(() => {
    void handsFreeRef.current?.stop().catch((error) => setVoiceMessage(`Arrêt du micro natif impossible : ${error.message}`));
    voiceSessionRef.current.stop();
    autoMicRef.current = false;
    conversationMicRef.current = false;
    setAutoMic(false);
    clearTimeout(autoListenTimerRef.current);
    clearTimeout(window._siriusTTSTimer);
    pttRef.current = false;
    setPttActive(false);
    setResumedCommand(null);
    stopListening();
    stopInterruptListenerRef.current();
    cancelSpeech();
    voiceSeriesPendingRef.current = false;
    speakingRef.current = false;
    isBusy.current = false;
    setVoiceValidation("idle");
    setVoicePhase("idle");
    setStatus("idle");
    setVoiceMessage("Écoute et réponse interrompues. Une action déjà envoyée peut avoir été exécutée ; vérifiez son résultat.");
  }, [stopListening]);
  stopVoiceRef.current = stopVoice;
  const voiceAccount = authUser?.user_id || authUser?.id || authUser?._id || authUser?.email || "";
  useEffect(() => {
    voiceIdentityReadyUntilRef.current = 0;
    conversationFailuresRef.current = 0;
  }, [voiceAccount]);
  useEffect(() => () => stopVoice(), [voiceAccount, stopVoice]);
  useEffect(() => {
    lastBulletinRef.current = null;
  }, [voiceAccount]);
  const changeAndroidRecognition = useCallback((mode) => {
    stopVoice();
    nativeUnavailableRef.current = false;
    localStorage.setItem("sirius_android_stt", mode);
    setAndroidRecognition(mode);
    setVoiceMessage(mode === "native"
      ? "Test Android local activé. Le serveur prend le relais si le français local est indisponible."
      : "Transcription serveur activée.");
  }, [stopVoice]);
  useEffect(() => {
    if (voiceSessionRef.current.stopped) {
      voiceSessionRef.current.resume();
      refreshVoiceSession((revision) => revision + 1);
    }
    return () => {
      voiceSessionRef.current.stop();
      autoMicRef.current = false;
      clearTimeout(autoListenTimerRef.current);
      clearTimeout(window._siriusTTSTimer);
      pttRef.current = false;
      voiceSeriesPendingRef.current = false;
      stopListening();
      stopInterruptListenerRef.current();
      cancelSpeech();
    };
  }, [stopListening]);

  const shutdownSirius = useCallback(async () => {
    if (isShuttingDown || !isLocalDevServer) return;

    setIsShuttingDown(true);
    cancelSpeech();
    stopListening();
    if (ambientRef.current) ambientRef.current.pause();
    setStatus("idle");
    setText("Extinction sécurisée de ΣIRIUS en cours...");

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch("/__sirius/shutdown", {
        method: "POST",
        headers: { "X-Sirius-Shutdown": "1" },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Le contrôleur d'arrêt a répondu ${response.status}.`);
      }
      setText("ΣIRIUS s'éteint. Tu pourras le relancer depuis l'icône du Bureau.");
    } catch (error) {
      console.error("Impossible d'éteindre ΣIRIUS.", error);
      setIsShuttingDown(false);
      setText("L'extinction automatique a échoué. Fermez les consoles ΣIRIUS Backend et ΣIRIUS Frontend.");
    } finally {
      clearTimeout(timeoutId);
    }
  }, [isLocalDevServer, isShuttingDown, stopListening]);

  const exitMobileApp = useCallback(async () => {
    setAppCloseError("");
    cancelSpeech();
    stopListening();
    if (ambientRef.current) ambientRef.current.pause();
    try {
      await CapacitorApp.exitApp();
    } catch (error) {
      console.error("Impossible de quitter ΣIRIUS.", error);
      setAppCloseError("Impossible de quitter ΣIRIUS. Réessayez ou utilisez les commandes de navigation Android.");
    }
  }, [stopListening]);

  const stopNativeCapture = useCallback(() => {
    if (!nativeRecognitionRef.current.active && !nativeStartingRef.current) return;
    microphoneSessionRef.current += 1;
    nativeStartingRef.current = false;
    void nativeRecognitionRef.current.cancel().catch((error) => {
      setVoiceMessage(`Arrêt du microphone Android impossible : ${error.message}`);
    });
    micOnRef.current = false;
    window.__siriusMicOn = false;
    setMicOn(false);
    setCaptureMicOn(false);
  }, []);
  stopNativeCaptureRef.current = stopNativeCapture;

  const startNativeListening = useCallback(async (preserveFeedback = false) => {
    if (nativeStartingRef.current || micOnRef.current || speakingRef.current || pttRef.current) return;
    nativeStartingRef.current = true;
    const session = ++microphoneSessionRef.current;
    const signal = voiceSessionRef.current.signal;
    const started = performance.now();
    const isCurrent = () => !signal.aborted && session === microphoneSessionRef.current;
    if (!preserveFeedback) setVoiceMessage("");
    if (!isBusy.current) setVoicePhase("requesting");
    const retry = () => {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = setTimeout(() => {
        if (autoMicRef.current && isCurrent() && !speakingRef.current && !micOnRef.current) {
          startListenRef.current?.(true);
        }
      }, 500);
    };
    try {
      const transcript = await nativeRecognitionRef.current.listen({
        signal,
        onEvent: ({ phase, text }) => {
          if (!isCurrent()) return;
          if (phase === "listening") {
            micOnRef.current = true;
            window.__siriusMicOn = true;
            setMicOn(true);
            setCaptureMicOn(true);
          }
          if (text) setVoiceTranscript(normalizeVoiceTranscript(text));
          if (!isBusy.current) {
            if (phase === "listening") { setStatus("listening"); setVoicePhase("listening"); }
            if (phase === "transcribing") setVoicePhase("transcribing");
            if (phase === "partial" && text) setText(normalizeVoiceTranscript(text));
          }
        },
      });
      if (!isCurrent()) return;
      micOnRef.current = false;
      window.__siriusMicOn = false;
      setMicOn(false);
      setCaptureMicOn(false);
      nativeStartingRef.current = false;
      setMetrics((m) => ({ ...m, stt: { ...m.stt, ms: Math.round(performance.now() - started), count: m.stt.count + 1 } }));
      if (!handleTranscriptRef.current(transcript, true, { requireWakeWord: autoMicRef.current && !conversationMicRef.current && !pttRef.current })) retry();
    } catch (error) {
      if (!isCurrent()) return;
      micOnRef.current = false;
      window.__siriusMicOn = false;
      setMicOn(false);
      setCaptureMicOn(false);
      nativeStartingRef.current = false;
      if (error.code === "NO_SPEECH") {
        if (!isBusy.current) { setStatus("idle"); setVoicePhase("idle"); }
        setVoiceMessage("Aucune parole reconnue par Android. L'écoute reprend.");
        retry();
      } else if (error.code === "UNAVAILABLE" || error.code === "BUSY") {
        console.warn("Reconnaissance locale Android indisponible :", error);
        nativeUnavailableRef.current = true;
        setVoiceMessage("Reconnaissance locale indisponible ; transcription serveur au prochain enregistrement.");
        if (!isBusy.current) startServerListening(true);
      } else if (error.code !== "CANCELLED" && !isAbortError(error)) {
        console.error("Reconnaissance locale Android :", error);
        autoMicRef.current = false;
        setAutoMic(false);
        setVoiceMessage(error.message || "Reconnaissance Android interrompue.");
        if (!isBusy.current) { setStatus("idle"); setVoicePhase("idle"); }
      } else if (error.code === "CANCELLED") {
        autoMicRef.current = false;
        setAutoMic(false);
        setVoiceMessage("Écoute locale suspendue. Réactivez le microphone pour reprendre.");
        if (!isBusy.current) { setStatus("idle"); setVoicePhase("idle"); }
      }
    } finally {
      if (session === microphoneSessionRef.current) nativeStartingRef.current = false;
    }
  }, [startServerListening]);

  // Démarre l'écoute via la reconnaissance vocale du navigateur (instantanée, gratuite)
  const startListening = useCallback((preserveFeedback = false) => {
    if (micOnRef.current || speakingRef.current || isBusy.current || voiceSeriesPendingRef.current
      || handsFreeRef.current?.active || (!pttRef.current && (
        microphoneStartPendingRef.current || nativeStartingRef.current
        || ["verifying", "transcribing", "thinking", "preparing", "speaking"].includes(voicePhaseRef.current)
      ))) return;
    setVoiceValidation((current) => preserveFeedback && current === "rejected" ? current : "idle");
    voiceSessionRef.current.resume();
    if (!preserveFeedback) setVoiceMessage("");
    if (!pttRef.current && (autoMicRef.current || conversationMicRef.current)) {
      startServerListening(preserveFeedback);
      return;
    }
    if (Capacitor.getPlatform() === "android" && androidRecognitionRef.current === "native"
      && !nativeUnavailableRef.current && !pttRef.current) {
      void startNativeListening(preserveFeedback);
      return;
    }
    if (preferServerSttRef.current) {
      startServerListening(preserveFeedback);
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      preferServerSttRef.current = true;
      startServerListening(preserveFeedback);
      return;
    }
    try {
      const rec = new SR();
      const sessionSignal = voiceSessionRef.current.signal;
      const requireWakeWord = autoMicRef.current && !conversationMicRef.current && !pttRef.current;
      rec.onstart = () => {
        if (!sessionSignal.aborted && recognitionRef.current === rec) {
          setCaptureMicOn(true);
          setVoicePhase("listening");
          if (pttRef.current) pttBeep(false);
        }
      };
      rec.lang = "fr-FR";
      rec.interimResults = true;
      // Mode continu : sans lui, Chrome clôt la session à la première pause et ne capte
      // que le début de la phrase. Les segments sont recollés puis envoyés après un silence.
      rec.continuous = true;
      rec.maxAlternatives = 5;
      let gotFinal = false;
      let hadError = false;
      let useServerFallback = false;
      let phrase = "";
      const clearSilenceTimer = () => {
        if (phraseSilenceTimerRef.current) clearTimeout(phraseSilenceTimerRef.current);
        phraseSilenceTimerRef.current = null;
      };
      const flushPhrase = () => {
        if (sessionSignal.aborted) return;
        clearSilenceTimer();
        const spoken = phrase.trim();
        phrase = "";
        if (!spoken) return;
        gotFinal = handleTranscriptRef.current(spoken, true, { requireWakeWord });
        try { rec.stop(); } catch (e) { /* session déjà close */ }
      };
      const restartSilenceTimer = () => {
        clearSilenceTimer();
        phraseSilenceTimerRef.current = setTimeout(flushPhrase, PHRASE_SILENCE_MS);
      };
      rec.onresult = (e) => {
        if (sessionSignal.aborted) return;
        let interim = "";
        let final = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const alternatives = Array.from(e.results[i]).map((alt) => ({
            transcript: alt.transcript,
            confidence: alt.confidence,
          }));
          const t = chooseBestVoiceTranscript(alternatives) || e.results[i][0].transcript;
          if (e.results[i].isFinal) final += t;
          else interim += t;
        }
        if (!sttT0Ref.current) sttT0Ref.current = performance.now();
        if (final.trim()) {
          phrase = `${phrase} ${final.trim()}`.trim();
          const confRaw = e.results[e.results.length - 1][0].confidence;
          const ms = Math.round(performance.now() - sttT0Ref.current);
          setMetrics((m) => ({ ...m, stt: { ms, conf: confRaw ? Math.round(confRaw * 100) : m.stt.conf, count: m.stt.count + 1 } }));
          handleTranscriptRef.current(phrase, false);
          restartSilenceTimer();
        } else if (interim.trim()) {
          handleTranscriptRef.current(`${phrase} ${interim}`.trim(), false);
          restartSilenceTimer();
        }
      };
      rec.onerror = (e) => {
        if (sessionSignal.aborted) return;
        setCaptureMicOn(false);
        setVoicePhase("idle");
        setVoiceMessage(e.error === "not-allowed" ? "Microphone non autorisé." : e.error === "no-speech" ? "Aucune parole détectée." : "Reconnaissance vocale indisponible.");
        clearSilenceTimer();
        hadError = e.error !== "no-speech";
        micOnRef.current = false;
        window.__siriusMicOn = false;
        setMicOn(false);
        if (e.error === "not-allowed") {
          setText("Accès au micro refusé. Autorisez le microphone pour parler à ΣIRIUS.");
          setStatus("idle");
        } else if (e.error === "network" || e.error === "service-not-allowed") {
          preferServerSttRef.current = true;
          useServerFallback = true;
          setText("Le service vocal du navigateur est indisponible. Le mode transcription ΣIRIUS prend le relais.");
          setStatus("idle");
        } else if (e.error === "audio-capture") {
          setText("Aucun microphone utilisable n'a été détecté.");
          setStatus("idle");
        } else if (e.error === "no-speech") {
          setText("Je n'ai rien entendu. Parlez plus près du microphone.");
        } else {
          setText(`Reconnaissance vocale interrompue (${e.error || "erreur inconnue"}).`);
          setStatus("idle");
        }
      };
      rec.onend = () => {
        if (sessionSignal.aborted) return;
        if (recognitionRef.current && recognitionRef.current !== rec) return;
        setCaptureMicOn(false);
        if (recognitionRef.current === rec) recognitionRef.current = null;
        clearSilenceTimer();
        // Arrêt manuel du micro : la phrase déjà captée ne doit pas être perdue.
        if (phrase.trim() && !gotFinal) {
          const spoken = phrase.trim();
          phrase = "";
          gotFinal = handleTranscriptRef.current(spoken, true, { requireWakeWord });
        }
        micOnRef.current = false;
        window.__siriusMicOn = false;
        setMicOn(false);
        if (useServerFallback && !speakingRef.current) {
          setTimeout(() => { if (!sessionSignal.aborted) startServerListening(); }, 150);
          return;
        }
        if (!gotFinal && !speakingRef.current) {
          setVoicePhase("idle");
          setStatus((s) => (s === "listening" ? "idle" : s));
          // Mode conversation : si rien n'a été dit, on relance l'écoute
          if (autoMicRef.current && !hadError) {
            if (autoListenTimerRef.current) clearTimeout(autoListenTimerRef.current);
            autoListenTimerRef.current = setTimeout(() => {
              if (autoMicRef.current && !speakingRef.current && !micOnRef.current && startListenRef.current) {
                startListenRef.current();
              }
            }, 500);
          }
        }
      };
      recognitionRef.current = rec;
      sttT0Ref.current = null;
      rec.start();
      setVoiceTranscript("");
      micOnRef.current = true;
      window.__siriusMicOn = true;
      setMicOn(true);
      setStatus("listening");
      setVoicePhase("requesting");
      setText("Je t'écoute...");
    } catch (e) {
      recognitionRef.current = null;
      micOnRef.current = false;
      window.__siriusMicOn = false;
      setMicOn(false);
      setText("Impossible de démarrer le micro sur cet appareil.");
      setStatus("idle");
      setVoicePhase("idle");
      setVoiceMessage("Impossible de démarrer le microphone.");
    }
  }, [startServerListening, startNativeListening]);

  useEffect(() => {
    if (voicePhase !== "idle" || !autoMic || booting || showSetup || windowHidden
      || speakingRef.current || isBusy.current || voiceSeriesPendingRef.current
      || micOnRef.current || handsFreeRef.current?.active) return;
    clearTimeout(autoListenTimerRef.current);
    autoListenTimerRef.current = scheduleHandsFreeRetry(
      () => autoMicRef.current && !speakingRef.current && !isBusy.current
        && !micOnRef.current && !handsFreeRef.current?.active && !voiceSessionRef.current.stopped,
      () => startListening(true),
    );
    return () => clearTimeout(autoListenTimerRef.current);
  }, [voicePhase, autoMic, booting, showSetup, windowHidden, startListening, renderVoiceSignal]);

  // Référence pour relancer l'écoute depuis onSpeechEnd (mode conversation)
  startListenRef.current = startListening;

  const toggleConversation = useCallback(async (serverTest = false) => {
    if (autoMicRef.current || micOnRef.current || ["checking", "requesting"].includes(voicePhase)) {
      stopVoice();
      return;
    }
    stopVoice();
    let openingSignal;
    try {
      voiceSessionRef.current.resume();
      const signal = voiceSessionRef.current.signal;
      openingSignal = signal;
      setVoicePhase("checking");
      setVoiceMessage("");
      await handsFreeRef.current?.stop();
      if (signal.aborted) return;
      await requireVoiceIdentity({ signal });
      if (signal.aborted) return;
      voiceIdentityReadyUntilRef.current = Date.now() + 5 * 60 * 1000;
      conversationFailuresRef.current = 0;
      if (serverTest) {
        androidRecognitionRef.current = "server";
        nativeUnavailableRef.current = false;
        localStorage.setItem("sirius_android_stt", "server");
        setAndroidRecognition("server");
      }
      conversationMicRef.current = true;
      autoMicRef.current = true;
      setAutoMic(true);
      startListening();
    } catch (error) {
      if (openingSignal?.aborted) return;
      stopVoice();
      setVoicePhase("error");
      setVoiceMessage(`Ouverture de la conversation impossible : ${error.message}`);
    }
  }, [voicePhase, stopVoice, startListening]);

  // ---- Talkie-walkie (push-to-talk) : maintenir = micro actif, relâcher = envoi ----
  const pttDown = useCallback(() => {
    if (pttRef.current) return;
    setVoiceValidation("idle");
    const nativeHandsFreeWasActive = handsFreeRef.current?.active;
    const nativeStop = handsFreeRef.current?.stop();
    stopListening();
    autoMicRef.current = false;
    conversationMicRef.current = false;
    setAutoMic(false);
    pttRef.current = true;
    setPttActive(true);
    voiceSessionRef.current.stop();
    voiceSessionRef.current.resume();
    refreshVoiceSession((revision) => revision + 1);
    isBusy.current = false;
    voiceSeriesPendingRef.current = false;
    setResumedCommand(null);
    clearTimeout(window._siriusTTSTimer);
    clearTimeout(autoListenTimerRef.current);
    stopNativeCaptureRef.current();
    // Priorité au canal : on coupe la voix de Sirius immédiatement
    cancelSpeech();
    speakingRef.current = false;
    stopInterruptListener();
    if (micOnRef.current) {
      try { recognitionRef.current && recognitionRef.current.stop(); } catch (e) {}
      micOnRef.current = false;
      setMicOn(false);
    }
    if (nativeHandsFreeWasActive) {
      void nativeStop.then(() => {
        if (pttRef.current) startListening();
      }).catch((error) => {
        pttRef.current = false;
        setPttActive(false);
        setVoiceMessage(`Arrêt du micro natif impossible : ${error.message}`);
      });
    } else {
      void nativeStop?.catch((error) => setVoiceMessage(`Arrêt du micro natif impossible : ${error.message}`));
      startListening();
    }
  }, [startListening, stopInterruptListener, stopListening]);

  const pttUp = useCallback(() => {
    if (!pttRef.current) return;
    pttRef.current = false;
    if (!serverRecorderRef.current) microphoneSessionRef.current += 1;
    setPttActive(false);
    if (micOnRef.current) pttBeep(true);
    // stop() finalise la reconnaissance → le transcript final part vers l'assistant IA
    try {
      if (serverRecorderRef.current?.state === "recording") serverRecorderRef.current.stop();
      else if (recognitionRef.current) recognitionRef.current.stop();
      else { setVoicePhase("idle"); setStatus("idle"); }
    } catch (e) {}
  }, []);

  useEffect(() => {
    if (booting || showSetup || showVoiceDiagnostic) return;
    const isTyping = (e) => {
      const el = e.target;
      return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable
        || el.closest?.('[data-testid="sirius-voice-controls"], [data-testid="getting-started"]'));
    };
    const down = (e) => {
      if (e.code !== "Space" || isTyping(e)) return;
      e.preventDefault();
      if (!e.repeat) pttDown();
    };
    const up = (e) => {
      if (e.code !== "Space" || !pttRef.current) return;
      e.preventDefault();
      pttUp();
    };
    const cancel = () => { if (pttRef.current) pttUp(); };
    document.addEventListener("keydown", down, true);
    document.addEventListener("keyup", up, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("pointerup", cancel, true);
    document.addEventListener("visibilitychange", cancel);
    return () => {
      document.removeEventListener("keydown", down, true);
      document.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pointerup", cancel, true);
      document.removeEventListener("visibilitychange", cancel);
    };
  }, [booting, showSetup, showVoiceDiagnostic, pttDown, pttUp]);

  // Démarrage automatique du micro une fois le boot terminé (mode mains-libres)
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (booting || showSetup || !autoMic) {
      autoStartedRef.current = false;
      return;
    }
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    const id = setTimeout(() => {
      if (autoMicRef.current && !speakingRef.current && !micOnRef.current && startListenRef.current) {
        startListenRef.current();
      }
    }, 1200);
    return () => {
      clearTimeout(id);
      autoStartedRef.current = false;
    };
  }, [booting, showSetup, autoMic]);

  // Si on coupe le mode auto, on arrête les relances programmées
  useEffect(() => {
    if (!autoMic && autoListenTimerRef.current) {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  }, [autoMic]);

  // Musique d'ambiance procédurale (Web Audio API) : volume 12 %, démarrage au chargement de la scène
  useEffect(() => {
    if (booting || showSetup) return;
    const track = localStorage.getItem("sirius_ambient_track") || "epique";
    if (track === "none") return;
    const engine = new AmbientEngine(track === "gregorien" ? "gregorien" : "epique");
    const storedVol = parseFloat(localStorage.getItem("sirius_ambient_volume") || "0.12");
    engine.volume = isNaN(storedVol) ? 0.12 : storedVol;
    ambientRef.current = engine;
    window.__siriusAmbient = engine;
    const tryPlay = () => engine.play().catch(() => {});
    tryPlay();
    // Autoplay bloqué par le navigateur → démarre au premier geste utilisateur
    const unlockers = [];
    const clearUnlockers = () => { unlockers.forEach(([e, f]) => window.removeEventListener(e, f)); unlockers.length = 0; };
    ["click", "keydown", "touchstart"].forEach((e) => {
      const f = () => tryPlay();
      unlockers.push([e, f]);
      window.addEventListener(e, f);
    });
    return () => {
      clearUnlockers();
      engine.pause();
      engine.src = "";
      ambientRef.current = null;
    };
  }, [booting, showSetup]);

  // Ambiance réactive : filtre + LFO s'adaptent au statut de ΣIRIUS
  useEffect(() => {
    if (ambientRef.current && ambientRef.current.setMood) {
      ambientRef.current.setMood(status);
    }
  }, [status]);

  // Panneaux flottants (HEURE, CPU/RAM, NOYAU, MÉTÉO) déplaçables à la souris, position mémorisée
  useEffect(() => {
    if (booting || showSetup) return;
    const ids = ["sirius-stats", "sirius-cpu-ram", "sirius-clock", "sirius-meteo"];
    const readSaved = () => { try { return JSON.parse(localStorage.getItem("sirius_panel_pos")) || {}; } catch (e) { return {}; } };
    const saved = readSaved();
    const cleanups = [];
    ids.forEach((key) => {
      const el = document.querySelector(`[data-testid="${key}"]`);
      if (!el) return;
      const pos = saved[key];
      if (pos) {
        el.style.left = Math.min(Math.max(0, pos.x), window.innerWidth - 90) + "px";
        el.style.top = Math.min(Math.max(0, pos.y), window.innerHeight - 60) + "px";
        el.style.right = "auto";
        el.style.bottom = "auto";
      }
      el.classList.add("draggable-panel");
      let drag = null;
      let disposeGesture = null;
      const onDown = (e) => {
        if (!isPrimaryGesture(e) || e.target.closest("button, input, a, select")) return;
        disposeGesture?.();
        const r = el.getBoundingClientRect();
        drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
        el.classList.add("dragging");
        disposeGesture = trackWindowGesture(e, { element: el, onMove, onEnd: onUp });
      };
      const onMove = (e) => {
        if (!drag) return;
        const x = Math.min(Math.max(0, e.clientX - drag.dx), Math.max(0, window.innerWidth - el.offsetWidth));
        const y = Math.min(Math.max(0, e.clientY - drag.dy), Math.max(0, window.innerHeight - 60));
        el.style.left = x + "px";
        el.style.top = y + "px";
        el.style.right = "auto";
        el.style.bottom = "auto";
      };
      const onUp = () => {
        if (!drag) return;
        drag = null;
        el.classList.remove("dragging");
        try {
          const all = readSaved();
          all[key] = { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0 };
          localStorage.setItem("sirius_panel_pos", JSON.stringify(all));
        } catch (e) {}
      };
      el.addEventListener("pointerdown", onDown);
      cleanups.push(() => {
        el.removeEventListener("pointerdown", onDown);
        disposeGesture?.();
        el.classList.remove("draggable-panel", "dragging");
      });
    });
    return () => cleanups.forEach((f) => f());
  }, [booting, showSetup]);

  // Raccourcis clavier globaux : Ctrl+K modules, Ctrl+P pipeline, Ctrl+M Mythos, Ctrl+J actualités, / focus commande
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === "k") { if (!e.shiftKey) { e.preventDefault(); setShowModulesMenu((o) => !o); } }
        else if (k === "i") { e.preventDefault(); setShowInfoWheel((o) => !o); }
        else if (k === "p") { e.preventDefault(); setShowAgora(true); }
        else if (k === "m") { e.preventDefault(); setShowMythosGallery(true); }
        else if (k === "j") { e.preventDefault(); setShowNews(true); }
        return;
      }
      if (e.key === "/" && !/^(input|textarea|select)$/i.test(e.target.tagName)) {
        const inp = document.querySelector("input[placeholder*='commande']");
        if (inp) { e.preventDefault(); inp.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Préférences HUD (transparence, taille, minimal) appliquées au démarrage + sons d'interface
  useEffect(() => {
    applyHud(loadHud());
    applyVisualTheme(loadVisualTheme());
    initUiSounds(); initHoloFx(); initReadAloud(); initHoloWindows();
  }, []);

  // Thème par heure : le sanctuaire évolue avec la journée (aube dorée, jour, crépuscule, nuit profonde)
  useEffect(() => {
    const applyPhase = () => { document.body.dataset.phase = phaseOfDay(); };
    applyPhase();
    const iv = setInterval(applyPhase, 60000);
    return () => clearInterval(iv);
  }, []);

  // Retour d'autorisation Google : sans confirmation au retour, l'utilisateur croit que la
  // connexion a échoué et relance la demande en boucle.
  useEffect(() => {
    const gcal = new URLSearchParams(window.location.search).get("gcal");
    if (!gcal) return;
    window.history.replaceState({}, "", window.location.pathname);
    const t = setTimeout(() => {
      const m = gcal === "connected"
        ? "Compte Google connecté. Tu peux me demander tes mails Gmail, tes contacts Google et ton agenda."
        : "La connexion Google a échoué. Vérifie les autorisations puis redis « connecte Google ».";
      setStatus("speaking"); setText(m); speakOut(m);
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Retour de paiement Stripe : confirmation vocale après un encaissement Hermès Agora
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pay = params.get("payment");
    if (!pay) return;
    const sid = params.get("session_id");
    window.history.replaceState({}, "", window.location.pathname);
    if (pay === "cancel") { setText("Paiement annulé — le lien reste utilisable si ton client souhaite réessayer."); return; }
    if (!sid) return;
    let tries = 0;
    const poll = async () => {
      tries += 1;
      try {
        const r = await fetch(`${API}/payments/status/${sid}`, { credentials: "include" });
        const d = await r.json();
        if (d.payment_status === "paid") {
          speakRef.current(`Paiement de ${(d.amount / 100).toLocaleString("fr-FR")} euros confirmé. Hermès salue ton encaissement.`);
          return;
        }
        if (["failed", "expired"].includes(d.payment_status)) { setText("Le paiement n'a pas abouti — tu peux générer un nouveau lien."); return; }
      } catch (e) { /* attente */ }
      if (tries < 8) setTimeout(poll, 2500);
      else setText("Paiement en cours de confirmation — consultez le pipeline Hermès dans un instant.");
    };
    poll();
  }, []);

  // Gardien animé : léger regard/inclinaison vers le curseur (le balancement de cape est en CSS)
  useEffect(() => {
    let raf = 0;
    const onMove = (e) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const rig = document.querySelector(".guardian-rig");
        if (!rig) return;
        const r = rig.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) / window.innerWidth;
        const dy = (e.clientY - (r.top + r.height * 0.18)) / window.innerHeight;
        rig.style.setProperty("--gy", `${Math.max(-7, Math.min(7, dx * 15))}deg`);
        rig.style.setProperty("--gx", `${Math.max(-3, Math.min(3, -dy * 6))}deg`);
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => { window.removeEventListener("mousemove", onMove); if (raf) cancelAnimationFrame(raf); };
  }, []);

 // Relances automatiques HERMÈS AGORA# : annonce vocale des relances de prospects en retard au démarrage
  const relancesDoneRef = useRef(false);
  useEffect(() => {
    if (booting || showSetup || relancesDoneRef.current) return;
    relancesDoneRef.current = true;
    let retried = false;
    const announce = async () => {
      try {
        const r = await fetch(`${API}/agora/deals`, { credentials: "include" });
        // ⚡ Sécurité : Si 401/404/500, on stoppe immédiatement avant de parser
        if (!r.ok) return;

        const d = await r.json().catch(() => ({}));
        if (!d || !d.deals) return;

        const jour = todayStr();
        const late = d.deals.filter((x) => x.relance && x.relance <= jour && !["GAGNÉ", "PERDU"].includes(x.etape));
        if (!late.length) return;

        // Une autre voix parle (briefing…) → on repasse une seule fois, 20 s plus tard
        if (statusPulseRef.current.status === "speaking" && !retried) {
          retried = true;
          setTimeout(announce, 20000);
          return;
        }

        const detail = late.slice(0, 4).map((x) => `${x.nom}${x.entreprise ? ` de ${x.entreprise}` : ""}`).join(", ");
        const msg = late.length === 1
          ? `Hermès Agora. Une relance de prospect est en retard : ${detail}. Le pipeline attend ton closing.`
          : `Hermès Agora. ${late.length} relances de prospects sont en retard : ${detail}. Le pipeline attend ton closing.`;

        addPopup({ kind: "info", titre: "HERMÈS AGORA# — RELANCES EN RETARD", contenu: late.map((x) => `• ${x.nom}${x.entreprise ? ` (${x.entreprise})` : ""} — ${x.etape} — relance prévue le ${new Date(x.relance + "T00:00:00").toLocaleDateString("fr-FR")}`).join("\n") });
        setText(msg);
        speakAsCharacter(msg, { module: "HERMÈS AGORA#" });
      } catch (e) { /* pipeline injoignable au démarrage — silencieux */ }
    };

    const t = setTimeout(announce, 24000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booting, showSetup]);

  const briefingSpeakRef = useRef(speakOut);
  briefingSpeakRef.current = speakOut;
  // Le briefing de travail relit les données autorisées à chaque demande, sans cache d'actualités.
  const briefingDoneRef = useRef(false);
  const runBriefingDisplay = useCallback(async () => {
    const signal = voiceSessionRef.current.signal;
    if (briefingInFlightRef.current === signal) return;
    briefingInFlightRef.current = signal;
    const pid = progress.start("Briefing du jour", { silent: true });
    progress.log(pid, "Lecture du registre HACCP, de l'agenda, des dossiers et de la veille…", 25);
    setStatus("thinking");
    setVoicePhase("thinking");
    setText("Je prépare ton briefing du jour.");
    try {
      const r = await fetch(`${API}/work-dossiers/briefing`, {
        credentials: "include", signal,
      });
      if (!r.ok) throw new Error("Les dossiers de travail ne sont pas accessibles pour le moment.");
      const d = await r.json();
      if (signal.aborted) return;
      if (d.kind !== "work" || d.read_only !== true || typeof d.briefing !== "string" || !d.briefing.trim()) {
        throw new Error("Le rapport de travail reçu est incomplet.");
      }
      beginDisplayResponse();
      streamOnDisplay(d.briefing, true, "BRIEFING DU JOUR");
      setStatus("speaking");
      setText(d.briefing);
      briefingSpeakRef.current(d.briefing);
      progress.done(pid, "Briefing du jour délivré");
    } catch (e) {
      if (signal.aborted) return;
      console.error("Briefing du jour :", e);
      const message = e.message || "Le briefing du jour est indisponible.";
      setVoiceMessage(message);
      setText(message);
      beginDisplayResponse();
      streamOnDisplay(message, true, "BRIEFING DU JOUR");
      briefingSpeakRef.current(message);
      progress.error(pid, message);
    } finally {
      if (briefingInFlightRef.current === signal) briefingInFlightRef.current = null;
      if (signal.aborted) progress.error(pid, "Briefing interrompu");
    }
  }, [streamOnDisplay, beginDisplayResponse]);
  useEffect(() => { runBriefingRef.current = runBriefingDisplay; }, [runBriefingDisplay]);
  useEffect(() => {
    // Briefing uniquement sur demande : activable via sirius_briefing_auto = "1".
    if (booting || showSetup || briefingDoneRef.current) return;
    if (localStorage.getItem("sirius_briefing_auto") !== "1") return;
    briefingDoneRef.current = true;
    const id = setTimeout(() => runBriefingDisplay(), 1800);
    return () => clearTimeout(id);
  }, [booting, showSetup, runBriefingDisplay]);

  // Réveil matinal : salut vocal, briefing de travail, puis lecture des mails configurée.
  useEffect(() => {
    let cancelSequence = () => {};
    const tick = () => {
      let cfg = null;
      try { cfg = JSON.parse(localStorage.getItem("sirius_reveil") || "null"); } catch (e) { /* config illisible */ }
      if (!cfg || !cfg.on || !cfg.time) return;
      const nowLocal = new Date();
      const [h, m] = cfg.time.split(":").map(Number);
      if (nowLocal.getHours() !== h || nowLocal.getMinutes() !== m) return;
      const today = getLocalDateKey(nowLocal);
      if (localStorage.getItem("sirius_reveil_last") === today) return;
      localStorage.setItem("sirius_reveil_last", today);
      cancelSequence = startWakeSequence({
        announce: () => {
          const salut = `Réveil ! Il est ${h} heure${h > 1 ? "s" : ""}${m ? ` ${String(m).padStart(2, "0")}` : ""}. Voici ton briefing du matin.`;
          setStatus("speaking"); setText(salut); speakOut(salut);
        },
        briefing: () => runBriefingDisplay(true),
        readMail: readMailAloud,
        isSpeaking: () => speakingRef.current,
        isEnabled: () => {
          try {
            const current = JSON.parse(localStorage.getItem("sirius_reveil") || "null");
            return current?.on && current.time === cfg.time;
          } catch (error) {
            console.error("[SIRIUS] Configuration du réveil illisible", error);
            return false;
          }
        },
      });
    };
    const id = setInterval(tick, 20000);
    return () => { clearInterval(id); cancelSequence(); };
  }, [runBriefingDisplay, readMailAloud, speakOut]);

  const jours = undefined, mois = undefined, dateStr = undefined, timeStr = undefined; // → LiveClock/LiveDate (liveStats.js)

  statusPulseRef.current.status = status;

  // Registre centralisé des modules (roue des modules Ctrl+K + palette Ctrl+Maj+K) — avec les noms inscrits
  // Navigation tactile (tablette/mobile) : balayage = module précédent/suivant, pincement = fermer/ouvrir
  const TOUCH_RING = [
    { label: "PANTHEON SYSTEM", get: () => showPantheon, set: setShowPantheon },
    { label: "NEXUS CÉLESTE", get: () => showNexus, set: setShowNexus },
    { label: "ORACLE DIVIN", get: () => showOracle, set: setShowOracle },
    { label: "ΣIRIUS PRIME", get: () => showPrime, set: setShowPrime },
    { label: "ZEUS CORTEX", get: () => showCortex, set: setShowCortex },
    { label: "ARGUS", get: () => showArgus, set: setShowArgus },
    { label: "LOCUS#", get: () => showLocus, set: setShowLocus },
    { label: "HERACLES#", get: () => showHeracles, set: setShowHeracles },
    { label: "HÉPHAÏSTOS#", get: () => showHephaistos, set: setShowHephaistos },
    { label: "GALERIE MYTHOS", get: () => showMythosGallery, set: setShowMythosGallery },
    { label: "TRAILER#", get: () => showTrailer, set: setShowTrailer },
    { label: "PROMO#", get: () => showPromo, set: setShowPromo },
    { label: "THÉMIS#", get: () => showThemis, set: setShowThemis },
    { label: "AGORA PIPELINE", get: () => showAgora, set: setShowAgora },
    { label: "ACTUALITÉS", get: () => showNews, set: setShowNews },
    { label: "PACKAGER#", get: () => showPackager, set: setShowPackager },
    { label: "SCRIPTS", get: () => showScripts, set: setShowScripts },
    { label: "HACCP", get: () => !!haccp, set: (v) => setHaccp(v ? { sujet: "", auto: false } : null) },
  ];
  const [touchToast, setTouchToast] = useState(null);
  const [mobileDestination, setMobileDestination] = useState("home");
  const commandInputRef = useRef(null);
  const [hudScale, setHudScale] = useState(() => {
    const storedScale = localStorage.getItem("sirius_hud_scale");
    const saved = Number(storedScale);
    if (storedScale !== null && Number.isFinite(saved)) return Math.min(1.1, Math.max(0.8, saved));
    return 1;
  });
  const hudScaleStartRef = useRef(hudScale);
  const touchToastTimer = useRef(null);
  const showTouchToast = (label) => {
    setTouchToast(label);
    clearTimeout(touchToastTimer.current);
    touchToastTimer.current = setTimeout(() => setTouchToast(null), 1400);
  };
  const swipeNav = (dir) => {
    const idx = TOUCH_RING.findIndex((m) => m.get());
    if (idx === -1) return;
    const next = (idx + dir + TOUCH_RING.length) % TOUCH_RING.length;
    TOUCH_RING[idx].set(false);
    TOUCH_RING[next].set(true);
    showTouchToast(TOUCH_RING[next].label);
  };
  useTouchNav({
    onSwipeLeft: () => swipeNav(1),
    onSwipeRight: () => swipeNav(-1),
    onPinchStart: () => {
      hudScaleStartRef.current = hudScale;
    },
    onPinch: (ratio) => {
      setHudScale((current) => {
        const next = Math.min(1.1, Math.max(0.8, hudScaleStartRef.current * ratio));
        localStorage.setItem("sirius_hud_scale", String(next));
        return next;
      });
    },
  });

  // Sélection d'une zone du HUD à la souris : renvoie le rectangle en pixels CSS, ou null si annulé.
  const selectCaptureRegion = () => new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "capture-region-overlay";
    const hint = document.createElement("span");
    hint.className = "capture-region-hint";
    hint.textContent = "Glissez pour choisir la zone · Échap pour annuler";
    const box = document.createElement("div");
    box.className = "capture-region-box";
    overlay.append(hint, box);
    document.body.appendChild(overlay);

    let startX = 0;
    let startY = 0;
    let drawing = false;
    const rectOf = (e) => ({
      x: Math.min(startX, e.clientX),
      y: Math.min(startY, e.clientY),
      w: Math.abs(e.clientX - startX),
      h: Math.abs(e.clientY - startY),
    });
    const finish = (rect) => {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      resolve(rect);
    };
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); finish(null); } };
    document.addEventListener("keydown", onKey, true);
    overlay.addEventListener("mousedown", (e) => {
      drawing = true;
      startX = e.clientX;
      startY = e.clientY;
      hint.style.opacity = "0";
      Object.assign(box.style, { left: `${startX}px`, top: `${startY}px`, width: "0px", height: "0px", opacity: "1" });
    });
    overlay.addEventListener("mousemove", (e) => {
      if (!drawing) return;
      const r = rectOf(e);
      Object.assign(box.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    });
    overlay.addEventListener("mouseup", (e) => {
      if (!drawing) return finish(null);
      const r = rectOf(e);
      finish(r.w > 8 && r.h > 8 ? r : null);
    });
  });

  const captureSiriusInterface = async (region = null) => {
    if (window.siriusDesktop?.captureInterface) {
      try {
        // Retire visuellement la sélection avant la capture native.
        if (region) await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const result = await window.siriusDesktop.captureInterface(region || undefined);
        showTouchToast(result?.ok ? "CAPTURE ENREGISTRÉE" : (result?.error || "CAPTURE IMPOSSIBLE"));
      } catch (error) {
        console.error("Capture native SIRIUS impossible :", error);
        showTouchToast("CAPTURE IMPOSSIBLE");
      }
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showTouchToast("CAPTURE NON DISPONIBLE DANS CE NAVIGATEUR");
      return;
    }
    let stream;
    try {
      // preferCurrentTab aligne l'image capturée sur la fenêtre : indispensable pour recadrer.
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 1 }, audio: false, preferCurrentTab: true });
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      // Les dimensions ne sont connues qu'après loadedmetadata : sans cette attente le canvas fait 0×0.
      if (!video.videoWidth) {
        await new Promise((resolve, reject) => {
          video.onloadedmetadata = resolve;
          video.onerror = () => reject(new Error("flux vidéo illisible"));
          setTimeout(() => reject(new Error("délai dépassé")), 5000);
        });
      }
      await video.play();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      // getSettings() donne la taille réelle de la source ; videoWidth peut rester à une valeur
      // transitoire minuscule et produire une capture vide.
      const settings = stream.getVideoTracks()[0]?.getSettings() || {};
      const frameW = settings.width || video.videoWidth;
      const frameH = settings.height || video.videoHeight;
      if (!frameW || !frameH || frameW < 16 || frameH < 16) throw new Error("dimensions indisponibles");

      const scale = frameW / window.innerWidth;
      const crop = region
        ? { sx: region.x * scale, sy: region.y * scale, sw: region.w * scale, sh: region.h * scale }
        : { sx: 0, sy: 0, sw: frameW, sh: frameH };
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(crop.sw));
      canvas.height = Math.max(1, Math.round(crop.sh));
      canvas.getContext("2d").drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((track) => track.stop());
      const link = document.createElement("a");
      link.download = `sirius-capture-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
      showTouchToast("CAPTURE ENREGISTRÉE");
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      showTouchToast(error?.name === "NotAllowedError" ? "CAPTURE ANNULÉE" : "CAPTURE IMPOSSIBLE");
    }
  };
  const openCaptureFolder = async () => {
    if (!window.siriusDesktop?.openCaptureFolder) {
      showTouchToast("DOSSIER DISPONIBLE SUR WINDOWS");
      return;
    }
    const result = await window.siriusDesktop.openCaptureFolder();
    showTouchToast(result?.ok ? "DOSSIER DES CAPTURES OUVERT" : (result?.error || "DOSSIER INACCESSIBLE"));
  };

  const captureSiriusRegion = async () => {
    const region = await selectCaptureRegion();
    if (!region) { showTouchToast("CAPTURE ANNULÉE"); return; }
    await captureSiriusInterface(region);
  };

  const moduleActionsRef = useRef(null);
  moduleActionsRef.current = {
      reload: () => { window.__siriusBootPlayed = false; window.location.reload(); },
      toggleDisplay: () => { pinDisplay(); setDisplayOpen((open) => !open); },
      showMediaModules: () => {
        if (Capacitor.getPlatform() === "android") setShowMediaModules(true);
        else showOnDisplay({ type: "media", titre: "MODULES MULTIMÉDIA" });
      },
      openFiles: () => setShowFiles(true), openInfoHub: () => setShowInfoWheel(true), openConnections: () => setShowConnections(true),
      openMessaging: () => setShowMessaging(true),
      captureInterface: () => captureSiriusInterface(), captureRegion: captureSiriusRegion, openCaptureFolder,
      openArchitect: () => { setArchitectPrompt(""); setShowArchitect(true); }, openPlans: () => { setPlansPrompt(""); setPlansMode(""); setShowPlans(true); },
      openPhoto3d: () => setShowPhoto3D(true), openPantheon: () => setShowPantheon(true), openCortex: () => setShowCortex(true),
      openNexus: () => setShowNexus(true), openOracle: () => setShowOracle(true), openNummarius: () => setShowNummarius(true),
      openEuropeana: () => setShowEuropeana(true), openHaccp: () => setHaccp({ sujet: "", auto: false }), openPrime: () => setShowPrime(true),
      openDev: () => setShowDev(true), openAnalytics: () => setShowAnalytics(true), openMemory: () => setShowMemory(true),
      openMemoryManager: () => setShowMemoryMgr(true), openArgus: () => setShowArgus(true), openJournal: () => window.dispatchEvent(new Event("sirius-journal-open")),
      openKeys: () => setShowKeysStatus(true), openCalendar: () => setShowCalendar(true), openFaceId: () => setShowFaceId(true), openReveil: () => setShowReveil(true),
      openKeraunos: () => setShowKeraunos(true), openEspace: () => setShowEspace(true), openAbout: () => setShowAbout(true), openLocus: () => setShowLocus(true),
      openAtlas: () => { setAtlasQuery(""); setAtlasRoute(null); setShowAtlas(true); }, openHeracles: () => setShowHeracles(true), openCartographie: () => setShowCartographie(true), openHephaistos: () => setShowHephaistos(true),
      openMythos: () => setShowMythosGallery(true), openTrailer: () => setShowTrailer(true), openPromo: () => setShowPromo(true), openThemis: () => setShowThemis(true),
      openOdysseia: () => setShowOdysseia(true),
      openAgora: () => setShowAgora(true), openSolon: () => setShowSolon(true), openPromethee: () => setShowPromethee(true), openCalliope: () => setShowCalliope(true),
      openPythagore: () => setShowPythagore(true), openNews: () => setShowNews(true), openPackager: () => setShowPackager(true), openInstall: () => setShowInstall(true),
      openScripts: () => setShowScripts(true), toggleVision: () => setShowVision((open) => !open),
      openProductivity: () => { setProductivityIntent(null); setShowProductivity(true); }, openMedia: () => { setMediaIntent(null); setShowMediaHud(true); },
      openSpotify: () => setShowSpotifyWin(true), openAdmin: () => {
        if (authUser?.role === "admin") setShowAdmin(true);
        else setText("L'administration est réservée au compte administrateur. Connectez-vous avec ce compte.");
      }, openEnterprise: () => setShowEnterprise(true),
      openWorkModule: setActiveWorkModule,
      openGettingStarted: () => setShowGettingStarted(true),
      openWorkspaceSearch: () => setWorkspaceSearch({ query: "" }),
      openPrivacy: () => { setSetupInitialTab("confidentialite"); setShowSetup(true); },
      openNativeAutomation: () => setShowNativeAutomation(true),
      openWorkDossiers: () => setShowWorkDossiers(true),
      openSportCoach: () => setShowSportCoach(true),
      openVoiceProfile: () => setShowVoiceProfile(true),
  };
  const moduleItems = useMemo(() => createModuleRegistry({
    icons: { Mic, RotateCcw, Monitor, Clapperboard, FolderOpen, BadgeInfo, Link2, Camera, Workflow, Ruler, Boxes,
      PantheonLogo, Zap, Orbit, Eye, Landmark, Library, ShieldCheck, Sparkles, Code2, BarChart3, Brain, Database,
      Radar, History, KeyRound, Calendar, Fingerprint, AlarmClock, HomeIcon, Globe2, Hammer, MythosLogo, Radio, MapPin,
      ThemisLogo, TrendingUp, Scale, Flame, BookOpen, Sigma, Newspaper, Package, Wrench, FileCode, Music, Building2, Activity, Mail },
    state: { displayOpen, displayType: display.type, showMediaModules, showVision, showProductivity, showMediaHud, spotify },
    platform: Capacitor.getPlatform(),
    user: authUser,
    actions: Object.fromEntries(Object.keys(moduleActionsRef.current).map((name) =>
      [name, (...args) => moduleActionsRef.current[name](...args)])),
  }), [displayOpen, display.type, showMediaModules, showVision, showProductivity, showMediaHud, spotify, authUser]);
  moduleItemsRef.current = moduleItems;

  const closeModulesMenu = useCallback(() => setShowModulesMenu(false), []);
  const closeCommandPalette = useCallback(() => setShowCmdPalette(false), []);
  const navigateMobile = (destination) => {
    if (destination === "modules") {
      setShowModulesMenu(true);
      setMobileDestination(destination);
      return;
    }
    if (destination === "profile") {
      setShowSetup(true);
      setMobileDestination(destination);
      return;
    }
    if (destination === "info") setShowInfoWheel(true);
    setShowModulesMenu(false);
    setMobileDestination(destination === "assistant" ? "home" : destination);
    if (destination === "assistant") {
      window.setTimeout(() => commandInputRef.current?.focus(), 0);
    }
  };
  const microphoneIndicatorActive = autoMic || captureMicOn || interruptMicOn
    || ["ready", "speech", "paused", "verifying", "transcribing", "processing"].includes(handsFreePhase);

  return (
    <div
      className={`sirius-root workspace-mode mobile-section-${mobileDestination} ${isAndroidNative ? "android-home-reference" : ""} ${isElectronDesktop ? "electron-home-reference" : ""} ${booting ? "is-booting" : ""} ${ecoMode || reduceVisualEffects ? "eco" : ""} ${windowHidden ? "backgrounded" : ""} mode-${sysMode}`}
      style={{
        ...getHUDStyleVariables(visualTheme),
        "--accent": accentColor,
        "--glow": glowColor,
        "--hud-scale": hudScale,
        "--hud-layout-height": `${100 / hudScale}%`,
        "--hud-spacer-compensation": `${(1 - hudScale) * 100}%`,
      }}
      data-core-active={hudTheme.core.active}
      data-pantheon-active={booting || status !== "idle" || voicePhase !== "idle"}
      data-guardian-active={hudTheme.guardian.visible}
      data-testid="sirius-hud"
    >
      {appCloseError && <div role="alert" style={{ position: "fixed", top: 68, right: 12, zIndex: 10000, maxWidth: 420 }}>
        {appCloseError}
      </div>}
      {haccpPrinterRelay.error && <div role="alert" style={{ position: "fixed", bottom: 12, left: 12, zIndex: 10000, background: "#291313", padding: 12, maxWidth: 450 }}>
        Impression HACCP arrêtée : {haccpPrinterRelay.error} Vérifiez le poste puis rechargez ΣIRIUS. Aucun nouvel essai automatique.
      </div>}
      {haccpRelevePrintRelay.error && <div role="alert" style={{ position: "fixed", bottom: 12, right: 12, zIndex: 10000, background: "#291313", padding: 12, maxWidth: 450 }}>
        Relais Word arrêté : {haccpRelevePrintRelay.error} Vérifiez le papier, puis désactivez et réactivez le relais dans les relevés.
      </div>}
      <GettingStarted
        key={gettingStartedKey(authUser)}
        storageKey={gettingStartedKey(authUser)}
        ready={!booting && !showSetup && !showConnections}
        requested={showGettingStarted}
        onClose={() => setShowGettingStarted(false)}
        onAssistant={() => navigateMobile("assistant")}
        onSearch={() => setWorkspaceSearch({ query: "" })}
        onModule={(id) => {
          if (id === "connections") moduleActionsRef.current.openConnections();
          else if (id === "dossiers") moduleActionsRef.current.openWorkDossiers();
          else if (id === "odysseia") moduleActionsRef.current.openOdysseia();
          else moduleActionsRef.current.openWorkModule(id);
        }}
      />
      {authUser && <LocalPredictionMonitor key={predictionOwner(authUser)} owner={predictionOwner(authUser)} />}
      {authUser && (window.siriusNative || showNativeAutomation) && <NativeAutomationHub
        key={authUser.user_id || authUser.id || authUser.email}
        open={showNativeAutomation} onClose={() => setShowNativeAutomation(false)}
        onRequestOpen={() => setShowNativeAutomation(true)}
        onReview={() => { setShowNativeAutomation(false); setActiveWorkModule("planning"); }} />}
      {workspaceSearch && <WorkspaceSearch key={workspaceSearch.query} initialQuery={workspaceSearch.query} modules={moduleItems}
        microsoftFetch={msFetch} onClose={() => setWorkspaceSearch(null)}
        onContact={composeToContact}
        onConnections={() => setShowConnections(true)}
        onDossier={(id) => { setLiveDossierId(id); setShowWorkDossiers(true); }} />}
      <div className="grid-bg" />
      <SiriusProgress journalOnly />
      {showMediaModules && <MediaModulesPanel onClose={() => setShowMediaModules(false)} />}
      <div className="city-backdrop" data-testid="sirius-antique-bg" aria-hidden="true">
        <div className="city-glow" />
        <div className="city-skyline far" />
        <div className="city-skyline near" />
        <div className="city-bokeh">
          <i /><i /><i /><i /><i /><i /><i /><i />
        </div>
        <div className="city-floor" />
      </div>
      {/* Noyau de présentation compact rendu dans center-stage (MedallionRing géant retiré) */}
      <div className="scanline" />
      <div className="vignette" />

      {/* Ambiance bokeh/poussière retirée — fond identique à la page de présentation */}

      {/* Scène étoilée/mains retirée — fond identique à la page de présentation */}

    {/* Coins HUD */}
      <span className="corner tl" />
      <span className="corner tr" />
      <span className="corner bl" />
      <span className="corner br" />

      {booting && <BootScreen userName={userName} connected={connected} onDone={finishBoot} />}
      {showSetup && firstRunWizard && !booting && (
        <FirstRunWizard
          userName={auth.user?.name || profile?.name || ""}
          userEmail={auth.user?.email || ""}
          keys={keys}
          onComplete={(newProfile, newKeys) => {
            setFirstRunWizard(false);
            handleSetupComplete({ ...(profile || {}), ...newProfile }, newKeys);
          }}
          onExpert={() => { setSetupInitialTab("api"); setFirstRunWizard(false); }}
        />
      )}
      {showSetup && !firstRunWizard && (
        <SiriusSetup
          initialProfile={profile}
          initialKeys={keys}
          initialTab={setupInitialTab}
          onComplete={handleSetupComplete}
          onCancel={() => setShowSetup(false)}
          onMemory={() => { setShowSetup(false); setShowMemoryMgr(true); }}
          onConnections={() => { setShowSetup(false); setShowConnections(true); }}
          onOpenAccount={auth.openProfile ? () => {
            setShowSetup(false);
            auth.openProfile();
          } : undefined}
          showAdvanced={authUser?.role === "admin"}
        />
      )}

      {showMemory && (
        <MemoryPanel
          memory={memory}
          userName={userName}
          onSave={saveMemory}
          onClose={() => setShowMemory(false)}
        />
      )}

      {showAnalytics && (
        <AnalyticsPanel
          metrics={metrics}
          memoryCount={memory.length}
          onClose={() => setShowAnalytics(false)}
        />
      )}

      {showArchitect && (
        <ArchitectPanel
          keys={keys}
          initialPrompt={architectPrompt}
          onClose={() => setShowArchitect(false)}
          onSpeak={speakOut}
        />
      )}

      {showFiles && <FilesPanel onClose={() => setShowFiles(false)} />}

      {showPlans && (
        <FloorPlanPanel
          key={`${plansMode}|${plansPrompt}`}
          keys={keys}
          initialPrompt={plansPrompt}
          initialMode={plansMode || undefined}
          onClose={() => setShowPlans(false)}
          onSpeak={speakOut}
        />
      )}

      {showPhoto3D && (
        <Photo3DPanel
          onClose={() => setShowPhoto3D(false)}
          onSpeak={speakOut}
        />
      )}

      {showDev && <DevCompanion keys={keys} onClose={() => setShowDev(false)} />}

      {showCortex && (
        <ZeusCortex
          onClose={() => setShowCortex(false)}
          onAsk={(t) => processCommand(t)}
          answer={text}
          speaking={status === "speaking"}
        />
      )}

      {showPrime && <SiriusPrime onClose={() => setShowPrime(false)} />}

      {showOracle && <OracleDivin onClose={() => setShowOracle(false)} />}
      {showMemoryMgr && <MemoryManager onClose={() => setShowMemoryMgr(false)} />}
      {showArgus && <ArgusPanel onClose={() => setShowArgus(false)} onClientAction={handleArgusClientAction} onRepaired={() => { setSysMode("normal"); setSysCause(""); dismissArgusAlert(); }} />}
      <ArgusWatcher onCriticalAlert={handleArgusCriticalAlert} />

      <ModeBanner
        mode={sysMode}
        cause={sysCause}
        connection={modeConnection}
        onExit={() => setSystemMode("normal", "manual").then((d) => speakRef.current(d.responseText))}
        onDiagnostic={() => getSystemDiagnostic().then((message) => { setText(message); speakRef.current(message); })}
      />
      <FrugalWatcher
        active={sysMode === "frugal"}
        manual={frugalManual}
        onAuto={(should, reason) => {
          if (sysMode === "safe") return;
          if (should) { setSystemMode("frugal", "auto", reason); }
          else if (sysMode === "frugal") { setSystemMode("normal", "auto"); }
        }}
      />
      {showVision && sysMode !== "safe" && (
        <VisionModule onClose={() => { setShowVision(false); setVisionAuto(false); }}
          onOpenFaceId={() => { setShowVision(false); setVisionAuto(false); setShowFaceId(true); }}
          onSpeak={(m) => speakRef.current(m)} keys={keys} autoAnalyze={visionAuto} />
      )}
      {showScripts && <ScriptInstaller onClose={() => setShowScripts(false)} onSpeak={(m) => speakRef.current(m)} />}
      {showLocus && <LocusPanel onClose={() => { setShowLocus(false); setLocusQuery(""); setLocusRoute(null); }} onSpeak={(m) => speakRef.current(m)} keys={keys} initialAddress={locusQuery} initialRoute={locusRoute} />}
      {showAtlas && (
        <AtlasPanel
          onClose={() => { setShowAtlas(false); setAtlasQuery(""); setAtlasRoute(null); }}
          onSpeak={(m) => speakRef.current(m)}
          keys={keys}
          onSaveKeys={(gk) => { const nk = { ...keys, gmaps: gk }; setKeys(nk); saveApiKeys(nk); }}
          initialQuery={atlasQuery}
          initialRoute={atlasRoute}
        />
      )}
      {showHeracles && <HeraclesPanel onClose={() => { setShowHeracles(false); setHeraclesInput(""); }} onSpeak={(m) => speakRef.current(m)} initialInput={heraclesInput} />}
      {showCartographie && <CartographiePanel onClose={() => setShowCartographie(false)} onSpeak={(m) => speakRef.current(m)} />}
      {showHephaistos && <HephaistosPanel onClose={() => setShowHephaistos(false)} onSpeak={(m) => { setStatus("speaking"); setText(m); speakOut(m); }} />}
      {showMythosGallery && <MythosGallery initialModule={mythosFocus} onClose={() => { setShowMythosGallery(false); setMythosFocus(null); }} onOpenModule={(mod) => {
        setShowMythosGallery(false);
        const map = {
          "ARGUS#": setShowArgus, "LOCUS#": setShowLocus, "ORACLE#": setShowOracle,
          "PANTHÉON#": setShowPantheon, "HERACLES#": setShowHeracles,
          "ΣIRIUS CORTEX#": setShowCortex, "HÉPHAÏSTOS#": setShowHephaistos,
          "ATLAS#": setShowAtlas, "ΣIRIUS DISPLAY#": setDisplayOpen, "THÉMIS#": setShowThemis,
          "HERMÈS AGORA#": setShowAgora, "SOLON#": setShowSolon, "PROMÉTHÉE#": setShowPromethee,
          "CALLIOPE#": setShowCalliope, "PYTHAGORE#": setShowPythagore,
          "ASCLÉPIOS#": setShowSportCoach,
        };
        const open = map[mod];
        if (open) open(true);
      }} />}
      <Odysseia open={showOdysseia} onClose={() => setShowOdysseia(false)} />
      {showPackager && <PackagerPanel onClose={() => { setShowPackager(false); setPackagerAutoInstall(false); }} autoInstaller={packagerAutoInstall} onSpeak={(m) => speakRef.current(m)} />}
      {showTrailer && <TrailerGallery onClose={() => setShowTrailer(false)} />}
      {showPromo && <PromoPanel onClose={() => setShowPromo(false)} />}
      {showThemis && <ThemisPanel initialSource={themisSource} onClose={() => { setShowThemis(false); setThemisSource(null); }} />}
      {showAgora && <AgoraPipeline onClose={() => setShowAgora(false)} onOpenThemis={() => { setShowAgora(false); setShowThemis(true); }} />}
      {showSolon && <ConsultPanel module="SOLON#" onClose={() => setShowSolon(false)} />}
      {showPromethee && <PrometheePanel onClose={() => setShowPromethee(false)} />}
      {activeWorkModule && <WorkModulesPanel key={`${authUser?.user_id || authUser?.id || authUser?._id || authUser?.email || "local"}-${activeWorkModule}`} initialModule={activeWorkModule} user={authUser} onClose={() => setActiveWorkModule(null)}
        onOpenDossier={(id) => { setLiveDossierId(id); setShowWorkDossiers(true); setActiveWorkModule(null); }}
        onOpenExisting={(id) => {
        if (id === "promethee") setShowPromethee(true);
        if (id === "themis") setShowThemis(true);
        if (id === "plans") setShowPlans(true);
        setActiveWorkModule(null);
      }} />}
      {showWorkDossiers && <WorkDossiersPanel key={authUser?.user_id || authUser?.id || authUser?.email || "none"} initialDossierId={liveDossierId} onConversationContext={updateWorkScreenContext}
        onAsk={(command) => {
          const context = workConversationContextRef.current;
          updateWorkConversationContext(context.work_dossier_id, context.expires_at);
          setShowWorkDossiers(false);
          processCommand(command, true);
        }}
        onClose={() => { setShowWorkDossiers(false); setLiveDossierId(""); }}
        onOpenThemis={(source) => { setThemisSource(source || null); setShowWorkDossiers(false); setShowThemis(true); }}
        onOpenHaccp={(source) => { setHaccpSource(source || null); setShowWorkDossiers(false); setHaccp({ sujet: "", auto: false }); }} />}
      {showSportCoach && <SportCoachPanel key={authUser?.id || authUser?._id || authUser?.email || "local"} user={authUser} onClose={() => setShowSportCoach(false)} />}
      {showVoiceProfile && <VoiceProfilePanel key={authUser?.user_id || authUser?.id || authUser?._id || authUser?.email || "none"} user={authUser} onBeforeRecord={stopVoice} onClose={() => setShowVoiceProfile(false)} />}
      {showVoiceDiagnostic && <VoiceDiagnosticPanel key={voiceAccount}
        onClose={() => setShowVoiceDiagnostic(false)}
        onProfile={() => { setShowVoiceDiagnostic(false); setShowVoiceProfile(true); }}
        onSettings={() => { setShowVoiceDiagnostic(false); setSetupInitialTab("voix"); setShowSetup(true); }} />}
      {showCalliope && <CalliopePanel onClose={() => setShowCalliope(false)} />}
      {showCalendar && <CalendarPanel onClose={() => setShowCalendar(false)} />}
      {showMessaging && <MessagingPanel key={authUser?.user_id || authUser?.id || authUser?._id || authUser?.email || "local"}
        microsoftFetch={msFetch} onClose={() => setShowMessaging(false)}
        onConnections={() => { setShowMessaging(false); setShowConnections(true); }}
        onRead={(message) => { setStatus("speaking"); setText(message); speakOut(message); }} />}
      {showConnections && <ConnectionsPanel mailCache={mailCache} onOpenMessaging={() => { setShowConnections(false); setShowMessaging(true); }} onReadCachedMail={(message) => { setStatus("speaking"); setText(message); speakOut(message); }} onClose={() => {
        localStorage.setItem("sirius_connections_onboarding_done", "1");
        setShowConnections(false);
      }} />}
      {showFaceId && (
        <FaceIdPanel
          onClose={() => setShowFaceId(false)}
          userName={userName}
          onRecognized={(name) => speakRef.current(`Bonjour ${name}. Identité confirmée, content de te revoir.`)}
        />
      )}
      {showReveil && (
        <ReveilPanel
          onClose={() => setShowReveil(false)}
          onSpeak={(m) => { setStatus("speaking"); setText(m); speakOut(m); }}
        />
      )}
      {showSpotifyWin && (
        <SpotifyPanel
          onClose={() => setShowSpotifyWin(false)}
          tokens={spotify}
          onConnect={connectSpotify}
          onRefreshToken={(t) => saveSpotify({ ...spotifyRef.current, access_token: t })}
          onRemotePlay={(q) => launchMusic(q, "spotify")}
          onNowPlaying={fetchNowPlaying}
          onShowTrack={(t) => showOnDisplay({ type: "image", src: t.image_big || t.image, legende: `SPOTIFY — ${t.title} · ${t.artist}` })}
        />
      )}
      {showMediaHud && (
        <MediaHUD
          initialIntent={mediaIntent}
          onClose={() => { setShowMediaHud(false); setMediaIntent(null); }}
          onShowOnDisplay={(media, onMediaControl) => showOnDisplay({
            type: "media",
            titre: `MEDIA — ${(media.provider || "").toUpperCase()}`,
            media,
            onMediaControl,
          })}
        />
      )}
      {showProductivity && (
        <ProductivityPanel
          initialTab={productivityIntent?.tab || "documents"}
          onClose={() => { setShowProductivity(false); setProductivityIntent(null); }}
        />
      )}
      {showPythagore && <PythagorePanel onClose={() => setShowPythagore(false)} />}
      {showAdmin && authUser?.role === "admin" && <AdminPanel onClose={() => setShowAdmin(false)} />}
      {showEnterprise && <EnterprisePanel onClose={() => setShowEnterprise(false)} />}
      {showNummarius && <PortusNummarius key={voiceAccount} onClose={() => setShowNummarius(false)} />}
      {showNews && <NewsPanel onClose={() => setShowNews(false)} />}
      {argusAlert && (
        <div className="argus-alert" role="alertdialog" aria-live="assertive" aria-label="Alerte ARGUS" data-testid="argus-alert">
          <div className="argus-alert-title">
            <ShieldAlert size={12} /> ARGUS — {argusAlert.severity === "critical" ? "ERREUR CRITIQUE" : "ERREUR SÉVÈRE"}
          </div>
          <p>{argusAlert.message}</p>
          <div className="argus-alert-actions">
            <button className="argus-btn" onClick={() => { setShowArgus(true); dismissArgusAlert(argusAlert); }} data-testid="argus-alert-open">
              OUVRIR ARGUS
            </button>
            <button className="argus-btn ghost" onClick={() => dismissArgusAlert(argusAlert)} data-testid="argus-alert-dismiss">
              IGNORER
            </button>
          </div>
        </div>
      )}
      {showInstall && (
        <InstallWizard
          onClose={() => setShowInstall(false)}
          onSpeak={(m) => speakRef.current(m)}
          keys={keys}
        />
      )}

      {showPantheon && <PantheonSystem onClose={() => setShowPantheon(false)} keys={keys} />}

      {showNexus && <NexusCeleste onClose={() => setShowNexus(false)} mood={computeMood()} status={status} />}

      {haccp && <HaccpModule initialSource={haccpSource} onClose={() => { setHaccp(null); setHaccpSource(null); }} />}

      {musicChoice && (
        <MusicChoice
          query={musicChoice}
          onPick={(source, remember) => {
            if (remember) localStorage.setItem("sirius_music_source", source);
            const q = musicChoice;
            setMusicChoice(null);
            launchMusic(q, source);
          }}
          onClose={() => { setMusicChoice(null); setStatus("idle"); }}
        />
      )}

      {/* Barre supérieure */}
      <header className="top-bar">
        <div className="top-bar-start">
          <div className="brand-tag" data-testid="sirius-brand-tag">
            ΣIRIUS
          </div>
          <div className="top-settings">
            <button type="button" className="profile-btn top-settings-btn" aria-label="Rechercher dans ΣIRIUS"
              title="Rechercher : dossiers, Microsoft et fonctions" onClick={() => setWorkspaceSearch({ query: "" })}>
              <FolderOpen size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="profile-btn top-settings-btn top-settings-control"
              onClick={() => { setSetupInitialTab("voix"); setShowSetup(true); }}
              data-testid="sirius-profile-btn"
              title="Configurer ΣIRIUS : microphone, voix, couleurs, HUD et services"
              aria-label="Configurer ΣIRIUS"
              aria-haspopup="dialog"
            >
              <Settings2 size={18} strokeWidth={1.6} aria-hidden="true" />
            </button>
            <LanguageSwitcher className="profile-btn top-settings-btn top-settings-control" />
          </div>
        </div>
        {isAndroidNative && (
          <button type="button" className="profile-btn android-account-shortcut"
            onClick={() => auth.openProfile ? auth.openProfile() : setShowSetup(true)}
            aria-label="Mon compte" title="Mon compte">
            <UserRound size={18} aria-hidden="true" />
          </button>
        )}
        <div className="sys-indicators" data-testid="sirius-indicators">
          <span className="ind"><i className="ind-dot orange" />IA</span>
          <span className="ind"><i className="ind-dot cyan" />CLOUD</span>
          <span className="ind"><i className={`ind-dot ${keys.groq || envGroq ? "green" : "grey"}`} />CERVEAU</span>
        </div>
        <div className="conn-status" data-testid="sirius-connection">
          <WorkspaceClock />
          <span className={`conn-led ${connected ? "on" : "off"}`} />
          <span className="conn-label">IA CLOUD</span>
          <MicrophoneIndicator active={microphoneIndicatorActive} showLabel />
          {mode === "brainstorm" && <span className="mode-badge" data-testid="brainstorm-badge">BRAINSTORM</span>}
          
          {/* Connection status badge */}
          <button
            className="profile-btn conn-badge"
            onClick={() => setShowConnections(true)}
            data-testid="sirius-connection-badge"
            title="État des connexions (Google & Outlook)"
            aria-label="Statut des connexions"
          >
            <span className={`conn-brand google ${connectionStatus.google ? "active" : ""}`} title={connectionStatus.google ? "Google connecté" : "Google non connecté"}><ProviderLogo provider="google" size={15} /></span>
            <span className={`conn-brand outlook ${connectionStatus.microsoft ? "active" : ""}`} title={connectionStatus.microsoft ? "Outlook connecté" : "Outlook non connecté"}><ProviderLogo provider="outlook" size={15} /></span>
          </button>
          
          {isAndroidNative && (
            <ConfirmButton
              className="profile-btn sirius-shutdown-btn sirius-mobile-exit"
              onConfirm={exitMobileApp}
              testId="sirius-mobile-exit-btn"
              title="Quitter ΣIRIUS"
              label="QUITTER ?"
              confirmIcon={<Check size={18} strokeWidth={1.6} aria-hidden="true" />}
            >
              <Power size={18} strokeWidth={1.6} aria-hidden="true" />
            </ConfirmButton>
          )}
          <button
            className={`profile-btn ${isFullscreen ? "on" : ""}`}
            onClick={toggleFullscreen}
            data-testid="sirius-fullscreen-btn"
            title={isFullscreen ? "Quitter le plein écran (Échap)" : "Plein écran"}
          >
            {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
          </button>
          <button
            className={`profile-btn ${showModulesMenu ? "on" : ""}`}
            onClick={() => setShowModulesMenu((o) => !o)}
            data-testid="sirius-modules-btn"
            title="Menu des modules (Ctrl+K)"
            aria-label="Menu des modules"
          >
            <Grip size={15} />
          </button>
          <button
            type="button"
            className={`profile-btn ${showInfoWheel ? "on" : ""}`}
            onClick={() => setShowInfoWheel((o) => !o)}
            data-testid="sirius-info-btn"
            title="Centre d'information ΣIRIUS (Ctrl+I)"
            aria-label="Centre d'information"
          >
            <BadgeInfo size={15} />
          </button>
          <button
            type="button"
            className={`profile-btn top-tool-btn top-image-btn ${imageReference ? "on" : ""}`}
            onClick={() => imageReferenceInputRef.current?.click()}
            title="Mode photo : ajouter une image de référence"
            aria-label="Mode photo"
            data-testid="sirius-top-image-btn"
          >
            <ImageDown size={15} />
          </button>
          <button
            type="button"
            className="profile-btn top-tool-btn"
            onClick={() => captureSiriusInterface()}
            title="Capturer l'écran du HUD"
            aria-label="Capturer l'écran du HUD"
            data-testid="sirius-capture-btn"
          >
            <Camera size={15} />
          </button>
          <button
            type="button"
            className="profile-btn top-tool-btn"
            onClick={() => captureSiriusRegion()}
            title="Capturer une zone à la souris"
            aria-label="Capturer une zone à la souris"
            data-testid="sirius-capture-region-btn"
          >
            <Crop size={15} />
          </button>
          <button
            type="button"
            className={`profile-btn top-tool-btn top-mic-btn ${autoMic || micOn || ["checking", "requesting"].includes(voicePhase) ? "on" : ""}`}
            onClick={() => { void toggleConversation(); }}
            title={autoMic || micOn || ["checking", "requesting"].includes(voicePhase) ? "Arrêter la conversation vocale" : "Démarrer la conversation vocale"}
            aria-label={autoMic || micOn || ["checking", "requesting"].includes(voicePhase) ? "Arrêter la conversation vocale" : "Démarrer la conversation vocale"}
            aria-pressed={autoMic || micOn || ["checking", "requesting"].includes(voicePhase)}
            data-testid="sirius-top-mic-btn"
          >
            {micOn || voicePhase === "requesting" ? <Mic size={15} /> : <MicOff size={15} />}
          </button>
          {handsFreeAvailable && (
            <button type="button" className={`profile-btn top-tool-btn ${autoMic ? "on" : ""}`}
              data-testid="sirius-test-mic-btn" aria-pressed={autoMic}
              aria-label="Test micro : conversation continue avec transcription serveur"
              title="Test micro : conversation continue avec transcription serveur"
              onClick={() => { void toggleConversation(true); }}>
              <Radio size={15} aria-hidden="true" />
            </button>
          )}
          {isLocalDevServer && (
            <ConfirmButton
              className={`profile-btn sirius-shutdown-btn ${isShuttingDown ? "is-shutting-down" : ""}`}
              onConfirm={shutdownSirius}
              testId="sirius-shutdown-btn"
              title={isShuttingDown ? "Extinction de ΣIRIUS en cours" : "Éteindre ΣIRIUS"}
              label="ÉTEINDRE ?"
              confirmIcon={<Check size={18} strokeWidth={1.6} aria-hidden="true" />}
            >
              <Power size={18} strokeWidth={1.6} aria-hidden="true" />
            </ConfirmButton>
          )}
          {window.siriusDesktop?.closeApp && (
            <ConfirmButton
              className="profile-btn sirius-shutdown-btn sirius-app-close-btn"
              onConfirm={closeDesktopApp}
              testId="sirius-app-close-btn"
              title="Fermer ΣIRIUS"
              ariaLabel="Fermer ΣIRIUS"
              label="FERMER ?"
              confirmIcon={<Check size={18} strokeWidth={1.6} aria-hidden="true" />}
            >
              <Power size={18} strokeWidth={1.6} aria-hidden="true" />
            </ConfirmButton>
          )}
        </div>
      </header>
      {!booting && (
        <button
          type="button"
          className="sirius-help-fab"
          data-testid="sirius-help-btn"
          aria-label="Aide sur cet écran"
          title="Aide sur cet écran"
          onClick={() => processCommand("Aide-moi pour cet écran")}
        >
          <CircleHelp size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
      )}
      <ModulesMenu open={showModulesMenu} onClose={closeModulesMenu} items={moduleItems} />
      <SiriusInfoWheel
        open={showInfoWheel}
        onClose={() => setShowInfoWheel(false)}
        weather={weather}
        connected={connected}
        ecoMode={ecoMode}
        setEcoMode={setEcoMode}
        onOpenThemis={() => setShowThemis(true)}
      />
      <CommandPalette open={showCmdPalette} onClose={closeCommandPalette} items={moduleItems} />

      {nowPlaying && nowPlaying.title && (
        <div className="now-playing-banner" data-testid="now-playing-banner" onClick={fetchNowPlaying} title="Voir le morceau en cours">
          {nowPlaying.image && <img src={nowPlaying.image} alt="" className="np-cover" />}
          <span className={`np-eq ${nowPlaying.playing ? "on" : ""}`}><i /><i /><i /></span>
          <div className="np-text">
            <div className="np-label">{nowPlaying.playing ? "EN ÉCOUTE" : "EN PAUSE"}</div>
            <div className="np-title">{nowPlaying.title} <span className="np-artist">— {nowPlaying.artist}</span></div>
            {nowPlaying.duration_ms > 0 && (
              <div className="np-progress" data-testid="np-progress">
                <i style={{ width: `${Math.min(100, (nowPlaying.progress_ms / nowPlaying.duration_ms) * 100)}%` }} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pop-ups holographiques contextuels (gérés par Sirius) */}
      <HoloPopups popups={popups} onClose={closePopup} onImage={setArchiveView} />

      {/* Les initiatives rejoignent le dialogue, sans panneau de notifications. */}
      <ProactivePanel
        canSpeak={() => !speakingRef.current && !pttRef.current && !voiceSeriesPendingRef.current
          && !voiceSessionRef.current.stopped
          && !["thinking", "speaking"].includes(wakeStatusRef.current)
          && Date.now() - lastActivityRef.current >= 45000}
        onInitiative={(suggestion, message) => {
          setText(message);
          showOnDisplay({ type: "message", titre: "ΣIRIUS", contenu: message, suggestion });
        }}
        onError={(message) => setVoiceMessage(message)}
        onSpeak={(m) => speakRef.current(m)}
      />

        {/* Les fenêtres web restent pilotables par le backend, mais ne sont plus empilées
          dans la vue compacte principale. */}

      {/* ΣIRIUS DISPLAY : écran principal permanent piloté par Sirius */}
      {displayOpen && (
        <SiriusDisplay
          item={display}
          history={displayHistory}
          onSuggestionAction={async (a) => {
            if (!a || !a.type) throw new Error("Action proactive invalide");
            if (a.type === "work_dossier") {
              setLiveDossierId(a.dossier_id);
              setShowWorkDossiers(true);
            } else if (a.type === "command") {
              if (a.prepare) setCmd(a.text || "");
              else if (processCommandRef.current) await processCommandRef.current(a.text);
            } else if (a.type === "memory_confirm" && a.memory_id) {
              const response = await fetch(`${API}/memory/${a.memory_id}`, {
                credentials: "include", method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fields: a.prepare ? {} : { status: "active", confidence: 0.95 } }),
              });
              if (!response.ok) throw new Error(`Confirmation impossible : HTTP ${response.status}`);
              speakRef.current(a.prepare ? "Information prête à confirmer." : "Information confirmée et retenue.");
            }
          }}
          onSelect={(h) => { pinDisplay(); setDisplay(h); }}
          onClose={() => setDisplayOpen(false)}
          onInteract={pinDisplay}
          onSpeak={(m) => { setStatus("speaking"); setText(m); speakOut(m); }}
          onRead={() => { voiceSessionRef.current.resume(); void readOwnDisplay(); }}
        />
      )}

      {/* Fenêtres de tâches pilotées par ΣIRIUS (créations, rendus, étapes en direct) */}
      <TaskWindows tasks={tasks} onClose={closeTask} />
      <PwaPrompt />
      {showKeysStatus && <KeysStatus onClose={() => setShowKeysStatus(false)} />}
      {showKeraunos && <KeraunosPanel onClose={() => setShowKeraunos(false)} />}
      {showAbout && <AboutPanel onClose={() => setShowAbout(false)} />}
      {showEspace && <EspacePanel onClose={() => setShowEspace(false)} />}
      {touchToast && <div className="touch-toast" data-testid="sirius-touch-toast">{touchToast}</div>}

      {/* Galerie de la médiathèque ΣIRIUS (« liste tes archives ») */}
      {showGallery && (
        <ArchiveGallery
          nav={galleryNav}
          onClose={() => setShowGallery(false)}
          onOpen={openArchiveWindow}
          onSpeak={(m) => { setStatus("speaking"); setText(m); speakOut(m); }}
        />
      )}

      {/* Visionneuse Europeana (bouton barre d'outils) */}
      {showEuropeana && (
        <EuropeanaViewer onClose={() => setShowEuropeana(false)} onImage={setArchiveView} />
      )}

      {/* Visionneuse d'archives holographique plein écran */}
      {archiveView && (
        <div className="archive-viewer" data-testid="archive-viewer" onClick={() => setArchiveView(null)}>
          <div className="av-frame" onClick={(e) => e.stopPropagation()}>
            <div className="hp-scan" />
            <img
              src={(archiveView.url || "").replace(/size=w\d+/, "size=w400")}
              alt={archiveView.legende || "archive"}
              data-testid="archive-viewer-img"
            />
            <div className="av-caption">
              <span>{archiveView.legende}</span>
              {archiveView.source && <em>{archiveView.source}</em>}
            </div>
            <button className="av-close" onClick={() => setArchiveView(null)} data-testid="archive-viewer-close" title="Fermer (Échap)">
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Tableau de bord principal ΣIRIUS — noyau central + fenêtre d'info unique */}
      <main className="sirius-dashboard sirius-dashboard--hub">
        <WorkspaceNavigation
          connected={connected}
          onSearch={() => setWorkspaceSearch({ query: "" })}
          active={showModulesMenu ? "modules" : showOdysseia ? "odysseia" : showInfoWheel ? "info" : showSetup ? "settings" : "assistant"}
          onAssistant={() => navigateMobile("assistant")}
          onModules={() => navigateMobile("modules")}
          onInfo={() => navigateMobile("info")}
          onSettings={() => { setShowVoiceDiagnostic(false); setSetupInitialTab("voix"); navigateMobile("profile"); }}
          onOdysseia={() => moduleActionsRef.current.openOdysseia()}
          onDossiers={() => moduleActionsRef.current.openWorkDossiers()}
          onVoice={() => moduleActionsRef.current.openVoiceProfile()}
        />
        {mobileDestination === "info" && (
          <aside className="sirius-column sirius-column--left">
            <SiriusInfoHub
              weather={weather}
              connected={connected}
              ecoMode={ecoMode}
              setEcoMode={setEcoMode}
              onOpenThemis={() => setShowThemis(true)}
            />
          </aside>
        )}

        <section className="sirius-center">
          <div className="sirius-stage">
            <div className={`reactor-wrap core-${status}`}>
              {/* Même noyau que la page de démarrage : deux anneaux d'or (rotation inverse
                  l'un de l'autre), pulsation cyan/or et lettres grecques en orbite — voir
                  BootScreen dans HudPanels.jsx pour le balisage identique. */}
              <div className="core-rings" aria-hidden="true">
                <img src="/holo/ring-gold.png" alt="" className="core-ring outer" draggable={false} />
                <img src="/holo/ring-gold.png" alt="" className="core-ring inner" draggable={false} />
                <div className="core-pulse" />
                <div className="core-orbit">
                  {["Σ", "Δ", "Ω", "Θ", "Φ"].map((l, i) => (
                    <span key={l} className="core-letter" style={{ "--i": i }}><i>{l}</i></span>
                  ))}
                </div>
              </div>
              <ReactorCore status={status} volume={0.35} color={visualTheme.cyan} eco={ecoMode || reduceVisualEffects} />
            </div>
            <div className="sirius-avatar-actions">
              <button type="button" ref={avatarToggleRef} className={`profile-btn${showAvatar ? " on" : ""}`}
                aria-label="ΣIRIUS" title="ΣIRIUS"
                aria-expanded={showAvatar} aria-controls={showAvatar ? "sirius-avatar-panel" : undefined}
                onClick={() => setShowAvatar((open) => !open)}>
                <ScanFace size={18} aria-hidden="true" />
              </button>
              {portraitOwner && (
                <button type="button" className={`profile-btn${portraitBroadcast.active ? " on" : ""}`}
                  aria-label="Écran déporté" aria-pressed={sharePortrait}
                  title={sharePortrait ? "Arrêter l’écran déporté" : "Activer l’écran déporté"}
                  onClick={() => setPortraitShareUser(sharePortrait ? "" : portraitOwner)}>
                  <Monitor size={18} aria-hidden="true" />
                </button>
              )}
            </div>
            {activeCard && (
              <CentralCard card={activeCard} weather={weather} onClose={() => setActiveCard(null)} />
            )}
          </div>
          {portraitBroadcast.error ? <p className="sirius-portrait-share" role="alert">{portraitBroadcast.error}</p> :
            (sharePortrait || portraitBroadcast.active) && (
              <p className="sirius-portrait-share" role="status">
                {!sharePortrait ? "Arrêt de l’écran déporté…" : !portraitBroadcast.active ? "Connexion de l’écran déporté…" :
                  <>Partage actif · <a href={PORTRAIT_SCREEN_URL} target="_blank" rel="noreferrer">Ouvrir la page du Raspberry</a></>}
              </p>
            )}
          {showAvatar && (
            <section id="sirius-avatar-panel" className={`workspace-surface sirius-avatar-panel${avatarExpanded ? " is-expanded" : ""}`}
              aria-labelledby="sirius-avatar-title"
              onKeyDown={(event) => {
                if (event.key === "Escape" && avatarExpanded) { event.stopPropagation(); toggleAvatarExpanded(); }
              }}>
              <header>
                <h2 id="sirius-avatar-title">ΣIRIUS</h2>
                <span className="sirius-avatar-tools">
                <button type="button" className={`profile-btn${avatarExpanded ? " on" : ""}`}
                  aria-label={avatarExpanded ? "Réduire le portrait" : "Agrandir le portrait"}
                  title={avatarExpanded ? "Réduire le portrait (Échap)" : "Agrandir le portrait à la taille de l’écran"}
                  aria-pressed={avatarExpanded}
                  onClick={toggleAvatarExpanded}>
                  {avatarExpanded ? <Minimize size={15} aria-hidden="true" /> : <Maximize size={15} aria-hidden="true" />}
                </button>
                <button type="button" ref={avatarCloseRef} className="profile-btn"
                  aria-label="Fermer le portrait" title="Fermer le portrait"
                  onClick={closeAvatar}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && !avatarExpanded) { event.stopPropagation(); closeAvatar(); }
                  }}>
                  <X size={15} aria-hidden="true" />
                </button>
                </span>
              </header>
              <Suspense fallback={<div className="sirius-avatar-viewport" role="status">Chargement du portrait…</div>}>
                <SiriusAvatar3D state={avatarPhase} />
              </Suspense>
            </section>
          )}
          <div className="sirius-identity">
            <h1 className="sirius-title" data-testid="sirius-title">
              <span className="sirius-title-label">
                <span className="sirius-mobile-introduction">Je suis ΣIRIUS</span>
                <span className="sirius-wordmark workspace-welcome">
                  {getTimeOfDayGreeting()}{welcomeName ? `, ${welcomeName}` : ""}
                </span>
                <span className="sirius-tagline">Qu’aimeriez-vous faire avancer aujourd’hui ?</span>
              </span>
            </h1>
          </div>
      <div className="sirius-command-area">

        {/* Zone de réponse supprimée : Sirius répond uniquement dans ΣIRIUS DISPLAY */}

        {imageReference && (
          <div className="image-reference-chip" data-testid="sirius-image-reference">
            <img src={imageReference.url} alt="" />
            <span><b>RÉFÉRENCE NANO BANANA</b>{imageReference.name}</span>
            <button type="button" onClick={clearImageReference} aria-label="Retirer l'image de référence">
              <X size={13} />
            </button>
          </div>
        )}

        <div className="workspace-shortcuts" role="group" aria-label="Suggestions de demandes">
          {isReferenceHome && <span className="workspace-shortcuts-label" aria-hidden="true">Suggestions</span>}
          {!isReferenceHome && (
            <button type="button" data-testid="sirius-voice-diagnostic-btn"
              aria-label="Vérifier ΣIRIUS" title="Vérifier ΣIRIUS"
              onPointerDown={stopVoice}
              onClick={() => { stopVoice(); setShowVoiceDiagnostic(true); }}>
              Vérifier ΣIRIUS
            </button>
          )}
          {[
            { label: "Préparer demain", command: "Préparer ma journée de demain" },
            { label: "Bilan d’activité", command: "Faire le point sur mon activité" },
            { label: "Idée de projet", command: "Organiser une idée de projet" },
          ].map(({ label, command }) => (
            <button key={command} type="button" aria-label={command} title={command}
              onClick={() => { setCmd(command); commandInputRef.current?.focus(); }}>
              {isReferenceHome ? label : command}
            </button>
          ))}
        </div>
        <div className="pantheon-composer">
        <VoiceSessionControls phase={voicePhase} message={voiceMessage} voiceValidation={voiceValidation} onStop={stopVoice}
          compact={isReferenceHome}
          androidRecognition={null}
          onRecognitionChange={changeAndroidRecognition} />
        <form className="cmd-bar" onSubmit={sendCommand} data-testid="sirius-cmd-form">
          <span className="cmd-prompt">ΣIRIUS&gt;</span>
          <input
            ref={imageReferenceInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => selectImageReference(event.target.files?.[0])}
            data-testid="sirius-image-reference-input"
          />
          {isAndroidNative && (
            <PushToTalkButton active={pttActive} ready={captureMicOn} onStart={pttDown} onStop={pttUp} />
          )}
          <div className={`cmd-input-wrap${["speaking", "listening", "thinking"].includes(status) ? " is-active" : ""}`}>
            <input
              ref={commandInputRef}
              className="cmd-input"
              aria-label="Votre demande à ΣIRIUS"
              type="text"
              value={cmd}
              onChange={(e) => setCmd(e.target.value)}
              data-testid="sirius-cmd-input"
            />
            <Waveform status={status} color={accentColor} theme={visualTheme} reference={isReferenceHome} />
          </div>
          {isReferenceHome && (
            <button type="button" className="android-voice-analyzer" data-testid="sirius-voice-diagnostic-btn"
              aria-label="Analyser la voix" title="Analyser la voix"
              onPointerDown={stopVoice}
              onClick={() => { stopVoice(); setShowVoiceDiagnostic(true); }}>
              <Activity size={15} aria-hidden="true" />
            </button>
          )}
          {!isAndroidNative && (
            <PushToTalkButton active={pttActive} ready={captureMicOn} onStart={pttDown} onStop={pttUp} />
          )}
          <button type="submit" className="cmd-send" data-testid="sirius-cmd-send" aria-label="Envoyer la commande" title="Envoyer la commande">→</button>
        </form>
        </div>
        {handsFreeAvailable && showAudioDiagnostics && (
          <details data-testid="native-audio-diagnostics">
            <summary>Capture native expérimentale et essais audio (Diagnostic)</summary>
            <button type="button" data-testid="sirius-native-capture-btn"
              onClick={async () => {
                if (handsFreeRef.current?.active) { stopVoice(); return; }
                stopVoice();
                try {
                  await handsFreeRef.current?.stop();
                  await nativeRecognitionRef.current.cancel();
                  voiceSessionRef.current.resume();
                  refreshVoiceSession((revision) => revision + 1);
                  await handsFreeRef.current?.start({ diagnosticCapture: saveVoiceDiagnostic });
                } catch (error) {
                  setVoiceMessage(`Ouverture du micro natif impossible : ${error.message}`);
                }
              }}>
              {!["stopped", "error"].includes(handsFreePhase) ? "Arrêter la capture native" : "Essayer la capture native expérimentale"}
            </button>
            <label>
              <input
                type="checkbox"
                checked={saveVoiceDiagnostic}
                disabled={!["stopped", "error"].includes(handsFreePhase)}
                onChange={(event) => setSaveVoiceDiagnostic(event.target.checked)}
              /> Conserver de courts échantillons sur ce téléphone pour cet essai
            </label>
            <button
              type="button"
              disabled={!["stopped", "error"].includes(handsFreePhase)}
              onClick={async () => {
                try {
                  await handsFreeRef.current?.deleteDiagnostics();
                  setSaveVoiceDiagnostic(false);
                  setVoiceMessage("Échantillons audio locaux supprimés.");
                } catch (error) {
                  setVoiceMessage(`Suppression audio impossible : ${error.message}`);
                }
              }}
            >Supprimer les essais audio</button>
          </details>
        )}

        {/* Indicateur talkie-walkie : transmission en cours */}
        {pttActive && (
          <>
            <div className="ptt-frame" />
            <div className="ptt-indicator" data-testid="sirius-ptt-indicator">
              <span className="ptt-pulse" /> {captureMicOn
                ? "TRANSMISSION — RELÂCHEZ POUR ENVOYER"
                : "OUVERTURE DU MICRO — ATTENDEZ LE SIGNAL"}
            </div>
          </>
        )}
        <footer className="sirius-footer" data-testid="sirius-footer">
          COPYRIGHT © 2026 <span className="sirius-footer-mark">Σ</span>IRIUS par Daniel Partel – Tous droits réservés.
          <span className="hud-version-badge footer-version-badge" title={APP_RELEASE}>v{APP_VERSION}</span>
        </footer>
      </div>
        </section>
        <WorkspaceSummary connected={connected} />
      </main>

      <MobileNavigation active={showModulesMenu ? "modules" : mobileDestination} onNavigate={navigateMobile} />

      <GlobalDrop />
    </div>
  );
}

// Panneaux HUD extraits vers components/HudPanels.jsx


function Root() {
  const params = new URLSearchParams(window.location.search);
  if (params.has("spectateur")) return <SpectatorView />;
  if (params.has("overlay")) return <OverlayApp />;
  return <App />;
}

export default Root;