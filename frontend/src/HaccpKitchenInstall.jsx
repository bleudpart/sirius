import { useEffect, useRef, useState } from "react";
import { Download, Share } from "lucide-react";

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export default function HaccpKitchenInstall() {
  const promptEvent = useRef(null);
  const [installed, setInstalled] = useState(isStandalone());
  const [showInstructions, setShowInstructions] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (installed) return undefined;
    const onInstallPrompt = (event) => {
      event.preventDefault();
      promptEvent.current = event;
    };
    const onInstalled = () => {
      promptEvent.current = null;
      setInstalled(true);
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [installed]);

  const addToHomeScreen = async () => {
    const prompt = promptEvent.current;
    if (!prompt) {
      setShowInstructions((visible) => !visible);
      return;
    }
    setError("");
    promptEvent.current = null;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice?.outcome === "accepted") setInstalled(true);
      else setShowInstructions(true);
    } catch (failure) {
      setError(`Installation impossible : ${failure.message}`);
    }
  };

  if (installed) return null;

  return <section className="haccp-kitchen-install" aria-label="Accès Cuisine sur l’écran d’accueil">
    <button type="button" onClick={addToHomeScreen} aria-expanded={showInstructions}>
      <Download size={18} aria-hidden="true" />Ajouter Cuisine à l’écran d’accueil
    </button>
    {showInstructions && <p role="status">
      {isIOS()
        ? <><Share size={16} aria-hidden="true" /> Sur iPhone ou iPad : dans Safari, touche Partager, puis « Sur l’écran d’accueil ».</>
        : "Dans le menu du navigateur, choisis « Installer l’application » ou « Ajouter à l’écran d’accueil »."}
    </p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
