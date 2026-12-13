import { useEffect, useState } from "react";
import { Maximize, Monitor, Tablet } from "lucide-react";
import SiriusAvatar from "@/components/SiriusAvatar";
import { PORTRAIT_PATH, PORTRAIT_TABLET_PATH, watchPortrait } from "@/portraitRemote";
import { usePortraitTabletVoice } from "@/portraitTabletVoice";
import { useAuth } from "@/AuthGate";
import { VOICE_SAMPLE_MAX_SECONDS } from "@/voiceProfileStore";

const labels = {
  off: "En attente du partage depuis le PC",
  idle: "Prêt",
  requesting: "Autorisation du microphone…",
  listening: "À l’écoute",
  thinking: "En réflexion",
  preparing: "Préparation de la voix…",
  speaking: "En train de parler",
};

function RemotePortrait() {
  const [phase, setPhase] = useState("off");
  const [connectionError, setConnectionError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void watchPortrait(controller.signal, (next) => {
      setPhase(next);
      setConnectionError("");
    }, (error) => {
      setPhase("off");
      setConnectionError(error);
    });
    return () => controller.abort();
  }, []);

  return (
    <PortraitScreenLayout phase={phase} mode="remote">
      {phase === "off" && !connectionError && <p>Activez l’écran déporté dans le HUD sur le PC. Le micro et le son restent sur le PC.</p>}
      {connectionError && <p role="alert">{connectionError}</p>}
    </PortraitScreenLayout>
  );
}

function TabletPortrait({ user }) {
  const { phase, answer, error, start, send, stop, replay } = usePortraitTabletVoice(user);
  return (
    <PortraitScreenLayout phase={phase} mode="tablet">
      <div className="sirius-portrait-controls">
        {phase === "idle" && <button type="button" className="sirius-portrait-btn primary" onClick={start}>Parler</button>}
        {phase === "listening" && <button type="button" className="sirius-portrait-btn primary" onClick={send}>Envoyer la question</button>}
        {phase !== "idle" && <button type="button" className="sirius-portrait-btn" onClick={stop}>{answer ? "Arrêter la voix" : "Annuler"}</button>}
        {phase === "idle" && answer && <button type="button" className="sirius-portrait-btn" onClick={replay}>Lire la réponse</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {!answer && !error && <p>Le micro s’ouvre uniquement quand vous touchez « Parler ». Votre question est envoyée après {VOICE_SAMPLE_MAX_SECONDS} secondes au plus.</p>}
      {answer && <details><summary>Afficher le texte de la réponse</summary><p>{answer}</p></details>}
    </PortraitScreenLayout>
  );
}

function PortraitScreenLayout({ phase, mode, children }) {
  const [fullscreenError, setFullscreenError] = useState("");

  const enterFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen();
      setFullscreenError("");
    } catch (error) {
      console.warn("Plein écran du portrait indisponible :", error);
      setFullscreenError("Le plein écran est indisponible. Utilisez le mode plein écran du navigateur.");
    }
  };

  return (
    <main className="sirius-portrait-screen">
      <header>
        <h1>ΣIRIUS</h1>
        <a className="sirius-portrait-btn" href={mode === "remote" ? PORTRAIT_TABLET_PATH : PORTRAIT_PATH}>
          {mode === "remote" ? <Tablet size={16} aria-hidden="true" /> : <Monitor size={16} aria-hidden="true" />}
          {mode === "remote" ? "Mode tablette avec voix" : "Mode écran déporté"}
        </a>
        <button type="button" className="sirius-portrait-btn" onClick={enterFullscreen}>
          <Maximize size={16} aria-hidden="true" />Plein écran
        </button>
      </header>
      <div className="sirius-portrait-stage">
        {phase !== "off" && (
          <>
            <div className="sirius-portrait-rings" aria-hidden="true">
              <img src="/holo/ring-gold.png" alt="" className="outer" draggable={false} />
              <img src="/holo/ring-gold.png" alt="" className="inner" draggable={false} />
            </div>
            <SiriusAvatar speaking={phase === "speaking"} />
          </>
        )}
      </div>
      <footer>
        <p role="status">{labels[phase]}</p>
        {children}
        {fullscreenError && <p role="alert">{fullscreenError}</p>}
      </footer>
    </main>
  );
}

export default function PortraitScreen({ tablet }) {
  const { user } = useAuth();
  return tablet ? <TabletPortrait key={user.user_id} user={user} /> : <RemotePortrait key={user.user_id} />;
}
