import { loadApiKeys } from "@/apiKeyStorage";
// © 2026 Daniel Partel – ΣIRIUS Assistant. THÉMIS# — gestion d'entreprise (devis, factures, commandes, clients, compta, stocks, pièces PDF/OCR, modèles, BYOK).
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, LayoutDashboard, FileText, Package, Users, Coins, Boxes, LayoutTemplate, KeyRound, Plus, Trash2, ArrowRightLeft, Minus, FileDown, Archive, Upload, Eye, Bell, AlertTriangle, Mail, Download, Calculator, Landmark, History } from "lucide-react";
import { ConfirmButton } from "@/ConfirmButton";
import { EMAIL_HELP_URL } from "@/helpLinks";
import { speakAsCharacter } from "@/voice";
import "./Themis.css";
import { formatDocumentDate as isoToFr } from "./dateTime";

const API = (process.env.REACT_APP_BACKEND_URL || "") + "/api/themis";
const EUR = (n) => `${Number(n || 0).toFixed(2)} €`;
const ORDER_STATUSES = ["en_attente", "en_cours", "expédiée", "livrée", "annulée"];
const frToIso = (s) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((s || "").trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
};

const TABS = [
  ["dash", "Tableau de bord", LayoutDashboard, "Retrouvez vos chiffres et choisissez une action pour commencer."],
  ["docs", "Devis & factures", FileText, "Préparez vos documents et consultez leur suivi."],
  ["orders", "Commandes", Package, "Enregistrez et suivez les commandes de vos clients."],
  ["clients", "Clients", Users, "Ajoutez et retrouvez les coordonnées de vos clients."],
  ["pay", "Paiements & relances", Coins, "Enregistrez les règlements et préparez les relances."],
  ["compta", "Bilan & comptabilité", Calculator, "Consultez le journal, la TVA, les opérations bancaires et les prévisions."],
  ["pieces", "Pièces & PDF", Archive, "Archivez et suivez les pièces fournisseurs."],
  ["stock", "Stocks", Boxes, "Gérez vos articles et leurs mouvements de stock."],
  ["templates", "Modèles", LayoutTemplate, "Découvrez les modèles disponibles pour vos documents."],
  ["byok", "Clés API", KeyRound, "Configurez vos clés et les paramètres d’envoi par e-mail."],
];

function MonthlyChart({ data }) {
  if (!data || data.length === 0 || !data.some((d) => d.in > 0 || d.out > 0)) return null;
  const W = 720, H = 190, P = 34;
  const max = Math.max(1, ...data.map((d) => Math.max(d.in, d.out)));
  const x = (i) => P + (i * (W - 2 * P)) / Math.max(1, data.length - 1);
  const y = (v) => H - P - (v / max) * (H - 2 * P);
  const path = (key) => data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(" ");
  const area = (key) => `${path(key)} L${x(data.length - 1).toFixed(1)},${H - P} L${x(0).toFixed(1)},${H - P} Z`;
  return (
    <div className="th-chart" data-testid="themis-chart">
      <div className="th-chart-legend">
        <span className="th-gold">— ENCAISSEMENTS</span>
        <span className="th-cyan">— DÉPENSES (pièces fournisseurs)</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={P} x2={W - P} y1={y(max * f)} y2={y(max * f)} stroke="rgba(216,184,117,0.12)" strokeWidth="1" />
        ))}
        <path d={area("in")} fill="rgba(216,184,117,0.13)" />
        <path d={area("out")} fill="rgba(145,230,242,0.10)" />
        <path d={path("in")} fill="none" stroke="#d8b875" strokeWidth="2" />
        <path d={path("out")} fill="none" stroke="#91e6f2" strokeWidth="2" />
        {data.map((d, i) => (
          <g key={d.m}>
            <circle cx={x(i)} cy={y(d.in)} r="2.6" fill="#ffd75e" />
            <circle cx={x(i)} cy={y(d.out)} r="2.6" fill="#8be1ff" />
            <text x={x(i)} y={H - 10} textAnchor="middle" fill="#7fb6cc" fontSize="9">{d.m.slice(5)}/{d.m.slice(2, 4)}</text>
          </g>
        ))}
        <text x={P} y={y(max) - 6} fill="#9fc5d6" fontSize="9">{Math.round(max)} €</text>
      </svg>
    </div>
  );
}

function Lines({ lines, setLines }) {
  const upd = (i, k, v) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <div className="th-lines">
      {lines.map((l, i) => (
        <div className="th-line" key={i}>
          <input className="th-input" placeholder="Désignation" value={l.label} onChange={(e) => upd(i, "label", e.target.value)} data-testid={`themis-line-label-${i}`} />
          <input className="th-input th-qty" type="number" min="0" value={l.qty} onChange={(e) => upd(i, "qty", e.target.value)} title="Quantité" data-testid={`themis-line-qty-${i}`} />
          <input className="th-input th-qty" type="number" step="0.01" value={l.unit_price} onChange={(e) => upd(i, "unit_price", e.target.value)} title="Prix unitaire HT" data-testid={`themis-line-price-${i}`} />
          <select className="th-input th-qty th-vat" value={l.vat_rate ?? ""} onChange={(e) => upd(i, "vat_rate", e.target.value === "" ? null : Number(e.target.value))} title="TVA de la ligne" aria-label={`TVA de la ligne ${i + 1}`}>
            <option value="">TVA du document</option><option value="0">0 %</option><option value="5.5">5,5 %</option><option value="10">10 %</option><option value="20">20 %</option>
          </select>
          <button className="th-icon-btn" onClick={() => setLines(lines.filter((_, j) => j !== i))} data-testid={`themis-line-del-${i}`}><Trash2 size={12} /></button>
        </div>
      ))}
      <button className="th-mini-btn" onClick={() => setLines([...lines, { label: "", qty: 1, unit_price: 0 }])} data-testid="themis-add-line"><Plus size={12} /> LIGNE</button>
    </div>
  );
}

