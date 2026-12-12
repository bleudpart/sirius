// © 2026 Daniel Partel – ΣIRIUS Assistant. Tous droits réservés.
// Porte d'authentification : connexion email/mot de passe + Microsoft, profil et déconnexion.
import { useCallback, useEffect, useState, createContext, useContext, lazy, Suspense } from "react";
import { Download, LogIn, LogOut, Trash2, User, Save } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { BACKEND_BASE_URL, resolveBackendUrl } from "@/lib/api";
import { CoreRings, ReactorCore } from "@/components/ReactorVisuals";
import { hasSavedPersonalKeys, loadApiKeys, lockApiKeys, personalVisionHeaders, setKeyAccount, KEY_STORAGE_EVENT } from "@/apiKeyStorage";
import { demoSession, DEMO_START_EVENT, exitDemo, restoreDemoSession, startDemo } from "@/demoMode";
import { isNativeSession, nativeSessionHeaders, setNativeRefreshToken, setSessionToken } from "@/lib/sessionToken";
import AccessLock, { accessLabel, fetchAccessStatus } from "@/AccessLock";

const API = BACKEND_BASE_URL;
const BACKEND_URL_PREFIX = `${BACKEND_BASE_URL.replace(/\/$/, "")}/`;
const LOCAL_BACKEND = /^(https?:\/\/)?(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(BACKEND_BASE_URL);
const GuidedDemo = lazy(() => import("./GuidedDemo"));
export const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

// Les requêtes backend authentifiées portent la session, sauf demande explicitement anonyme.
const SIRIUS_FETCH_PATCH_FLAG = "__siriusApiFetchPatched";
export const ACCESS_BLOCKED_EVENT = "sirius:access-blocked";
let localSessionBootstrap = null;
// Fallback Bearer : le cookie SameSite=Strict n'est pas rejoué quand la page
// (localhost:3000) et l'API (127.0.0.1:8001) sont des sites différents.
let siriusAccessToken = null;

function rememberAccessToken(payload) {
  if (payload && typeof payload.access_token === "string" && payload.access_token) {
    siriusAccessToken = payload.access_token;
    setSessionToken(payload.access_token);
  }
  if (payload && typeof payload.refresh_token === "string" && payload.refresh_token) {
    setNativeRefreshToken(payload.refresh_token);
  }
}

function requestLocalSession() {
  if (!localSessionBootstrap) {
    const sessionPath = isNativeSession() ? "api/auth/refresh" : "api/auth/local-session";
    localSessionBootstrap = window.fetch(`${BACKEND_URL_PREFIX}${sessionPath}`, {
      method: "POST",
      credentials: "include",
    }).then(async (response) => {
      const user = response.ok ? await response.json() : null;
      rememberAccessToken(user);
      return { response, user };
    }).finally(() => {
      localSessionBootstrap = null;
    });
  }
  return localSessionBootstrap;
}

if (!window[SIRIUS_FETCH_PATCH_FLAG]) {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, options = {}) => {
    const url = typeof input === "string" ? input : input.url || "";
    const resolvedUrl = resolveBackendUrl(url);
    const isBackendRequest = resolvedUrl.startsWith(BACKEND_URL_PREFIX);
    const isDemoRequest = resolvedUrl.startsWith(`${BACKEND_URL_PREFIX}api/demo/`);
    const isAuthRequest = resolvedUrl.startsWith(`${BACKEND_URL_PREFIX}api/auth/`);
    const resolvedInput = typeof input === "string"
      ? resolvedUrl
      : resolvedUrl === url
        ? input
        : new Request(resolvedUrl, input);
    const anonymous = options.credentials === "omit"
      || (options.credentials === undefined && resolvedInput instanceof Request && resolvedInput.credentials === "omit");
    const requestOptions = isBackendRequest && !anonymous
      ? { ...options, credentials: isDemoRequest ? "omit" : "include" }
      : options;
    const applyNativeSession = () => {
      const nativeHeaders = isAuthRequest ? nativeSessionHeaders() : {};
      if (!Object.keys(nativeHeaders).length) return;
      const headers = new Headers(
        requestOptions.headers || (resolvedInput instanceof Request ? resolvedInput.headers : undefined)
      );
      Object.entries(nativeHeaders).forEach(([name, value]) => {
        if (!headers.has(name)) headers.set(name, value);
      });
      requestOptions.headers = headers;
    };
    // Repart des en-têtes d'origine : un nouvel essai prend le jeton fraîchement renouvelé.
    const applyHeaders = () => {
      if (isBackendRequest) requestOptions.headers = options.headers;
      applyAccessToken();
      applyNativeSession();
      applyVisionKey();
    };
    const applyVisionKey = () => {
      const demo = demoSession();
      if (isDemoRequest && demo) {
        const headers = new Headers(requestOptions.headers || (resolvedInput instanceof Request ? resolvedInput.headers : undefined));
        headers.delete("Authorization");
        for (const name of Array.from(headers.keys())) {
          if (/^x-sirius-.*key$/i.test(name)) headers.delete(name);
        }
        headers.set("X-Sirius-Demo-Session", demo.token);
        requestOptions.headers = headers;
        return;
      }
      const visionHeaders = isBackendRequest ? personalVisionHeaders(resolvedUrl.slice(BACKEND_URL_PREFIX.length)) : {};
      if (!Object.keys(visionHeaders).length) return;
      const headers = new Headers(
        requestOptions.headers || (resolvedInput instanceof Request ? resolvedInput.headers : undefined)
      );
      Object.entries(visionHeaders).forEach(([name, value]) => {
        if (!headers.has(name)) headers.set(name, value);
      });
      requestOptions.headers = headers;
    };
    const applyAccessToken = () => {
      if (!isBackendRequest || isDemoRequest || !siriusAccessToken) return;
      const headers = new Headers(
        options.headers || (resolvedInput instanceof Request ? resolvedInput.headers : undefined)
      );
      if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${siriusAccessToken}`);
      requestOptions.headers = headers;
    };
    if (!anonymous || isDemoRequest) applyHeaders();
    const retryInput = resolvedInput instanceof Request ? resolvedInput.clone() : resolvedInput;
    const response = await nativeFetch(resolvedInput, requestOptions);

    if (anonymous) return response;
    if (isBackendRequest && response.status === 402) {
      window.dispatchEvent(new CustomEvent(ACCESS_BLOCKED_EVENT));
    }
    if (!isBackendRequest || isAuthRequest || isDemoRequest || demoSession() || response.status !== 401) return response;

    const bootstrap = await requestLocalSession();
    if (!bootstrap.response.ok) return response;
    applyHeaders();
    return nativeFetch(retryInput, requestOptions);
  };
  window[SIRIUS_FETCH_PATCH_FLAG] = true;
}

const fmtErr = (d) => {
  if (d == null) return "Une erreur est survenue. Réessaie.";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((e) => (e && typeof e.msg === "string" ? e.msg : "")).filter(Boolean).join(" ") || "Requête invalide.";
  return String(d.msg || d);
};

async function readResponseData(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { detail: text };
  }
}

function syncLocalProfile(user) {
  try {
    const p = JSON.parse(localStorage.getItem("sirius_profile")) || {};
    p.name = user.name || p.name;
    localStorage.setItem("sirius_profile", JSON.stringify(p));
  } catch (e) { localStorage.setItem("sirius_profile", JSON.stringify({ name: user.name })); }
}

export function AuthScreen({ onAuth, accountOnly = false, onDemo, demoBusy = false, demoError = "" }) {
  const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [mfaCode, setMfaCode] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetCodeSent, setResetCodeSent] = useState(false);
  const [registerMode, setRegisterMode] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      if (registerMode && form.password !== form.confirmPassword) {
        throw new Error("Les deux mots de passe ne correspondent pas.");
      }
      if (registerMode && !termsAccepted) {
        throw new Error("Vous devez accepter les conditions générales et la politique de confidentialité.");
      }
      const localLogin = LOCAL_BACKEND && !accountOnly && !registerMode && !form.email.trim();
      const path = registerMode ? "/api/auth/register" : localLogin ? "/api/auth/local-login" : "/api/auth/login";
      const payload = registerMode
        ? { name: form.name, email: form.email, password: form.password }
        : localLogin ? { password: form.password, code: mfaCode } : { email: form.email, password: form.password, code: mfaCode };
      const r = await fetch(`${API}${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await readResponseData(r);
      if (!r.ok) throw new Error(fmtErr(data.detail));
      rememberAccessToken(data);
      if (!accountOnly) syncLocalProfile(data);
      onAuth(data);
    } catch (e2) { setErr(e2.message); setBusy(false); }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const path = resetCodeSent ? "/api/auth/password-reset/confirm" : "/api/auth/password-reset/request";
      const payload = resetCodeSent
        ? { email: form.email, code: resetCode, password: form.password }
        : { email: form.email };
      const r = await fetch(`${API}${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await readResponseData(r);
      if (!r.ok) throw new Error(fmtErr(data.detail));
      if (!resetCodeSent) {
        setResetCodeSent(true);
        setErr(data.message || "Un code vient d'être envoyé par email.");
      } else {
        setResetMode(false);
        setResetCodeSent(false);
        setResetCode("");
        setErr("Mot de passe modifié. Tu peux maintenant te connecter.");
      }
    } catch (e2) { setErr(e2.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="auth-screen" data-testid="auth-screen">
      <div className="auth-card">
        <header className="auth-brand">
          <div className="auth-brand-main">
            <span className="auth-core-logo" aria-hidden="true">
              <CoreRings />
              <ReactorCore status="thinking" volume={0.35} color="#91e6f2" eco={false} />
            </span>
            <h1 className="auth-title">ΣIRIUS</h1>
          </div>
          <p className="auth-tagline">Parlez-lui, il vous répond.</p>
        </header>
        <p className="auth-sub">{registerMode ? "Créez votre compte pour accéder à ΣIRIUS" : "Identifiez-vous pour accéder à ΣIRIUS"}</p>
        <form onSubmit={resetMode ? resetPassword : submit} className="auth-form" data-testid="auth-form">
          {registerMode && (
            <input type="text" placeholder="Prénom et nom" value={form.name} required autoComplete="name"
              onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="auth-name-input" />
          )}
          <input type="email" placeholder={LOCAL_BACKEND && !accountOnly ? "Email (facultatif en local)" : "Email"} value={form.email}
            required={accountOnly || !LOCAL_BACKEND || registerMode} autoComplete="email"
            onChange={(e) => setForm({ ...form, email: e.target.value })} data-testid="auth-email-input" />
          {resetMode && resetCodeSent && (
            <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              placeholder="Code à 6 chiffres" value={resetCode} required
              onChange={(e) => setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              data-testid="auth-reset-code-input" />
          )}
          <input type="password" placeholder={registerMode ? "Mot de passe (8 caractères minimum)" : "Mot de passe"} value={form.password} required
            minLength={registerMode ? 8 : undefined} autoComplete={registerMode ? "new-password" : "current-password"}
            style={resetMode && !resetCodeSent ? { display: "none" } : undefined}
            disabled={resetMode && !resetCodeSent}
            onChange={(e) => setForm({ ...form, password: e.target.value })} data-testid="auth-password-input" />
          {!registerMode && !resetMode && <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Code MFA (si activé)" value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))} data-testid="auth-mfa-code-input" />}
          {registerMode && (
            <input type="password" placeholder="Confirmez le mot de passe" value={form.confirmPassword} required
              minLength={8} autoComplete="new-password"
              onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
              data-testid="auth-confirm-password-input" />
          )}
          {registerMode && (
            <label className="auth-terms">
              <input type="checkbox" checked={termsAccepted} required
                onChange={(e) => setTermsAccepted(e.target.checked)} data-testid="auth-terms-checkbox" />
              <span>J’accepte les <a href="https://sirius-assistant.fr/conditions-generales" target="_blank" rel="noreferrer">conditions générales</a> et la <a href="https://sirius-assistant.fr/confidentialite.html" target="_blank" rel="noreferrer">politique de confidentialité</a>.</span>
            </label>
          )}
          {err && <div className="auth-error" data-testid="auth-error">{err}</div>}
          <button type="submit" className="auth-submit" disabled={busy} data-testid="auth-submit-btn">
            <LogIn size={15} /> {resetMode ? (resetCodeSent ? "VALIDER LE NOUVEAU MOT DE PASSE" : "RECEVOIR UN CODE") : (registerMode ? "CRÉER MON COMPTE" : (LOCAL_BACKEND && !accountOnly && !form.email.trim() ? "SE CONNECTER AU PC" : "SE CONNECTER"))}
          </button>
        </form>
        {onDemo && <button type="button" className="auth-link" disabled={demoBusy} onClick={onDemo}
          data-testid="auth-demo-start">{demoBusy ? "Préparation de la démo…" : "Tester avec des données d’exemple"}</button>}
        {demoError && <p role="alert">{demoError}</p>}
        {!registerMode && (
          <button className="auth-link" onClick={() => { setResetMode(!resetMode); setResetCodeSent(false); setResetCode(""); setErr(""); }}>
            {resetMode ? "Retour à la connexion" : "Mot de passe oublié ?"}
          </button>
        )}
        {!resetMode && (
          <button className="auth-switch" data-testid="auth-register-toggle"
            onClick={() => { setRegisterMode(!registerMode); setTermsAccepted(false); setErr(""); }}>
            {registerMode ? "J’ai déjà un compte — Se connecter" : "Première connexion — Créer mon compte"}
          </button>
        )}
        <p className="auth-powered auth-copyright">Application propulsée par <strong>Daniel Partel</strong> © 2026 — Tous droits réservés.</p>
      </div>
    </div>
  );
}

export function ProfilePanel({ user, access = null, onClose, onUpdate, onLogout }) {
  const [name, setName] = useState(user.name || "");
  const [notes, setNotes] = useState((user.preferences || {}).notes || "");
  const [signatureName, setSignatureName] = useState((user.preferences || {}).signature_name || (user.name === "Daniel Partel" ? "M. Daniel Partel" : user.name) || "");
  const defaultSignatureEmail = user.email && !user.email.toLowerCase().endsWith("@sirius.local")
    ? user.email
    : "";
  const [signatureEmail, setSignatureEmail] = useState((user.preferences || {}).signature_email || defaultSignatureEmail);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [mfaSetup, setMfaSetup] = useState(null);
  const [mfaCode, setMfaCode] = useState("");
  const save = async () => {
    const normalizedName = signatureName.trim();
    const normalizedEmail = signatureEmail.trim();
    if (!normalizedName) { setSaveError("Indiquez le nom à afficher dans vos signatures."); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizedEmail)) { setSaveError("Indiquez une adresse e-mail valide pour vos signatures."); return; }
    setSaving(true);
    setSaveError("");
    try {
      const r = await fetch(`${API}/api/auth/profile`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          preferences: {
            ...(user.preferences || {}),
            notes,
            signature_name: normalizedName,
            signature_email: normalizedEmail,
          },
        }),
      });
      const updated = await readResponseData(r);
      if (!r.ok) throw new Error(fmtErr(updated.detail) || "Enregistrement du profil impossible.");
      syncLocalProfile(updated);
      onUpdate(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (error) {
      setSaveError(error.message || "Enregistrement du profil impossible.");
    } finally {
      setSaving(false);
    }
  };
  const exportData = async () => {
    setSaveError("");
    try {
      const response = await fetch(`${API}/api/auth/privacy/export`);
      if (!response.ok) throw new Error(`Export indisponible (HTTP ${response.status}).`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a"); link.href = url; link.download = "sirius-personal-data.zip"; link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Export des données du compte :", error);
      setSaveError("L'export n'a pas abouti : aucun fichier complet n'est confirmé. Vérifiez votre connexion et votre session, puis réessayez. " + error.message);
    }
  };
  const deleteAccount = async () => {
    if (user.role === "admin" || !window.confirm("Demander la suppression de votre compte et de vos données personnelles ? Un examen manuel est nécessaire avant leur effacement.")) return;
    setSaveError("");
    try {
      const response = await fetch(`${API}/api/auth/privacy/account`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Demande de suppression impossible.");
      if (result.account_deleted === true) onLogout();
      else window.alert(result.message || "La suppression n’est pas confirmée. Contactez danielsirius.pro2026@gmail.com.");
    } catch (error) {
      setSaveError(error.message || "Demande de suppression impossible.");
    }
  };
  const setupMfa = async () => {
    const response = await fetch(`${API}/api/auth/mfa/setup`, { method: "POST" });
    if (response.ok) setMfaSetup(await response.json());
  };
  const enableMfa = async () => {
    const response = await fetch(`${API}/api/auth/mfa/enable`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: mfaCode }) });
    if (response.ok) { setMfaSetup(null); setMfaCode(""); onUpdate({ ...user, mfa_enabled: true }); }
  };
  const disableMfa = async () => {
    const response = await fetch(`${API}/api/auth/mfa/disable`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: mfaCode }) });
    if (response.ok) { setMfaCode(""); onUpdate({ ...user, mfa_enabled: false }); }
  };
  return (
    <div className="prime-screen" data-testid="profile-panel">
      <header className="zeus-head">
        <div className="zeus-title font-divine"><User size={20} /> MON PROFIL</div>
        <button className="setup-close zeus-close" onClick={onClose} data-testid="profile-close-btn">✕</button>
      </header>
      <div className="gcal-body">
        <div className="profile-row"><span>EMAIL</span><b data-testid="profile-email">{user.email}</b></div>
        <div className="profile-row"><span>CONNEXION</span><b>{user.provider === "google" ? "Google" : user.provider === "microsoft" ? "Microsoft" : "Email + mot de passe"}</b></div>
        {access?.state && access.state !== "unknown" && <div className="profile-row"><span>ACCÈS</span><b data-testid="profile-access">{accessLabel(access)}</b></div>}
        <div className="profile-row"><span>AUTHENTIFICATION RENFORCÉE</span><b>{user.mfa_enabled ? "MFA ACTIVÉ" : "MFA NON ACTIVÉ"}</b></div>
        {!user.mfa_enabled && !mfaSetup && <button className="file-btn" onClick={setupMfa}><User size={13} /> ACTIVER LE MFA</button>}
        {mfaSetup && <div className="mfa-setup"><QRCodeSVG value={mfaSetup.otpauth_url} size={150} /><small>Scannez ce QR avec votre application d'authentification, puis saisissez le code.</small><input className="profile-input" inputMode="numeric" maxLength={6} placeholder="Code à 6 chiffres" value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))} /><button className="auth-submit" onClick={enableMfa}>VALIDER LE MFA</button></div>}
        {user.mfa_enabled && <div className="mfa-setup"><input className="profile-input" inputMode="numeric" maxLength={6} placeholder="Code MFA pour désactiver" value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))} /><button className="file-btn danger" onClick={disableMfa}>DÉSACTIVER LE MFA</button></div>}
        <label className="profile-label">PRÉNOM / NOM AFFICHÉ</label>
        <input className="profile-input" value={name} onChange={(e) => setName(e.target.value)} data-testid="profile-name-input" />
        <section className="profile-signature-settings" aria-labelledby="profile-signature-title">
          <h3 id="profile-signature-title">SIGNATURES DES MESSAGES ET DOCUMENTS</h3>
          <p>Ces coordonnées apparaissent sur vos e-mails et documents. Elles ne changent ni votre compte ni votre adresse de connexion Gmail ou Outlook.</p>
          <label className="profile-label" htmlFor="profile-signature-name">NOM AFFICHÉ</label>
          <input id="profile-signature-name" className="profile-input" value={signatureName} maxLength={120}
            onChange={(e) => setSignatureName(e.target.value)} autoComplete="name" data-testid="profile-signature-name" />
          <label className="profile-label" htmlFor="profile-signature-email">ADRESSE DE CONTACT</label>
          <input id="profile-signature-email" className="profile-input" type="email" value={signatureEmail} maxLength={254}
            onChange={(e) => setSignatureEmail(e.target.value)} autoComplete="email" data-testid="profile-signature-email" />
          {saveError && <div className="profile-save-error" role="alert">{saveError}</div>}
        </section>
        <label className="profile-label">PRÉFÉRENCES PERSONNELLES (ΣIRIUS en tiendra compte)</label>
        <textarea className="profile-input" rows={4} value={notes} placeholder="Ex. : je préfère des réponses courtes, je travaille dans la restauration…"
          onChange={(e) => setNotes(e.target.value)} data-testid="profile-notes-input" />
        <div className="gcal-toolbar">
          <button className="auth-submit" style={{ width: "auto", padding: "10px 18px" }} onClick={save} disabled={saving} data-testid="profile-save-btn"><Save size={14} /> {saving ? "ENREGISTREMENT…" : saved ? "ENREGISTRÉ ✓" : "ENREGISTRER"}</button>
          <button className="file-btn" onClick={exportData} title="Exporter mes données" data-testid="profile-export-btn"><Download size={13} /> EXPORTER MES DONNÉES</button>
          <a className="file-btn" href="https://sirius-assistant.fr/confidentialite.html" target="_blank" rel="noreferrer">CONFIDENTIALITÉ</a>
          <a className="file-btn" href="https://sirius-assistant.fr/suppression-compte.html" target="_blank" rel="noreferrer">AIDE À LA SUPPRESSION DU COMPTE</a>
          <button className="file-btn danger" onClick={onLogout} data-testid="profile-logout-btn"><LogOut size={13} /> DÉCONNEXION</button>
          {user.role !== "admin" && <button className="file-btn danger" onClick={deleteAccount} title="Demander la suppression après examen manuel" data-testid="profile-delete-btn"><Trash2 size={13} /> DEMANDER LA SUPPRESSION</button>}
        </div>
      </div>
    </div>
  );
}

export default function AuthGate({ children, allowDemo = true }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [showProfile, setShowProfile] = useState(false);
  const [access, setAccess] = useState(null);
  const [demo, setDemo] = useState(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState("");
  const [hasKeys, setHasKeys] = useState(() => Object.values(loadApiKeys()).some(Boolean) || hasSavedPersonalKeys());
  useEffect(() => {
    const update = () => setHasKeys(Object.values(loadApiKeys()).some(Boolean) || hasSavedPersonalKeys());
    window.addEventListener(KEY_STORAGE_EVENT, update);
    return () => window.removeEventListener(KEY_STORAGE_EVENT, update);
  }, []);
  const beginDemo = useCallback(async () => {
    if (demoBusy) return;
    setDemoError("");
    if (Object.values(loadApiKeys()).some(Boolean) || hasSavedPersonalKeys()) {
      setDemoError("La démo de premier démarrage est proposée avant la configuration des clés.");
      return;
    }
    setDemoBusy(true);
    try { setDemo(await startDemo()); }
    catch (failure) { setDemoError(failure.message); if (demoSession()) setDemo(demoSession()); }
    finally { setDemoBusy(false); }
  }, [demoBusy]);
  useEffect(() => {
    if (!allowDemo) return undefined;
    window.addEventListener(DEMO_START_EVENT, beginDemo);
    return () => window.removeEventListener(DEMO_START_EVENT, beginDemo);
  }, [allowDemo, beginDemo]);

  const userKey = user ? user.user_id || user.email : "";
  const refreshAccess = useCallback(async (refresh = false) => {
    const next = await fetchAccessStatus(refresh);
    setAccess(next);
    return next;
  }, []);

  useEffect(() => {
    if (!userKey || demo) {
      setAccess(null);
      return undefined;
    }
    void refreshAccess();
    const onBlocked = () => { void refreshAccess(true); };
    window.addEventListener(ACCESS_BLOCKED_EVENT, onBlocked);
    const timer = window.setInterval(() => { void refreshAccess(); }, 30 * 60 * 1000);
    return () => {
      window.removeEventListener(ACCESS_BLOCKED_EVENT, onBlocked);
      window.clearInterval(timer);
    };
  }, [userKey, refreshAccess, demo]);

  useEffect(() => {
    let cancelled = false;
    const authenticate = async () => {
      try {
        const savedDemo = allowDemo && restoreDemoSession();
        if (savedDemo) {
          if (!cancelled) { setDemo(savedDemo); setChecking(false); }
          return;
        }
      } catch (failure) {
        if (!cancelled) setDemoError(failure.message);
      }
      try {
        const bootstrap = await requestLocalSession();
        let authenticatedUser = bootstrap.user;
        if (!bootstrap.response.ok) {
          let response = await fetch(`${API}/api/auth/me`);
          if (!response.ok) {
            response = await fetch(`${API}/api/auth/refresh`, { method: "POST" });
          }
          if (!response.ok) throw new Error("Session ΣIRIUS indisponible.");
          authenticatedUser = await response.json();
          rememberAccessToken(authenticatedUser);
        }
        if (!cancelled) {
          setKeyAccount(authenticatedUser.user_id || authenticatedUser.email);
          syncLocalProfile(authenticatedUser);
          setUser(authenticatedUser);
        }
      } catch (error) {
        console.warn("Authentification ΣIRIUS interrompue.", error);
        if (!cancelled) {
          setKeyAccount("");
          setUser(null);
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    };
    void authenticate();
    return () => { cancelled = true; };
  }, [allowDemo]);

  const logout = async () => {
    lockApiKeys();
    let response;
    try {
      response = await fetch(`${API}/api/auth/logout`, { method: "POST" });
    } catch {
      window.alert("Serveur injoignable : déconnexion non confirmée. Les clés personnelles ont été verrouillées ; réessayez.");
      return;
    }
    if (!response.ok) {
      window.alert("Déconnexion non confirmée par le serveur. Les clés personnelles ont été verrouillées ; réessayez.");
      return;
    }
    siriusAccessToken = null;
    setSessionToken(null);
    setNativeRefreshToken(null);
    setKeyAccount("");
    setShowProfile(false);
    setUser(null);
  };

  if (checking) {
    return <div className="auth-screen"><div className="auth-checking" data-testid="auth-checking">Vérification de la session…</div></div>;
  }
  if (demo) return <AuthContext.Provider value={{ user: { user_id: demo.id, role: "demo", name: "Visiteur" } }}>
    <Suspense fallback={<p role="status">Ouverture de la démonstration…</p>}>
      <GuidedDemo initialError={demoError} onExit={async () => {
        await exitDemo();
        window.location.reload();
      }} />
    </Suspense>
  </AuthContext.Provider>;
  if (!user) return <AuthScreen onAuth={(next) => {
    setKeyAccount(next.user_id || next.email);
    setUser(next);
  }} onDemo={allowDemo && !hasKeys ? beginDemo : undefined} demoBusy={demoBusy} demoError={demoError} />;
  const chipName = user.role === "admin" && user.name?.trim().toLowerCase() === "daniel"
    ? "Daniel Partel"
    : user.name || user.email;

  if (access && access.allowed === false) {
    return (
      <>
        <AccessLock status={access} accountEmail={user.email} onRefresh={() => refreshAccess(true)}
          onLogout={LOCAL_BACKEND ? null : logout} onProfile={() => setShowProfile(true)}
          onDemo={allowDemo && !hasKeys ? beginDemo : undefined} demoBusy={demoBusy} demoError={demoError} />
        {showProfile && <ProfilePanel user={user} access={access} onClose={() => setShowProfile(false)} onUpdate={setUser} onLogout={logout} />}
      </>
    );
  }

  return (
    <AuthContext.Provider value={{ user, setUser, logout, openProfile: () => setShowProfile(true) }}>
      {children}
      {demoBusy && <p role="status">Préparation de la démonstration…</p>}
      {demoError && <p role="alert">{demoError}</p>}
      <button className="auth-chip" onClick={() => setShowProfile(true)} title="Mon profil" data-testid="auth-user-chip">
        {user.picture ? <img src={user.picture} alt="" /> : <User size={13} />}
        <span>{chipName}</span>
        {user.role === "admin" && <span className="auth-admin-badge" data-testid="auth-admin-badge">ADMIN</span>}
      </button>
      {showProfile && <ProfilePanel user={user} access={access} onClose={() => setShowProfile(false)} onUpdate={setUser} onLogout={logout} />}
    </AuthContext.Provider>
  );
}