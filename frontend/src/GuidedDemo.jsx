import { useEffect, useState } from "react";
import { ArrowRight, FlaskConical, Volume2 } from "lucide-react";
import CompanyFinanceDashboard from "./CompanyFinanceDashboard";
import HaccpWorkspace from "./HaccpWorkspace";
import AgoraPipeline from "./AgoraPipeline";
import { API_BASE_URL } from "./lib/api";
import { fetchEntries } from "./companyFinance";
import { cancelSpeech, speakFr } from "./voice";
import { normalizeModuleText } from "./moduleCommandRouting";
import "./GuidedDemo.css";

const STEPS = [
  { id: "finance", label: "Finance", say: "Voici une vente et un achat fictifs. Comparez les recettes et les dépenses, sans toucher à vos vrais comptes." },
  { id: "haccp", label: "HACCP", say: "Le lot de poulet arrive à sa date limite demain. Retrouvez les deux étiquettes, puis essayez l’export du registre PDF." },
  { id: "agora", label: "AGORA", say: "Voici une proposition commerciale fictive. Le bouton PROPOSITION PDF permet de la télécharger sans clé API." },
  { id: "sentinel", label: "Sentinelle", say: "La Sentinelle relie l’achat et la réception grâce au même numéro de lot. Aucun fournisseur d’intelligence artificielle n’est appelé." },
];

export function demoCommand(text) {
  const command = normalizeModuleText(text);
  if (!/^(ouvre|ouvrir|affiche|montre|voir|consulter)\b/.test(command)) return null;
  if (/\b(finance|nummarius|recettes|achats)\b/.test(command)) return "finance";
  if (/\b(haccp|dlc|etiquettes)\b/.test(command)) return "haccp";
  if (/\b(agora|ventes|proposition)\b/.test(command)) return "agora";
  if (/\b(sentinelle|memoire)\b/.test(command)) return "sentinel";
  return null;
}

export default function GuidedDemo({ onExit, initialError = "" }) {
  const [step, setStep] = useState(0);
  const [events, setEvents] = useState([]);
  const [entries, setEntries] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState("");

  useEffect(() => {
    cancelSpeech();
    const controller = new AbortController();
    fetch(`${API_BASE_URL}/sentinel`, { signal: controller.signal }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Mémoire de démonstration indisponible.");
      if (!Array.isArray(data.events)) throw new Error("Réponse de mémoire de démonstration invalide.");
      if (!controller.signal.aborted) setEvents(data.events);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => { controller.abort(); cancelSpeech(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      const response = await fetch(`${API_BASE_URL}/enterprise/context`, { signal: controller.signal });
      const context = await response.json();
      if (!response.ok) throw new Error(context.detail || "Entreprise fictive indisponible.");
      const data = await Promise.all(["revenues", "expenses"].map(async (kind) => {
        const result = await fetchEntries({ companyId: context.company.id, kind, signal: controller.signal });
        return result.entries;
      }));
      if (!controller.signal.aborted) setEntries(data.flat());
    };
    load().catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, []);

  const leave = async () => {
    setBusy(true); setError(""); cancelSpeech();
    try { await onExit(); }
    catch (failure) { setError(failure.message); setBusy(false); }
  };
  const command = async (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    setError("");
    const target = demoCommand(text);
    if (target) {
      const next = STEPS.findIndex((item) => item.id === target);
      setStep(next); setAnswer(STEPS[next].say); speakFr(STEPS[next].say);
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/support`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Aide de démonstration indisponible.");
      setAnswer(data.answer); speakFr(data.answer);
    } catch (failure) { setError(failure.message); }
  };
  const active = STEPS[step];
  return <main className="guided-demo" data-testid="guided-demo">
    <header className="guided-demo-banner">
      <span><FlaskConical size={17} aria-hidden="true" /> ΣIRIUS · Mode Démonstration</span>
      <button type="button" onClick={leave} disabled={busy}>
        {busy ? "Nettoyage en cours…" : "Quitter la démo et nettoyer les données"}
      </button>
    </header>
    <p className="guided-demo-notice">Données fictives · aucun compte ni clé API nécessaire · aucune action réelle.</p>
    {error && <p role="alert">{error}</p>}
    <nav aria-label="Parcours de démonstration" className="guided-demo-tabs">
      {STEPS.map((item, index) => <button key={item.id} type="button" aria-current={step === index ? "step" : undefined}
        onClick={() => { cancelSpeech(); setStep(index); }}>{index + 1}. {item.label}</button>)}
    </nav>
    <section className="guided-demo-guidance">
      <p>{active.say}</p>
      <button type="button" onClick={() => speakFr(active.say)}><Volume2 size={16} /> Écouter l’aide locale</button>
      {step < STEPS.length - 1 && <button type="button" onClick={() => { cancelSpeech(); setStep(step + 1); }}>
        Étape suivante <ArrowRight size={16} /></button>}
    </section>
    <section className="guided-demo-module" aria-label={`Démonstration ${active.label}`}>
      {active.id === "finance" && <>
        <h2>Deux écritures d’exemple</h2>
        <ul>{entries.map((entry) => <li key={`${entry.kind}-${entry.id}`}>
          {entry.kind === "revenues" ? "Vente" : "Achat"} : {entry.values.amount_ht} € HT · {entry.values.business_reference}
        </li>)}</ul>
        <CompanyFinanceDashboard guidedDemo />
      </>}
      {active.id === "haccp" && <HaccpWorkspace initialTab="registre" guidedDemo />}
      {active.id === "agora" && <AgoraPipeline guidedDemo onClose={() => setStep(3)} />}
      {active.id === "sentinel" && <section>
        <h2>Les liens datés de la Sentinelle</h2>
        {events.map((event) => <article key={event.event_id}>
          <h3>{event.module === "finance" ? "Finance" : "HACCP"}</h3>
          <p>{event.text}</p><time>{new Date(event.valid_at).toLocaleString("fr-FR")}</time>
          <ul>{event.links.map((link) => <li key={link.event_id}>Relié à {link.module} par {link.via.map((entity) => entity.name).join(", ")}</li>)}</ul>
        </article>)}
      </section>}
    </section>
    <form onSubmit={command} className="guided-demo-command">
      <label htmlFor="demo-command">Commande locale ou aide (sans dictée IA)</label>
      <input id="demo-command" value={text} onChange={(event) => setText(event.target.value)}
        maxLength={2000} placeholder="Ouvre HACCP · aide sur les étiquettes" />
      <button type="submit">Envoyer</button>
    </form>
    {answer && <p role="status">{answer}</p>}
  </main>;
}