export default function ThemisPanel({ onClose, initialSource }) {
  const [char, setChar] = useState(null);
  useEffect(() => {
    fetch((process.env.REACT_APP_BACKEND_URL || "") + "/api/mythos/characters")
      .then(r => r.json())
      .then(d => {
        const p = d.characters.find(c => c.module === "THÉMIS#");
        setChar(p);
      });
  }, []);
  const [tab, setTab] = useState("dash");
  const tabBar = useRef(null);
  const formRef = useRef(null);
  const [focusForm, setFocusForm] = useState(null);
  useEffect(() => {
    tabBar.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [tab]);
  useEffect(() => {
    if (initialSource?.kind === "stock") setTab("stock");
    else if (initialSource?.kind === "facture") setTab("docs");
  }, [initialSource]);
  useEffect(() => {
    if (!focusForm || tab !== focusForm || !formRef.current) return;
    formRef.current.scrollIntoView?.({ block: "nearest" });
    formRef.current.querySelector("input, select, button")?.focus({ preventScroll: true });
    setFocusForm(null);
  }, [tab, focusForm]);
  const [stats, setStats] = useState(null);
  const [bilan, setBilan] = useState(null);
  const [docs, setDocs] = useState([]);
  const [orders, setOrders] = useState([]);
  const [clients, setClients] = useState([]);
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!initialSource?.id || !["stock", "facture"].includes(initialSource.kind)) return;
    const rows = initialSource.kind === "stock" ? items : docs;
    if (!rows.some((row) => row.id === initialSource.id)) return;
    document.getElementById(`themis-source-${initialSource.id}`)?.scrollIntoView?.({ block: "center" });
  }, [initialSource, items, docs, tab]);
  const [payments, setPayments] = useState([]);
  const [pieces, setPieces] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [err, setErr] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  const [docForm, setDocForm] = useState({ kind: "devis", client_id: "", lines: [{ label: "", qty: 1, unit_price: 0 }], tva: 20, template: "antique", due_date: "" });
  const [orderForm, setOrderForm] = useState({ client_id: "", lines: [{ label: "", qty: 1, unit_price: 0 }] });
  const [clientForm, setClientForm] = useState({ name: "", company: "", email: "", phone: "", address: "" });
  const [itemForm, setItemForm] = useState({ name: "", ref: "", price: 0, stock: 0, alert: 5 });
  const [stockReason, setStockReason] = useState("ajustement manuel");
  const [movementItem, setMovementItem] = useState(null);
  const [movements, setMovements] = useState([]);
  const [payForm, setPayForm] = useState({ doc_id: "", amount: "", method: "virement" });
  const [emailDoc, setEmailDoc] = useState(null);
  const [emailForm, setEmailForm] = useState({ to: "", subject: "", message: "", mail_type: "envoi" });
  const [sending, setSending] = useState(false);
  const [byok, setByok] = useState(() => { try { return JSON.parse(localStorage.getItem("themis_keys")) || {}; } catch (e) { return {}; } });
  const [accounting, setAccounting] = useState({ journal: [], tva: null, reconciliations: [], forecast: [] });
  const [relanceCandidates, setRelanceCandidates] = useState(null);
  const [sendingRelances, setSendingRelances] = useState(false);
  const [bankStatementPreview, setBankStatementPreview] = useState(null);
  const [importingStatement, setImportingStatement] = useState(false);
  const bankFileRef = useRef(null);
  const [journalForm, setJournalForm] = useState({ libelle: "", compte: "512000", debit: "", credit: "" });
  const [bankForm, setBankForm] = useState({ date: new Date().toISOString().slice(0, 10), compte_bancaire: "", solde_releve: "" });

  const load = useCallback(async () => {
    try {
      const [s, b, d, o, c, it, p, pc, t] = await Promise.all(
        ["stats", "bilan", "docs", "orders", "clients", "items", "payments", "pieces", "templates"].map((e) =>
          fetch(`${API}/${e}`).then((r) => { if (!r.ok) throw new Error(e); return r.json(); })));
      setStats(s); setBilan(b); setDocs(d.docs); setOrders(o.orders); setClients(c.clients);
      setItems(it.items); setPayments(p.payments); setPieces(pc.pieces); setTemplates(t.templates);
    } catch (e) { setErr("Impossible de joindre le backend THÉMIS."); }
  }, []);

  useEffect(() => { load(); }, [load]);
  const loadAccounting = useCallback(async () => {
    try {
      const [journal, tva, reconciliations, forecast] = await Promise.all([
        fetch(`${API}/journal`).then((r) => r.json()),
        fetch(`${API}/tva`).then((r) => r.json()),
        fetch(`${API}/reconciliations`).then((r) => r.json()),
        fetch(`${API}/previsionnel`).then((r) => r.json()),
      ]);
      setAccounting({ journal: journal.entries || [], tva, reconciliations: reconciliations.items || [], forecast: forecast.projections || [] });
    } catch (e) { setErr("Impossible de charger la comptabilité THÉMIS."); }
  }, []);
  useEffect(() => { if (tab === "compta") loadAccounting(); }, [tab, loadAccounting]);
  useEffect(() => {
    const t = setTimeout(() => speakAsCharacter("Thémis, gardienne de l'ordre. Votre entreprise est entre des mains rigoureuses.", { pitch: 0.95, rate: 0.88 }), 400);
    return () => clearTimeout(t);
  }, []);

  const post = async (path, body, method = "POST") => {
    let res;
    try {
      res = await fetch(`${API}/${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    } catch (e) { setErr("Backend THÉMIS injoignable."); return false; }
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      const detail = typeof d.detail === "string" ? d.detail
        : Array.isArray(d.detail) && d.detail[0] ? String(d.detail[0].msg || "Champs invalides.").replace(/^Value error,\s*/, "")
        : `Requête refusée (erreur ${res.status}).`;
      setErr(detail);
      return false;
    }
    setErr("");
    load();
    return true;
  };

  const showMovements = async (item) => {
    const response = await fetch(`${API}/items/${item.id}/movements`);
    if (response.ok) { const data = await response.json(); setMovementItem(data.item); setMovements(data.movements || []); }
  };

  const postAccounting = async (path, body) => {
    try {
      const response = await fetch(`${API}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error();
      setErr("");
      await loadAccounting();
      return true;
    } catch (e) { setErr("Enregistrement comptable impossible."); return false; }
  };

  const previewRelances = async () => {
    try {
      const response = await fetch(`${API}/relances`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days_threshold: 0, confirm: false }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Aperçu indisponible.");
      setRelanceCandidates(data.candidates || []);
    } catch (error) { setErr(error.message || "Aperçu des relances impossible."); }
  };

  const sendAllRelances = async () => {
    if (!relanceCandidates?.length || sendingRelances) return;
    if (!smtpConf()) { setErr("Configurez le serveur SMTP dans l'onglet CLÉS API avant l'envoi."); return; }
    if (!window.confirm(`Envoyer ${relanceCandidates.length} relance(s) maintenant ?`)) return;
    setSendingRelances(true);
    try {
      const response = await fetch(`${API}/relances`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days_threshold: 0, confirm: true, emetteur, smtp: smtpConf() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Envoi des relances refusé.");
      setRelanceCandidates([]);
      setErr(`${data.sent_count || 0} relance(s) envoyée(s), ${data.failed_count || 0} échec(s).`);
      await load();
    } catch (error) { setErr(error.message || "Envoi des relances impossible."); }
    setSendingRelances(false);
  };

  const previewBankStatement = async (file) => {
    if (!file) return;
    setImportingStatement(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(`${API}/bank-statements/preview`, { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Relevé bancaire invalide.");
      setBankStatementPreview(data);
    } catch (error) { setErr(error.message || "Lecture du relevé impossible."); }
    setImportingStatement(false);
  };

  const importBankStatement = async () => {
    if (!bankStatementPreview?.rows?.length) return;
    setImportingStatement(true);
    try {
      const response = await fetch(`${API}/bank-statements/import`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: bankStatementPreview.rows }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Import bancaire refusé.");
      setBankStatementPreview(null);
      await load();
      await loadAccounting();
      setErr("");
    } catch (error) { setErr(error.message || "Import bancaire impossible."); }
    setImportingStatement(false);
  };

  const groqKey = () => loadApiKeys().groq || "";

  const uploadPiece = async (file) => {
    if (!file || uploading) return;
    setUploading(true); setErr("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("k3_key", groqKey());
      const res = await fetch(`${API}/pieces/upload`, { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) setErr(typeof d.detail === "string" ? d.detail : "Envoi refusé.");
      else if (d.piece && d.piece.note) setErr(d.piece.note);
      else speakAsCharacter("Pièce comptable archivée et analysée.", { pitch: 0.95, rate: 0.9 });
      await load();
    } catch (e) { setErr("Envoi impossible — backend injoignable."); }
    setUploading(false);
  };

  const clientName = (id) => (clients.find((c) => c.id === id) || {}).name || "";
  const smtpConf = () => (byok.smtp_host || "").trim()
    ? { host: byok.smtp_host.trim(), port: Number(byok.smtp_port || 587), user: byok.smtp_user || "", password: byok.smtp_pass || "", from_email: byok.smtp_from || "", from_name: byok.smtp_name || "THÉMIS — ΣIRIUS" }
    : null;
  const openEmail = (d, relance = false) => {
    const cl = clients.find((c) => c.id === d.client_id) || {};
    const restant = Number(d.total_ttc || 0) - Number(d.paid || 0);
    const number = d.number || "attribuée lors de l’émission";
    if (relance) {
      setEmailForm({
        to: cl.email || "",
        subject: `Relance — Facture ${number}`,
        message: `Bonjour${cl.name ? " " + cl.name : ""},\n\nSauf erreur de notre part, la facture ${d.number} d’un montant restant de ${restant.toFixed(2)} € TTC${d.due_date ? `, arrivée à échéance le ${isoToFr(d.due_date)}` : ""}, demeure impayée à ce jour.\n\nNous vous serions reconnaissants de bien vouloir procéder à son règlement dans les meilleurs délais. Si votre paiement nous est déjà parvenu, veuillez ne pas tenir compte de ce message.\n\nCordialement,\n${emetteur || "ΣIRIUS"}`,
        mail_type: "relance",
      });
    } else {
      const kind = d.kind === "facture" ? "la facture" : "le devis";
      setEmailForm({
        to: cl.email || "",
        subject: d.kind === "facture" && d.status === "brouillon" ? "" : `${d.kind === "facture" ? "Facture" : "Devis"} ${number}`,
        message: `Bonjour${cl.name ? " " + cl.name : ""},\n\nVeuillez trouver ci-joint ${kind} ${number} d’un montant de ${Number(d.total_ttc || 0).toFixed(2)} € TTC${d.due_date ? `, à régler avant le ${isoToFr(d.due_date)}` : ""}.\n\nCordialement,\n${emetteur || "ΣIRIUS"}`,
        mail_type: "envoi",
      });
    }
    setEmailDoc(d);
  };
  const sendEmail = async () => {
    setSending(true);
    const ok = await post(`docs/${emailDoc.id}/email`, { ...emailForm, emetteur, smtp: smtpConf() });
    setSending(false);
    if (ok) {
      const num = emailDoc.number || "la facture émise";
      setEmailDoc(null);
      speakAsCharacter(`Le document ${num} a été transmis par e-mail.`, { pitch: 0.95, rate: 0.9 });
    }
  };
  const totalOf = (lines, tva = 0) => {
    const roundCents = (value) => Math.sign(value) * Math.round(Math.abs(value) + Number.EPSILON);
    const basesByRate = new Map();
    for (const line of lines) {
      const baseCents = roundCents(Number(line.qty || 0) * Number(line.unit_price || 0) * 100);
      const rate = line.vat_rate == null ? Number(tva) : Number(line.vat_rate);
      basesByRate.set(rate, (basesByRate.get(rate) || 0) + baseCents);
    }
    const htCents = [...basesByRate.values()].reduce((sum, base) => sum + base, 0);
    const vatCents = [...basesByRate].reduce((sum, [rate, base]) => sum + roundCents(base * rate / 100), 0);
    return (htCents + vatCents) / 100;
  };
  const factures = docs.filter((d) => d.kind === "facture");
  const documentLabel = (d) => d.number || `BROUILLON-${String(d.id).slice(0, 8)}`;
  const todayIso = new Date().toISOString().slice(0, 10);
  const isLate = (d) => d.kind === "facture" && d.status === "envoyé" && d.due_date && d.due_date.slice(0, 10) < todayIso;
  const lastMail = (d) => (d.emails || [])[(d.emails || []).length - 1];
  const emetteur = (() => { try { const p = JSON.parse(localStorage.getItem("sirius_profile")) || {}; return p.company || p.name || ""; } catch (e) { return ""; } })();
  const pdfUrl = (d) => `${API}/docs/${d.id}/pdf?emetteur=${encodeURIComponent(emetteur)}`;
  const activeSection = TABS.find(([id]) => id === tab);
  const openForm = (section, kind) => {
    if (kind) setDocForm((form) => ({ ...form, kind }));
    setFocusForm(section);
    setTab(section);
  };

  return (
    <div className="prime-screen themis-screen" data-testid="themis-panel">
      <header className="zeus-head">
        <div className="oracle-title font-divine" data-module-name="THÉMIS"><img src="/holo/logo-themis.png" alt="" className="th-logo" data-testid="themis-logo" /> THÉMIS <span className="module-function">— GESTION D’ENTREPRISE</span></div>
        <button className="setup-close zeus-close" onClick={onClose} data-testid="themis-close-btn"><X size={18} /></button>
      </header>
      {char && (
        <img
          src={char.image}
          alt={char.character}
          className="mythos-avatar"
        />
      )}
      <div className="prime-sub th-sub">Vos documents, paiements et stocks dans un même espace.</div>

      <div className="th-nav-intro">
        <strong>Toutes les rubriques</strong>
        <span>Faites défiler pour les parcourir sur petit écran.</span>
      </div>
      <nav ref={tabBar} className="th-tabs" aria-label="Rubriques de gestion">
        {TABS.map(([id, label, Icon]) => (
          <button type="button" key={id} aria-current={tab === id ? "page" : undefined} className={`th-tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)} data-testid={`themis-tab-${id}`}>
            <Icon size={13} /> {label}
          </button>
        ))}
      </nav>

      {err && (
        <div className="th-error" data-testid="themis-error">
          <AlertTriangle size={14} /> {err}
          <button className="th-error-close" onClick={() => setErr("")} data-testid="themis-error-close"><X size={13} /></button>
        </div>
      )}

      <div className="argus-body th-body">
        <div className="th-section-intro">
          <h2>{activeSection[1]}</h2>
          <p>{activeSection[3]}</p>
        </div>
        {tab === "dash" && (
          <section className="th-start" aria-labelledby="themis-start-title">
            <h3 id="themis-start-title">Que souhaitez-vous faire ?</h3>
            <p>Choisissez un point de départ. Vous pourrez vérifier les informations avant tout enregistrement.</p>
            <div className="th-start-grid">
              <button type="button" className="th-start-action" onClick={() => openForm("docs", "devis")} data-testid="themis-start-quote">
                <FileText size={19} aria-hidden="true" /><span><b>Préparer un devis</b><small>Proposer une prestation ou une vente</small></span>
              </button>
              <button type="button" className="th-start-action" onClick={() => openForm("docs", "facture")} data-testid="themis-start-invoice">
                <FileText size={19} aria-hidden="true" /><span><b>Préparer une facture</b><small>Renseigner un nouveau document</small></span>
              </button>
              <button type="button" className="th-start-action" onClick={() => openForm("clients")} data-testid="themis-start-client">
                <Users size={19} aria-hidden="true" /><span><b>Ajouter un client</b><small>Enregistrer ses coordonnées</small></span>
              </button>
              <button type="button" className="th-start-action" onClick={() => openForm("stock")} data-testid="themis-start-stock">
                <Boxes size={19} aria-hidden="true" /><span><b>Gérer les stocks</b><small>Consulter ou ajouter des articles</small></span>
              </button>
            </div>
          </section>
        )}
        {tab === "dash" && stats && (
          <>
            <div className="th-cards" data-testid="themis-stats">
              <div className="th-card gold"><span>ENCAISSÉ</span><b>{EUR(stats.encaisse)}</b></div>
              <div className="th-card"><span>À ENCAISSER</span><b>{EUR(stats.a_encaisser)}</b></div>
              <div className="th-card"><span>DEVIS EN COURS</span><b>{stats.devis_en_cours}</b></div>
              <div className="th-card"><span>FACTURES IMPAYÉES</span><b>{stats.factures_impayees}</b></div>
              <div className="th-card"><span>COMMANDES ACTIVES</span><b>{stats.commandes_actives}</b></div>
              <div className="th-card"><span>CLIENTS</span><b>{stats.nb_clients}</b></div>
            </div>
            <div className="th-dash-actions">
              <a className="th-btn" href={`${API}/export`} download data-testid="themis-export-btn"><Download size={13} /> EXPORT COMPTABLE (ZIP)</a>
            </div>
            <MonthlyChart data={stats.monthly} />
            {stats.stock_alerts.length > 0 && (
              <div className="th-alert" data-testid="themis-stock-alerts"><AlertTriangle size={13} /> STOCK BAS : {stats.stock_alerts.map((i) => `${i.name} (${i.stock})`).join(" · ")}</div>
            )}
            {bilan && bilan.pieces_a_payer > 0 && (
              <div className="th-alert th-alert-gold" data-testid="themis-pieces-alert"><Archive size={13} /> {bilan.pieces_a_payer} pièce(s) fournisseur à payer — {EUR(bilan.total_pieces_a_payer)}</div>
            )}
            {bilan && bilan.echeances.length > 0 && (
              <>
                <div className="th-section-title"><Bell size={11} /> RAPPELS D’ÉCHÉANCES</div>
                <table className="th-table" data-testid="themis-echeances"><tbody>
                  {bilan.echeances.map((e) => (
                    <tr key={e.number}>
                      <td><b className="th-gold">{e.number}</b></td><td>{e.client || "—"}</td>
                      <td>{EUR(e.restant)}</td><td>{isoToFr(e.due_date)}</td>
                      <td><span className={`th-ech ${e.days < 0 ? "late" : e.days <= 7 ? "soon" : ""}`}>
                        {e.days < 0 ? `RETARD ${-e.days} J` : e.days === 0 ? "AUJOURD’HUI" : `DANS ${e.days} J`}</span></td>
                      <td>{e.days < 0 && (() => { const doc = docs.find((x) => x.number === e.number); return doc ? <button className="th-icon-btn th-late-btn" title="Relancer le client" onClick={() => openEmail(doc, true)} data-testid={`themis-ech-relance-${e.number}`}><Bell size={12} /></button> : null; })()}</td>
                    </tr>
                  ))}
                </tbody></table>
              </>
            )}
            <div className="th-section-title">DERNIERS DOCUMENTS</div>
            {stats.derniers_docs.length === 0 && <p className="th-note">Aucun document pour le moment. Préparez un devis ou une facture pour commencer.</p>}
            <table className="th-table"><tbody>
              {stats.derniers_docs.map((d) => (
                <tr key={d.id}><td>{d.number}</td><td>{d.client_name || clientName(d.client_id)}</td><td>{EUR(d.total_ttc)}</td><td><span className={`th-badge s-${d.status}`}>{d.status}</span></td></tr>
              ))}
            </tbody></table>
          </>
        )}

        {tab === "docs" && (
          <div className="th-split">
            <div className="th-form-card" ref={formRef}>
              <div className="th-section-title">NOUVEAU DOCUMENT</div>
              <div className="th-row">
                <select className="th-input" value={docForm.kind} onChange={(e) => setDocForm({ ...docForm, kind: e.target.value })} data-testid="themis-doc-kind">
                  <option value="devis">Devis</option><option value="facture">Facture</option>
                </select>
                <select className="th-input" value={docForm.client_id} onChange={(e) => setDocForm({ ...docForm, client_id: e.target.value })} data-testid="themis-doc-client">
                  <option value="">— Client —</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <Lines lines={docForm.lines} setLines={(l) => setDocForm({ ...docForm, lines: l })} />
              <div className="th-row">
                <input className="th-input th-qty" type="number" value={docForm.tva} onChange={(e) => setDocForm({ ...docForm, tva: e.target.value })} title="TVA %" data-testid="themis-doc-tva" />
                <select className="th-input" value={docForm.template} onChange={(e) => setDocForm({ ...docForm, template: e.target.value })} data-testid="themis-doc-template">
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <input className="th-input" placeholder="Échéance — JJ/MM/AAAA" value={docForm.due_date} onChange={(e) => setDocForm({ ...docForm, due_date: e.target.value })} title="Date d’échéance" data-testid="themis-doc-due" />
              <div className="th-total">TOTAL TTC : <b>{EUR(totalOf(docForm.lines, docForm.tva))}</b></div>
              <button className="th-btn gold" data-testid="themis-doc-create" onClick={async () => {
                const ok = await post("docs", { ...docForm, due_date: frToIso(docForm.due_date), client_name: clientName(docForm.client_id), tva: Number(docForm.tva), lines: docForm.lines.map((l) => ({ ...l, qty: Number(l.qty), unit_price: Number(l.unit_price) })) });
                if (ok) setDocForm({ ...docForm, lines: [{ label: "", qty: 1, unit_price: 0 }], due_date: "" });
              }}>CRÉER</button>
            </div>
            <div className="th-list">
              <table className="th-table" aria-label="Devis et factures" data-testid="themis-docs-table">
                <thead><tr><th scope="col">Document</th><th scope="col">Client</th><th scope="col">Montant TTC</th><th scope="col">Statut</th><th scope="col">Actions</th></tr></thead><tbody>
                {docs.map((d) => (
                  <tr key={d.id} id={`themis-source-${d.id}`} className={initialSource?.kind === "facture" && initialSource.id === d.id ? "th-source-focus" : ""}>
                    <td data-label="Document">
                      <b className={d.kind === "facture" ? "th-gold" : "th-cyan"}>{documentLabel(d)}</b>
                      {lastMail(d) && (
                        <><br /><span className="th-mailtrace" data-testid={`themis-mails-${documentLabel(d)}`} title={(d.emails || []).map((m) => `${m.type === "relance" ? "Relance" : "Envoi"} le ${isoToFr(m.date.slice(0, 10))} → ${m.to}`).join("\n")}>
                          <Mail size={9} /> {(d.emails || []).length} envoi{(d.emails || []).length > 1 ? "s" : ""} · {isoToFr(lastMail(d).date.slice(0, 10))} → {lastMail(d).to}
                        </span></>
                      )}
                    </td>
                    <td data-label="Client">{d.client_name || clientName(d.client_id)}</td>
                    <td data-label="Montant TTC">{EUR(d.total_ttc)}{d.kind === "facture" && d.paid > 0 && <small> ({EUR(d.paid)} reçu)</small>}</td>
                    <td data-label="Statut">
                      <select className="th-input th-status" aria-label={`Statut de ${documentLabel(d)}`} value={d.status} disabled={d.kind === "facture" ? d.status !== "brouillon" : !["brouillon", "envoyé"].includes(d.status)} onChange={(e) => post(`docs/${d.id}/status`, { status: e.target.value }, "PUT")} data-testid={`themis-doc-status-${documentLabel(d)}`}>
                        {(d.kind === "facture" ? d.status === "brouillon" ? ["brouillon", "envoyé"] : [d.status] : d.status === "brouillon" ? ["brouillon", "envoyé", "refusé"] : d.status === "envoyé" ? ["envoyé", "accepté", "refusé"] : [d.status]).map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="th-actions" data-label="Actions">
                      <a className="th-icon-btn" href={pdfUrl(d)} target="_blank" rel="noreferrer" title="Télécharger le PDF" data-testid={`themis-pdf-${documentLabel(d)}`}><FileDown size={12} /></a>
                      <button className="th-icon-btn" title="Envoyer par e-mail" onClick={() => openEmail(d)} data-testid={`themis-email-${documentLabel(d)}`}><Mail size={12} /></button>
                      {isLate(d) && <button className="th-icon-btn th-late-btn" title="Relancer le client (facture en retard)" onClick={() => openEmail(d, true)} data-testid={`themis-relance-${documentLabel(d)}`}><Bell size={12} /></button>}
                      {d.kind === "devis" && ["envoyé", "accepté"].includes(d.status) && <button className="th-icon-btn" title="Convertir en facture" onClick={() => post(`docs/${d.id}/convert`)} data-testid={`themis-convert-${documentLabel(d)}`}><ArrowRightLeft size={12} /></button>}
                      {!(d.kind === "facture" && d.status !== "brouillon") && <ConfirmButton className="th-icon-btn" onConfirm={() => post(`docs/${d.id}`, null, "DELETE")} testId={`themis-doc-del-${documentLabel(d)}`}><Trash2 size={12} /></ConfirmButton>}
                    </td>
                  </tr>
                ))}
              </tbody></table>
            </div>
          </div>
        )}

        {tab === "orders" && (
          <div className="th-split">
            <div className="th-form-card">
              <div className="th-section-title">NOUVELLE COMMANDE</div>
              <select className="th-input" value={orderForm.client_id} onChange={(e) => setOrderForm({ ...orderForm, client_id: e.target.value })} data-testid="themis-order-client">
                <option value="">— Client —</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <Lines lines={orderForm.lines} setLines={(l) => setOrderForm({ ...orderForm, lines: l })} />
              <div className="th-total">TOTAL : <b>{EUR(totalOf(orderForm.lines, 20))}</b></div>
              <button className="th-btn gold" data-testid="themis-order-create" onClick={async () => {
                const ok = await post("orders", { ...orderForm, client_name: clientName(orderForm.client_id), lines: orderForm.lines.map((l) => ({ ...l, qty: Number(l.qty), unit_price: Number(l.unit_price) })) });
                if (ok) setOrderForm({ client_id: "", lines: [{ label: "", qty: 1, unit_price: 0 }] });
              }}>ENREGISTRER</button>
            </div>
            <div className="th-list">
              <table className="th-table" data-testid="themis-orders-table"><tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td><b className="th-gold">{o.number}</b></td><td>{o.client_name}</td><td>{EUR(o.total)}</td>
                    <td>
                      <select className="th-input th-status" value={o.status} onChange={(e) => post(`orders/${o.id}/status`, { status: e.target.value }, "PUT")} data-testid={`themis-order-status-${o.number}`}>
                        {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    <td><ConfirmButton className="th-icon-btn" onConfirm={() => post(`orders/${o.id}`, null, "DELETE")} testId={`themis-order-del-${o.number}`}><Trash2 size={12} /></ConfirmButton></td>
                  </tr>
                ))}
              </tbody></table>
            </div>
          </div>
        )}

        {tab === "clients" && (
          <div className="th-split">
            <div className="th-form-card" ref={formRef}>
              <div className="th-section-title">NOUVEAU CLIENT</div>
              {["name", "company", "email", "phone", "address"].map((k) => (
                <input key={k} className="th-input" placeholder={{ name: "Nom *", company: "Société", email: "E-mail", phone: "Téléphone", address: "Adresse" }[k]} value={clientForm[k]} onChange={(e) => setClientForm({ ...clientForm, [k]: e.target.value })} data-testid={`themis-client-${k}`} />
              ))}
              <button className="th-btn gold" data-testid="themis-client-create" disabled={!clientForm.name.trim()} onClick={async () => {
                const ok = await post("clients", clientForm);
                if (ok) setClientForm({ name: "", company: "", email: "", phone: "", address: "" });
              }}>AJOUTER</button>
            </div>
            <div className="th-list">
              <table className="th-table" data-testid="themis-clients-table"><tbody>
                {clients.map((c) => (
                  <tr key={c.id}><td><b className="th-gold">{c.name}</b></td><td>{c.company}</td><td>{c.email}<br />{c.phone}</td>
                    <td><ConfirmButton className="th-icon-btn" onConfirm={() => post(`clients/${c.id}`, null, "DELETE")} testId={`themis-client-del-${c.name}`}><Trash2 size={12} /></ConfirmButton></td></tr>
                ))}
              </tbody></table>
            </div>
          </div>
        )}

        {tab === "pay" && stats && (
          <div className="th-split">
            <div className="th-form-card">
              <div className="th-section-title">ENREGISTRER UN PAIEMENT</div>
              <select className="th-input" value={payForm.doc_id} onChange={(e) => setPayForm({ ...payForm, doc_id: e.target.value })} data-testid="themis-pay-doc">
                <option value="">— Facture —</option>
                {factures.filter((f) => f.status === "envoyé").map((f) => <option key={f.id} value={f.id}>{f.number} · {EUR(f.total_ttc - (f.paid || 0))} restant</option>)}
              </select>
              <div className="th-row">
                <input className="th-input" type="number" step="0.01" placeholder="Montant €" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} data-testid="themis-pay-amount" />
                <select className="th-input" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} data-testid="themis-pay-method">
                  {["virement", "carte", "espèces", "chèque", "crypto"].map((m) => <option key={m}>{m}</option>)}
                </select>
              </div>
              <button className="th-btn gold" data-testid="themis-pay-create" disabled={!payForm.amount} onClick={async () => {
                const ok = await post("payments", { ...payForm, amount: Number(payForm.amount) });
                if (ok) setPayForm({ doc_id: "", amount: "", method: "virement" });
              }}>ENCAISSER</button>
              <div className="th-section-title" style={{ marginTop: 18 }}>COMPTABILITÉ</div>
              <button className="th-btn" onClick={previewRelances}><Bell size={13} /> VOIR LES RELANCES ÉCHUES</button>
              {relanceCandidates && <div className="th-compta" data-testid="themis-relance-preview">
                <b>{relanceCandidates.length} facture(s) à relancer</b>
                {relanceCandidates.map((candidate) => { const doc = docs.find((item) => item.id === candidate.id); return <div key={candidate.id}>{candidate.number} · {EUR(candidate.remaining)} · {candidate.days_late} j <button className="th-icon-btn" disabled={!doc || !candidate.email} title={!candidate.email ? "Adresse e-mail absente" : "Préparer la relance"} onClick={() => doc && openEmail(doc, true)}><Mail size={11} /></button></div>; })}
                {relanceCandidates.length > 0 && <button className="th-btn gold" onClick={sendAllRelances} disabled={sendingRelances}><Mail size={13} /> {sendingRelances ? "ENVOI…" : `ENVOYER LES ${relanceCandidates.length} RELANCES`}</button>}
              </div>}
              <div className="th-compta">
                <div>Encaissé : <b className="th-gold">{EUR(stats.encaisse)}</b></div>
                <div>À encaisser : <b className="th-cyan">{EUR(stats.a_encaisser)}</b></div>
                {bilan && <div>Pièces fournisseurs à payer : <b className="th-gold">{EUR(bilan.total_pieces_a_payer)}</b></div>}
                {Object.entries(stats.by_method).map(([m, v]) => <div key={m}>— {m} : {EUR(v)}</div>)}
              </div>
            </div>
            <div className="th-list">
              <table className="th-table" data-testid="themis-payments-table"><tbody>
                {payments.map((p) => (
                  <tr key={p.id}><td><b className="th-gold">{EUR(p.amount)}</b></td><td>{p.method}</td>
                    <td>{(factures.find((f) => f.id === p.doc_id) || {}).number || "—"}</td>
                    <td>{isoToFr(p.created_at)}</td>
                    <td><ConfirmButton className="th-icon-btn" onConfirm={() => post(`payments/${p.id}`, null, "DELETE")} testId={`themis-pay-del-${p.id}`}><Trash2 size={12} /></ConfirmButton></td></tr>
                ))}
              </tbody></table>
            </div>
          </div>
        )}

        {tab === "compta" && accounting.tva && (
          <div className="th-compta-page" data-testid="themis-compta">
            <div className="th-section-title"><Calculator size={13} /> JOURNAL, TVA, BANQUE & PRÉVISIONNEL</div>
            <p className="th-note">Outil de pilotage basé sur les données THÉMIS. Faites valider les déclarations par votre comptable.</p>
            <div className="th-form-card" data-testid="themis-bank-import">
              <div className="th-section-title"><Landmark size={13} /> IMPORTER UN RELEVÉ BANCAIRE</div>
              <input ref={bankFileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { previewBankStatement(e.target.files?.[0]); e.target.value = ""; }} />
              <button className="th-btn" disabled={importingStatement} onClick={() => bankFileRef.current?.click()}><Upload size={13} /> {importingStatement ? "LECTURE…" : "CHOISIR UN CSV"}</button>
              <span className="th-note">Colonnes attendues : date, libellé, montant, référence facultative. Dates ISO ou JJ/MM/AAAA.</span>
              {bankStatementPreview && <div className="th-compta" data-testid="themis-bank-preview"><b>{bankStatementPreview.count} opération(s) · Total {EUR(bankStatementPreview.total)}</b>{bankStatementPreview.rows.slice(0, 8).map((row, index) => <div key={`${row.date}-${index}`}>{row.date} · {row.libelle || "Sans libellé"} · {EUR(row.montant)}</div>)}<button className="th-btn gold" onClick={importBankStatement} disabled={importingStatement}>CONFIRMER L’IMPORT</button><button className="th-btn" onClick={() => setBankStatementPreview(null)}>ANNULER</button></div>}
            </div>
            <div className="th-cards">
              <div className="th-card"><span>CA HT (PÉRIODE)</span><b>{EUR(accounting.tva.ca_ht)}</b></div>
              <div className="th-card gold"><span>TVA COLLECTÉE</span><b>{EUR(accounting.tva.tva_collectee)}</b></div>
              <div className="th-card"><span>TVA DÉDUCTIBLE</span><b>{EUR(accounting.tva.tva_deductible)}</b></div>
              <div className="th-card gold"><span>TVA NETTE À PAYER</span><b>{EUR(accounting.tva.a_payer)}</b></div>
            </div>
            <div className="th-split">
              <div className="th-form-card">
                <div className="th-section-title">NOUVELLE ÉCRITURE</div>
                <input className="th-input" placeholder="Libellé" value={journalForm.libelle} onChange={(e) => setJournalForm({ ...journalForm, libelle: e.target.value })} />
                <div className="th-row"><input className="th-input" placeholder="Compte" value={journalForm.compte} onChange={(e) => setJournalForm({ ...journalForm, compte: e.target.value })} /><input className="th-input" type="date" /></div>
                <div className="th-row"><input className="th-input" type="number" placeholder="Débit" value={journalForm.debit} onChange={(e) => setJournalForm({ ...journalForm, debit: e.target.value })} /><input className="th-input" type="number" placeholder="Crédit" value={journalForm.credit} onChange={(e) => setJournalForm({ ...journalForm, credit: e.target.value })} /></div>
                <button className="th-btn gold" disabled={!journalForm.libelle} onClick={async () => { const ok = await postAccounting("journal", { ...journalForm, debit: Number(journalForm.debit || 0), credit: Number(journalForm.credit || 0) }); if (ok) setJournalForm({ ...journalForm, libelle: "", debit: "", credit: "" }); }}>AJOUTER AU JOURNAL</button>
                <div className="th-section-title" style={{ marginTop: 18 }}><Landmark size={12} /> RAPPROCHEMENT BANCAIRE</div>
                <input className="th-input" type="date" value={bankForm.date} onChange={(e) => setBankForm({ ...bankForm, date: e.target.value })} />
                <input className="th-input" placeholder="Compte bancaire" value={bankForm.compte_bancaire} onChange={(e) => setBankForm({ ...bankForm, compte_bancaire: e.target.value })} />
                <input className="th-input" type="number" placeholder="Solde du relevé" value={bankForm.solde_releve} onChange={(e) => setBankForm({ ...bankForm, solde_releve: e.target.value })} />
                <button className="th-btn" disabled={!bankForm.solde_releve} onClick={async () => { const ok = await postAccounting("reconciliations", { ...bankForm, solde_releve: Number(bankForm.solde_releve) }); if (ok) setBankForm({ ...bankForm, solde_releve: "" }); }}>RAPPROCHER</button>
              </div>
              <div className="th-list">
                <div className="th-section-title">JOURNAL COMPTABLE</div>
                <table className="th-table"><tbody>{accounting.journal.map((entry) => <tr key={entry.id}><td>{entry.date}</td><td>{entry.compte}</td><td>{entry.libelle}</td><td>{EUR(entry.debit)}</td><td>{EUR(entry.credit)}</td></tr>)}</tbody></table>
                <div className="th-section-title" style={{ marginTop: 18 }}>PRÉVISIONNEL À 6 MOIS</div>
                <table className="th-table"><tbody>{accounting.forecast.map((month) => <tr key={month.month}><td><b>{month.month}</b></td><td>Entrées {EUR(month.in)}</td><td>Sorties {EUR(month.out)}</td><td className={month.solde >= 0 ? "th-gold" : "th-late"}>Solde {EUR(month.solde)}</td></tr>)}</tbody></table>
                {accounting.reconciliations.length > 0 && <><div className="th-section-title" style={{ marginTop: 18 }}>RAPPROCHEMENTS</div><table className="th-table"><tbody>{accounting.reconciliations.map((item) => <tr key={item.id}><td>{item.date}</td><td>Compta {EUR(item.solde_comptable)}</td><td>Relevé {EUR(item.solde_releve)}</td><td>Écart {EUR(item.difference)}</td><td>{item.status}</td></tr>)}</tbody></table></>}
              </div>
            </div>
          </div>
        )}

        {tab === "pieces" && (
          <div className="th-pieces">
            <div
              className={`th-drop ${uploading ? "busy" : ""}`}
              data-testid="themis-drop-zone"
              onClick={() => !uploading && fileRef.current && fileRef.current.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); uploadPiece(e.dataTransfer.files && e.dataTransfer.files[0]); }}
            >
              <input ref={fileRef} type="file" accept=".pdf,image/png,image/jpeg,image/webp" style={{ display: "none" }} onChange={(e) => { uploadPiece(e.target.files && e.target.files[0]); e.target.value = ""; }} data-testid="themis-file-input" />
              <Upload size={22} />
              {uploading
                ? <span className="th-drop-busy">LECTURE DE LA PIÈCE EN COURS — extraction IA de la date, du fournisseur et des montants…</span>
                : <span>Déposez ici une facture PDF ou un document scanné (PNG, JPG) — Thémis lit automatiquement la date, le fournisseur, le HT, la TVA et le TTC.</span>}
            </div>
            {!groqKey() && <p className="th-note">Astuce : renseignez votre clé Groq dans les réglages de ΣIRIUS pour activer la lecture automatique (OCR) des pièces.</p>}
            <table className="th-table" data-testid="themis-pieces-table"><tbody>
              {pieces.map((p) => (
                <tr key={p.id} className={p.status === "à_payer" ? "" : "th-paid"}>
                  <td><b className="th-gold">{p.fournisseur || p.filename}</b><br /><small>{p.numero || p.filename}</small></td>
                  <td>{isoToFr(p.date)}</td>
                  <td><small>HT</small> {EUR(p.total_ht)}<br /><small>TVA</small> {EUR(p.tva)}</td>
                  <td><b className="th-cyan">{EUR(p.total_ttc)}</b></td>
                  <td>
                    <select className="th-input th-status" value={p.status} onChange={(e) => post(`pieces/${p.id}`, { status: e.target.value }, "PUT")} data-testid={`themis-piece-status-${p.id}`}>
                      <option value="à_payer">à payer</option><option value="payé">payé</option>
                    </select>
                  </td>
                  <td className="th-actions">
                    <a className="th-icon-btn" href={`${API}/pieces/${p.id}/file`} target="_blank" rel="noreferrer" title="Voir la pièce" data-testid={`themis-piece-view-${p.id}`}><Eye size={12} /></a>
                    <ConfirmButton className="th-icon-btn" onConfirm={() => post(`pieces/${p.id}`, null, "DELETE")} testId={`themis-piece-del-${p.id}`}><Trash2 size={12} /></ConfirmButton>
                  </td>
                </tr>
              ))}
              {pieces.length === 0 && <tr><td className="th-empty">Aucune pièce archivée pour l’instant.</td></tr>}
            </tbody></table>
          </div>
        )}

        {tab === "stock" && (
          <div className="th-split">
            <div className="th-form-card" ref={formRef}>
              <div className="th-section-title">NOUVEL ARTICLE</div>
              <input className="th-input" placeholder="Nom *" value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} data-testid="themis-item-name" />
              <div className="th-row">
                <input className="th-input" placeholder="Réf." value={itemForm.ref} onChange={(e) => setItemForm({ ...itemForm, ref: e.target.value })} data-testid="themis-item-ref" />
                <input className="th-input th-qty" type="number" step="0.01" placeholder="Prix" value={itemForm.price} onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })} title="Prix HT" data-testid="themis-item-price" />
              </div>
              <div className="th-row">
                <input className="th-input th-qty" type="number" placeholder="Stock" value={itemForm.stock} onChange={(e) => setItemForm({ ...itemForm, stock: e.target.value })} title="Stock initial" data-testid="themis-item-stock" />
                <input className="th-input th-qty" type="number" placeholder="Seuil" value={itemForm.alert} onChange={(e) => setItemForm({ ...itemForm, alert: e.target.value })} title="Seuil d’alerte" data-testid="themis-item-alert" />
              </div>
              <input className="th-input" placeholder="Motif des mouvements" value={stockReason} onChange={(e) => setStockReason(e.target.value)} />
              <button className="th-btn gold" data-testid="themis-item-create" disabled={!itemForm.name} onClick={async () => {
                const ok = await post("items", { ...itemForm, price: Number(itemForm.price), stock: Number(itemForm.stock), alert: Number(itemForm.alert) });
                if (ok) setItemForm({ name: "", ref: "", price: 0, stock: 0, alert: 5 });
              }}>AJOUTER</button>
            </div>
            <div className="th-list">
              <table className="th-table" aria-label="Articles et stocks" data-testid="themis-items-table">
                <thead><tr><th scope="col">Article</th><th scope="col">Prix</th><th scope="col">Quantité</th><th scope="col">Alerte</th><th scope="col">Actions</th></tr></thead><tbody>
                {items.map((i) => (
                  <tr key={i.id} id={`themis-source-${i.id}`} className={`${i.stock <= i.alert ? "th-low" : ""} ${initialSource?.kind === "stock" && initialSource.id === i.id ? "th-source-focus" : ""}`}>
                    <td data-label="Article"><b className="th-gold">{i.name}</b> <small>{i.ref}</small></td><td data-label="Prix">{EUR(i.price)}</td>
                    <td className="th-stock-cell" data-label="Quantité">
                      <button className="th-icon-btn" aria-label={`Retirer une unité : ${i.name}`} onClick={() => post(`items/${i.id}/stock`, { delta: -1, reason: stockReason }, "PUT")} data-testid={`themis-stock-minus-${i.name}`}><Minus size={11} /></button>
                      <b>{i.stock}</b>
                      <button className="th-icon-btn" aria-label={`Ajouter une unité : ${i.name}`} onClick={() => post(`items/${i.id}/stock`, { delta: 1, reason: stockReason }, "PUT")} data-testid={`themis-stock-plus-${i.name}`}><Plus size={11} /></button>
                    </td>
                    <td data-label="Alerte">{i.stock <= i.alert && <span className="th-badge s-refusé">STOCK BAS</span>}</td>
                    <td className="th-actions" data-label="Actions"><button className="th-icon-btn" onClick={() => showMovements(i)} title="Historique des mouvements"><History size={12} /></button><ConfirmButton className="th-icon-btn" onConfirm={() => post(`items/${i.id}`, null, "DELETE")} testId={`themis-item-del-${i.name}`}><Trash2 size={12} /></ConfirmButton></td>
                  </tr>
                ))}
              </tbody></table>
              {movementItem && <div className="th-movement-panel"><div className="th-section-title">HISTORIQUE · {movementItem.name}<button className="th-icon-btn" onClick={() => setMovementItem(null)}><X size={12} /></button></div>{movements.map((movement) => <div className="th-movement" key={movement.id}><b className={movement.delta < 0 ? "th-red" : "th-green"}>{movement.delta > 0 ? "+" : ""}{movement.delta}</b><span>{movement.reason}</span><small>{movement.before} → {movement.after} · {isoToFr(movement.created_at)}</small></div>)}</div>}
            </div>
          </div>
        )}

        {tab === "templates" && (
          <div className="th-templates" data-testid="themis-templates">
            {templates.map((t) => (
              <div className="th-template" key={t.id} style={{ borderColor: t.accent }}>
                <div className="th-template-preview" style={{ background: `linear-gradient(160deg, ${t.accent}22, transparent 60%)` }}>
                  <div className="th-tp-head" style={{ borderColor: t.accent, color: t.accent }}>ΣIRIUS · {t.name}</div>
                  <div className="th-tp-line" /><div className="th-tp-line short" /><div className="th-tp-line" />
                  <div className="th-tp-total" style={{ color: t.accent }}>TOTAL TTC — 1 234,00 €</div>
                </div>
                <b style={{ color: t.accent }}>{t.name}</b>
                <p>{t.desc}</p>
              </div>
            ))}
          </div>
        )}

        {tab === "byok" && (
          <div className="th-form-card th-byok" data-testid="themis-byok">
            <div className="th-section-title">BYOK — VOS PROPRES CLÉS API</div>
            <p className="th-note">Vos clés restent stockées localement dans ce navigateur. Les identifiants SMTP ne transitent par votre serveur ΣIRIUS qu’au moment d’un envoi, sans jamais y être conservés.</p>
            {[["stripe", "Clé API Paiements (Stripe, PayPal…)"], ["compta", "Clé API Comptabilité (Pennylane, QuickBooks…)"], ["autre", "Autre clé / service personnalisé"]].map(([k, label]) => (
              <div key={k}>
                <label className="th-label">{label}</label>
                <input className="th-input" type="password" placeholder="••••••••" value={byok[k] || ""} onChange={(e) => setByok({ ...byok, [k]: e.target.value })} data-testid={`themis-byok-${k}`} />
              </div>
            ))}
            <div className="th-section-title" style={{ marginTop: 14 }}>ENVOI D’E-MAILS — VOTRE SERVEUR SMTP</div>
            <p className="th-note">Ex. Gmail : smtp.gmail.com, port 587, votre adresse + un mot de passe d’application (compte Google → Sécurité). <a href={EMAIL_HELP_URL} target="_blank" rel="noreferrer" data-testid="themis-email-help">Comment faire ? (Gmail, Orange, Outlook…)</a></p>
            <div className="th-row">
              <input className="th-input" placeholder="Serveur SMTP (smtp.gmail.com)" value={byok.smtp_host || ""} onChange={(e) => setByok({ ...byok, smtp_host: e.target.value })} data-testid="themis-byok-smtp-host" />
              <input className="th-input th-qty" type="number" placeholder="587" title="Port (587 STARTTLS / 465 SSL)" value={byok.smtp_port || ""} onChange={(e) => setByok({ ...byok, smtp_port: e.target.value })} data-testid="themis-byok-smtp-port" />
            </div>
            <input className="th-input" placeholder="Identifiant / adresse e-mail" value={byok.smtp_user || ""} onChange={(e) => setByok({ ...byok, smtp_user: e.target.value })} data-testid="themis-byok-smtp-user" />
            <input className="th-input" type="password" placeholder="Mot de passe (ou mot de passe d’application)" value={byok.smtp_pass || ""} onChange={(e) => setByok({ ...byok, smtp_pass: e.target.value })} data-testid="themis-byok-smtp-pass" />
            <div className="th-row">
              <input className="th-input" placeholder="Adresse expéditeur (vide = identifiant)" value={byok.smtp_from || ""} onChange={(e) => setByok({ ...byok, smtp_from: e.target.value })} data-testid="themis-byok-smtp-from" />
              <input className="th-input" placeholder="Nom d’expéditeur" value={byok.smtp_name || ""} onChange={(e) => setByok({ ...byok, smtp_name: e.target.value })} data-testid="themis-byok-smtp-name" />
            </div>
            <button className="th-btn gold" data-testid="themis-byok-save" onClick={() => { localStorage.setItem("themis_keys", JSON.stringify(byok)); speakAsCharacter("Tes clés sont scellées dans le sanctuaire local.", { pitch: 0.95, rate: 0.88 }); }}>SCELLER LES CLÉS</button>
          </div>
        )}
      </div>

      {emailDoc && createPortal(
        <div className="th-modal-back" data-testid="themis-email-modal">
          <div className="th-modal">
            <div className="th-section-title"><Mail size={12} /> {emailForm.mail_type === "relance" ? "RELANCE — FACTURE" : `ENVOYER ${emailDoc.kind === "facture" ? "LA FACTURE" : "LE DEVIS"}`} {documentLabel(emailDoc)} PAR E-MAIL</div>
            {!smtpConf() && <p className="th-note" data-testid="themis-email-nosmtp">Configurez d’abord votre serveur SMTP dans l’onglet CLÉS API, puis revenez ici.</p>}
            {err && (
              <div className="th-error" style={{ margin: 0 }} data-testid="themis-email-error">
                <AlertTriangle size={14} /> {err}
                <button className="th-error-close" onClick={() => setErr("")} data-testid="themis-email-error-close"><X size={13} /></button>
              </div>
            )}
            <input className="th-input" placeholder="Destinataire (e-mail du client)" value={emailForm.to} onChange={(e) => setEmailForm({ ...emailForm, to: e.target.value })} data-testid="themis-email-to" />
            <input className="th-input" placeholder="Objet" value={emailForm.subject} onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })} data-testid="themis-email-subject" />
            <textarea className="th-input" rows={6} value={emailForm.message} onChange={(e) => setEmailForm({ ...emailForm, message: e.target.value })} data-testid="themis-email-message" />
            <p className="th-note">Le PDF {documentLabel(emailDoc)} sera joint automatiquement.</p>
            <div className="th-row">
              <button className="th-btn gold" disabled={!smtpConf() || sending || !emailForm.to.trim()} onClick={sendEmail} data-testid="themis-email-send">{sending ? "ENVOI EN COURS…" : "ENVOYER"}</button>
              <button className="th-btn" onClick={() => setEmailDoc(null)} data-testid="themis-email-cancel">ANNULER</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
