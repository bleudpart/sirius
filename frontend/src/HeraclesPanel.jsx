// © 2026 Daniel Partel – ΣIRIUS Assistant. Tous droits réservés. Toute reproduction, modification, distribution ou utilisation non autorisée est strictement interdite. Logiciel protégé par le droit d'auteur (Code de la propriété intellectuelle – France).
import { useCallback, useEffect, useState } from "react";
import { X, Fingerprint, Search, Loader2, ExternalLink, ShieldAlert, AtSign, Phone, User, Globe, FileDown, Boxes } from "lucide-react";
import "./Heracles.css";
import MythosBackdrop from "@/MythosBackdrop";
import useDraggableCards from "@/useDraggableCards";
import Analysis3D from "@/Analysis3D";
import { buildDomainSearches, normalizeAuthorizedDomain, OSIRIS_MAP_URL } from "./domainOsint";

const API = (process.env.REACT_APP_BACKEND_URL || "") + "/api";

const TYPE_META = {
  username: { icon: Globe, label: "PSEUDO" },
  email: { icon: AtSign, label: "EMAIL" },
  phone: { icon: Phone, label: "TÉLÉPHONE" },
  name: { icon: User, label: "NOM" },
};

export default function HeraclesPanel({ onClose, onSpeak, initialInput }) {
  const isDomainRequest = String(initialInput || "").startsWith("domain:");
  const [char, setChar] = useState(null);
  useEffect(() => {
    fetch((process.env.REACT_APP_BACKEND_URL || "") + "/api/mythos/characters")
      .then(r => r.json())
      .then(d => {
        const p = d.characters.find(c => c.module === "HERACLES#");
        setChar(p);
      });
  }, []);
  const [input, setInput] = useState(isDomainRequest ? "" : initialInput || "");
  const [domain, setDomain] = useState(isDomainRequest ? initialInput.slice("domain:".length) : "");
  const [domainAuthorized, setDomainAuthorized] = useState(false);
  const [domainSources, setDomainSources] = useState({ crtsh: true, shodan: true, censys: true, hibp: false });
  const [domainLinks, setDomainLinks] = useState([]);
  const [domainError, setDomainError] = useState("");
  const [domainStatus, setDomainStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);
  const [error, setError] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [show3D, setShow3D] = useState(false);

  const investigate = useCallback(async (val) => {
    const v = (val || "").trim();
    if (!v) { setError("Identifiant vide — pseudo, email, numéro ou nom."); return; }
    if (!authorized) { setError("Confirme que ta démarche est légitime avant de lancer l'enquête."); return; }
    setBusy(true); setError(""); setOut(null);
    try {
      const r = await fetch(`${API}/heracles/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: v, authorized: true }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.detail || "Investigation impossible."); setBusy(false); return; }
      setOut(d);
      onSpeak && onSpeak(d.responseText + " " + (d.result && d.result.summary ? d.result.summary : ""));
    } catch (_) { setError("Backend injoignable."); }
    setBusy(false);
  }, [authorized, onSpeak]);

  const openDomainSources = (event) => {
    event.preventDefault();
    setDomainError("");
    setDomainStatus("");
    setDomainLinks([]);
    if (!domainAuthorized) {
      setDomainError("Confirme que tu possèdes ce domaine ou que tu es autorisé à le vérifier.");
      return;
    }
    const normalized = normalizeAuthorizedDomain(domain);
    if (!normalized) {
      setDomainError("Indique un nom de domaine public valide, sans chemin ni adresse IP.");
      return;
    }
    const selected = buildDomainSearches(normalized).filter((source) => domainSources[source.id]);
    if (!selected.length) {
      setDomainError("Sélectionne au moins une source.");
      return;
    }
    setDomain(normalized);
    setDomainLinks(selected);
    setDomainStatus(`Recherches préparées pour ${normalized}. Chaque source sélectionnée recevra ce domaine à l’ouverture.`);
    selected.forEach((source) => window.open(source.url, "_blank", "noopener,noreferrer"));
  };

  const exportPdf = useCallback(async () => {
    const reportId = out && out.result && out.result.report_id;
    if (!reportId) { setError("Rapport indisponible : relance l'enquête pour l'exporter."); return; }
    setExporting(true);
    try {
      const r = await fetch(`${API}/heracles/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report_id: reportId }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setError(d.detail || "Export PDF impossible.");
        setExporting(false);
        return;
      }
      const isPdf = (r.headers.get("Content-Type") || "").includes("application/pdf");
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `OSINT_${(out.parameters.input || "rapport").replace(/[^\w-]+/g, "_").slice(0, 40)}.${isPdf ? "pdf" : "html"}`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      onSpeak && onSpeak(isPdf ? "Rapport OSINT exporté en PDF." : "Rapport OSINT exporté en page imprimable.");
    } catch (_) { setError("Backend injoignable."); }
    setExporting(false);
  }, [out, onSpeak]);

  const res = out && out.result;
  const p = out && out.parameters;
  const TypeIcon = p ? (TYPE_META[p.inputType] || {}).icon : null;

  const dragRef = useDraggableCards([]);

  return (
    <div className="prime-screen" data-testid="heracles-panel" ref={dragRef}>
      <MythosBackdrop module="HERACLES#" state={busy ? "busy" : error ? "alert" : "idle"} />
      <header className="zeus-head">
        <div className="oracle-title font-divine" data-module-name="HERACLES"><Fingerprint size={20} /> HERACLES <span className="module-function">— INVESTIGATION OSINT</span></div>
        <button className="setup-close zeus-close" onClick={onClose} data-testid="heracles-close-btn"><X size={18} /></button>
      </header>
      {char && (
        <img
          src={char.image}
          alt={char.character}
          className="mythos-avatar"
        />
      )}
      <div className="prime-sub">DONNÉES PUBLIQUES · DOMAINE / PSEUDO / EMAIL / TÉLÉPHONE / NOM</div>

      <div className="argus-body">
        <section className="prime-card argus-wide her-domain" aria-label="Analyse passive d’un domaine">
          <h3>ANALYSE PASSIVE D’UN DOMAINE</h3>
          <p>Prépare des recherches publiques en lecture seule. ΣIRIUS ne scanne pas le domaine et ne vérifie pas les résultats à ta place.</p>
          <form onSubmit={openDomainSources}>
            <label htmlFor="heracles-domain">DOMAINE QUE TU ES AUTORISÉ À VÉRIFIER</label>
            <div className="her-searchrow">
              <input id="heracles-domain" className="vision-question her-input" value={domain} maxLength={253}
                onChange={(event) => setDomain(event.target.value)} placeholder="exemple.fr" data-testid="heracles-domain-input" />
              <button className="her-go" type="submit" disabled={!domainAuthorized} data-testid="heracles-domain-open">
                <Search size={14} /> PRÉPARER LES RECHERCHES
              </button>
            </div>
            <div className="her-domain-sources">
              {[
                ["crtsh", "crt.sh — certificats publics"],
                ["shodan", "Shodan — hôtes indexés"],
                ["censys", "Censys — hôtes et certificats"],
                ["hibp", "Have I Been Pwned — domaine vérifié"],
              ].map(([id, label]) => (
                <label key={id}><input type="checkbox" checked={domainSources[id]}
                  onChange={(event) => setDomainSources((current) => ({ ...current, [id]: event.target.checked }))}
                  data-testid={`heracles-source-${id}`} />{label}</label>
              ))}
            </div>
            <label className="her-domain-consent">
              <input type="checkbox" checked={domainAuthorized}
                onChange={(event) => setDomainAuthorized(event.target.checked)} data-testid="heracles-domain-authorized" />
              Je possède ce domaine ou j’ai l’autorisation de le vérifier. Je comprends que les sources cochées recevront son nom.
            </label>
            <p className="her-domain-note">HIBP exige que le domaine soit vérifié par son propriétaire. Shodan et Censys peuvent demander un compte ou limiter les résultats. Ces recherches passives ne sont ni un audit de sécurité ni un test d’intrusion.</p>
            {domainError && <p className="her-error" role="alert" data-testid="heracles-domain-error">{domainError}</p>}
            {domainStatus && <p className="her-domain-status" role="status" data-testid="heracles-domain-status">{domainStatus}</p>}
            {domainLinks.length > 0 && <ul className="her-domain-links">
              {domainLinks.map((source) => <li key={source.id}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}<ExternalLink size={12} /></a>
                <span>{source.note}</span>
              </li>)}
            </ul>}
          </form>
          <a className="her-domain-map" href={OSIRIS_MAP_URL} target="_blank" rel="noopener noreferrer">
            Ouvrir la carte OSIRIS dans un onglet séparé <ExternalLink size={13} />
          </a>
        </section>

        <section className="prime-card argus-wide">
          <div className="her-searchrow">
            <input
              className="vision-question her-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") investigate(input); }}
              placeholder="@pseudo · email@domaine.com · +33 6 12 34 56 78 · Prénom Nom"
              data-testid="heracles-input"
            />
            <button className="her-go" onClick={() => investigate(input)} disabled={busy || !authorized} data-testid="heracles-check-btn">
              {busy ? <Loader2 size={14} className="spin" /> : <Search size={14} />} ENQUÊTER
            </button>
          </div>
          <label className="her-domain-consent">
            <input type="checkbox" checked={authorized}
              onChange={(event) => setAuthorized(event.target.checked)} data-testid="heracles-authorized" />
            Ma démarche est légitime (vérification de mon identité numérique, d’un partenaire ou d’un fournisseur). Les plateformes vérifiées recevront ce pseudo.
          </label>

          {error && <div className="her-error" data-testid="heracles-error">{error}</div>}

          {res && (
            <div className="her-result" data-testid="heracles-result">
              <div className="her-typebadge" data-testid="heracles-type">
                {TypeIcon && <TypeIcon size={13} />} {(TYPE_META[p.inputType] || {}).label} · <b>{p.input}</b>
                {res.report_id && <button className="her-pdf" onClick={exportPdf} disabled={exporting} data-testid="heracles-pdf-btn" title="Exporter le rapport en PDF">
                  {exporting ? <Loader2 size={12} className="spin" /> : <FileDown size={12} />} RAPPORT PDF
                </button>}
                <button className="her-pdf" onClick={() => setShow3D(true)} data-testid="heracles-3d-btn" title="Projection 3D du rapport">
                  <Boxes size={12} /> VUE 3D
                </button>
              </div>
              <div className="her-summary">{res.summary}</div>

              {res.type === "username" && (
                <div className="her-grid" data-testid="heracles-platforms">
                  {res.results.map((it) => (
                    <a key={it.platform} className={`her-plat ${it.status}`} href={it.url} target="_blank" rel="noreferrer" data-testid={`heracles-plat-${it.platform}`}>
                      <span className="her-plat-name">{it.label}</span>
                      <span className={`her-plat-status ${it.status}`}>
                        {it.status === "trouvé" ? "TROUVÉ" : it.status === "absent" ? "ABSENT" : "INCERTAIN"}
                      </span>
                      <ExternalLink size={11} />
                    </a>
                  ))}
                </div>
              )}

              {res.type === "email" && (
                <div className="her-fields" data-testid="heracles-email">
                  <div><span>FORMAT</span><b className={res.validFormat ? "ok" : "bad"}>{res.validFormat ? "VALIDE" : "INVALIDE"}</b></div>
                  <div><span>DOMAINE</span><b>{res.domain}</b></div>
                  <div><span>MX (reçoit des mails)</span><b className={res.hasMX ? "ok" : "bad"}>{res.hasMX ? "OUI" : "NON"}</b></div>
                  <div><span>JETABLE</span><b className={res.disposable ? "bad" : "ok"}>{res.disposable ? "OUI" : "NON"}</b></div>
                  {res.mxRecords && res.mxRecords.length > 0 && (
                    <div className="her-mx"><span>SERVEURS MX</span><code>{res.mxRecords.join(", ")}</code></div>
                  )}
                </div>
              )}

              {res.type === "phone" && (
                <div className="her-fields" data-testid="heracles-phone">
                  <div><span>VALIDITÉ</span><b className={res.valid ? "ok" : "bad"}>{res.valid ? "VALIDE" : "INVALIDE"}</b></div>
                  {res.international && <div><span>FORMAT INTL</span><b>{res.international}</b></div>}
                  {res.region && <div><span>RÉGION</span><b>{res.region}</b></div>}
                  {res.lineType && <div><span>TYPE</span><b>{res.lineType}</b></div>}
                  {res.carrier && res.carrier !== "—" && <div><span>OPÉRATEUR</span><b>{res.carrier}</b></div>}
                </div>
              )}

              {res.type === "name" && (
                <div className="her-grid" data-testid="heracles-name">
                  {res.links.map((l) => (
                    <a key={l.label} className="her-plat" href={l.url} target="_blank" rel="noreferrer" data-testid={`heracles-link-${l.label.toLowerCase()}`}>
                      <span className="her-plat-name">{l.label}</span>
                      <ExternalLink size={11} />
                    </a>
                  ))}
                </div>
              )}

              <details className="her-intent">
                <summary>INTENT JSON — heracles.check</summary>
                <pre data-testid="heracles-intent-json">{JSON.stringify({
                  responseText: out.responseText, intent: out.intent,
                  parameters: out.parameters, requiresConfirmation: out.requiresConfirmation,
                }, null, 2)}</pre>
              </details>
            </div>
          )}

          <div className="her-disclaimer" data-testid="heracles-disclaimer">
            <ShieldAlert size={13} /> {out ? out.disclaimer : "Ce module analyse uniquement des données publiques. Utilisation réservée aux démarches légitimes, conformes à la loi et au respect de la vie privée."}
          </div>
        </section>
      </div>
      {show3D && res && (
        <Analysis3D
          title={`OSINT · ${(p && p.input) || ""}`}
          text={`${res.summary || ""}\n\n${out && out.responseText ? out.responseText : ""}`}
          onClose={() => setShow3D(false)}
        />
      )}
    </div>
  );
}
