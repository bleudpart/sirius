import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, PackageCheck, Scissors, Printer, RotateCcw, ScanLine, LoaderCircle } from "lucide-react";
import { API_BASE_URL } from "./lib/api";
import { printHaccpDocument } from "./haccpDocuments";
import HaccpPrinter, { haccpPrintRequest, haccpPrintStatus, MobileHaccpLabelPrinter, printHaccpLabel, printKitchenAndroidLabel } from "./HaccpPrinter";
import { hasAndroidHaccpPrinter } from "./nativeHaccpPrinter";
import { checkHaccpResponse, haccpFetch } from "./haccpRequest";
import HaccpReceptionStatus from "./HaccpReceptionStatus";
import "./HaccpWorkspace.css";

const API = `${API_BASE_URL}/haccp`;
const displayTime = (value, withOffset = false) => value ? new Date(value).toLocaleString("fr-FR", {
  timeZone: "Europe/Paris", ...(withOffset ? { timeZoneName: "shortOffset" } : {}),
}) : "Non calculée";
const noop = () => Promise.resolve();

export default function HaccpLabelCapture({
  savedRecord = null,
  kitchenMode = false,
  establishmentName = "Restaurant",
  sessionReady = true,
  onCaptureSaved = noop,
  onDistributionChange,
  onScanAgain,
  originalPhotoUrl = "",
  kitchenToken = "",
  onPrintBusyChange,
  autoPrint = false,
  operations = ["reception", "ouverture"],
}) {
  const [mode, setMode] = useState(operations[0]);
  const [operator, setOperator] = useState("Cuisine");
  const [file, setFile] = useState(null);
  const [hours, setHours] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [hasRule, setHasRule] = useState(false);
  const automaticOpening = mode === "ouverture" && (kitchenMode || !!kitchenToken);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(savedRecord);
  const [error, setError] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [printState, setPrintState] = useState("");
  const [noStation, setNoStation] = useState(false);
  const [printQueued, setPrintQueued] = useState(false);
  const [phonePrintRequested, setPhonePrintRequested] = useState(false);
  const [printSuccess, setPrintSuccess] = useState(false);
  const [preview, setPreview] = useState(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [printerSettingsOpen, setPrinterSettingsOpen] = useState(false);
  const captureId = useRef(null);
  const submitted = useRef(null);
  const previewRef = useRef(null);
  const frame = useRef(null);
  const video = useRef(null);
  const canvas = useRef(null);
  const stream = useRef(null);
  const pending = useRef(false);
  const takingPhoto = useRef(false);
  const mounted = useRef(true);
  const resetTimer = useRef(null);
  const clearPrintFrame = useCallback(() => {
    frame.current?.remove();
    frame.current = null;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false; clearPrintFrame();
      if (resetTimer.current) clearTimeout(resetTimer.current);
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, [clearPrintFrame]);
  useEffect(() => {
    let active = true;
    const activeVideo = video.current;
    if (savedRecord) return undefined;
    const startCamera = async () => {
      setCameraReady(false);
      setCameraError("");
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("La caméra intégrée n’est pas disponible dans ce navigateur. Ouvrez la page en HTTPS ou dans l’application compatible.");
        return;
      }
      let cameraStream;
      try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "environment",
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (!active) {
          cameraStream.getTracks().forEach((track) => track.stop());
          return;
        }
        stream.current = cameraStream;
        if (activeVideo) {
          activeVideo.srcObject = cameraStream;
          await activeVideo.play();
        }
        if (active) {
          setCameraReady(true);
          setCameraError("");
        }
      } catch (failure) {
        cameraStream?.getTracks().forEach((track) => track.stop());
        if (stream.current === cameraStream) stream.current = null;
        if (activeVideo) activeVideo.srcObject = null;
        if (active) {
          setCameraReady(false);
          setCameraError(`Caméra indisponible : ${failure.message || "autorisez l’accès à la caméra puis réessayez."}`);
        }
      }
    };
    void startCamera();
    return () => {
      active = false;
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      if (activeVideo) activeVideo.srcObject = null;
    };
  }, [cameraAttempt, savedRecord]);

  const changeMode = (next) => {
    setMode(next); setConfirmed(false); setResult(null); setError(""); setPrintState(""); setPrintQueued(false); setNoStation(false);
  };
  const save = async (event, selectedFile = file) => {
    event?.preventDefault();
    if (pending.current) return;
    setError(""); setResult(null); setPrintState(""); setPrintQueued(false); setNoStation(false);
    if (!sessionReady) {
      setError("Ouvrez ou reprenez le dossier de l’établissement avant le scan.");
      return;
    }
    if (!establishmentName.trim()) {
      setError("Sélectionnez ou saisissez le restaurant actif avant le scan.");
      return;
    }
    if (!selectedFile || !operator.trim()) {
      setError("Choisissez une photo et indiquez l’opérateur.");
      return;
    }
    if (!automaticOpening && mode === "ouverture" && hasRule && (!confirmed || !reason.trim() || !Number.isSafeInteger(Number(hours)) || Number(hours) <= 0)) {
      setError("Renseignez une durée en heures entières, sa justification et confirmez la règle.");
      return;
    }
    const operation = { type_operation: mode };
    if (mode === "ouverture" && hasRule && !automaticOpening) {
      Object.assign(operation, {
        duree_conservation_heures: Number(hours),
        justification_duree: reason.trim(), regle_confirmee: confirmed,
      });
    }
    const body = new FormData();
    body.append("file", selectedFile);
    body.append("operateur", operator.trim());
    body.append("restaurant_name", establishmentName.trim());
    body.append("operation", JSON.stringify(operation));
    if (automaticOpening) body.append("ouverture_automatique", "true");
    const snapshot = JSON.stringify({
      operation,
      operateur: operator.trim(),
      restaurant_name: establishmentName.trim(),
    });
    if (submitted.current && submitted.current !== snapshot) {
      setError("Une tentative existe pour cette photo. Rétablissez les mêmes paramètres pour vérifier son résultat, ou reprenez une photo pour une nouvelle fiche.");
      return;
    }
    if (!captureId.current) captureId.current = crypto.randomUUID();
    submitted.current = snapshot;
    body.append("capture_id", captureId.current);
    pending.current = true; setBusy(true);
    try {
      const record = await haccpFetch(`${API}/etiquettes/scan`, {
        method: "POST", credentials: "include", body,
        ...(kitchenToken ? { headers: { "X-Sirius-Cuisine": kitchenToken } } : {}),
      }, async (response) => (await checkHaccpResponse(response)).json());
      if (mounted.current) {
        setResult(record); setFile(null); setConfirmed(false);
      }
      try {
        await onCaptureSaved(record);
      } catch (failure) {
        if (mounted.current) setError(`Scan archivé, mais la liste du dossier n’a pas pu être actualisée : ${failure.message}`);
      }
    } catch (failure) {
      if (mounted.current) setError(`${failure.message} Si la connexion a été coupée, vérifiez le registre avant de renvoyer la photo.`);
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const capture = async () => {
    if (pending.current || takingPhoto.current || !cameraReady || result) return;
    takingPhoto.current = true;
    setCapturing(true); setError("");
    try {
      const activeVideo = video.current;
      const activeCanvas = canvas.current;
      if (!activeVideo || !activeCanvas || !activeVideo.videoWidth || !activeVideo.videoHeight) {
        throw new Error("Le flux vidéo n’est pas encore prêt. Réessayez dans un instant.");
      }
      activeCanvas.width = activeVideo.videoWidth;
      activeCanvas.height = activeVideo.videoHeight;
      const context = activeCanvas.getContext("2d");
      if (!context) throw new Error("La capture de l’image vidéo est indisponible.");
      context.drawImage(activeVideo, 0, 0, activeCanvas.width, activeCanvas.height);
      const blob = await new Promise((resolve, reject) => {
        activeCanvas.toBlob((image) => image
          ? resolve(image)
          : reject(new Error("La caméra n’a pas pu créer l’image. Réessayez.")), "image/jpeg", 0.94);
      });
      if (!mounted.current) return;
      if (!blob.size || blob.size > 20 * 1024 * 1024) {
        throw new Error("Capture vide ou supérieure à 20 Mo. Réessayez en cadrant plus près.");
      }
      const selectedFile = new File([blob], "etiquette.jpg", { type: "image/jpeg" });
      setFile(selectedFile); setResult(null); setPrintState(""); setPrintQueued(false); setNoStation(false);
      captureId.current = null; submitted.current = null;
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = URL.createObjectURL(selectedFile);
      setPreview(previewRef.current);
      await save(null, selectedFile);
    } catch (failure) {
      if (mounted.current) setError(failure.message || "Capture impossible. Le flux caméra reste actif ; réessayez.");
    } finally {
      takingPhoto.current = false;
      if (mounted.current) setCapturing(false);
    }
  };
  const print = async () => {
    if (!result || pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try {
      const html = await haccpFetch(`${API}/registre/${result.id}/etiquette`, {},
        async (response) => (await checkHaccpResponse(response)).text());
      if (mounted.current) printHaccpDocument(html, frame, setError);
    } catch (failure) {
      if (mounted.current) setError(failure.message);
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const queuePrint = async (transport = "relay") => {
    if (!result || pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try {
      const job = kitchenToken && transport === "android" ? await printKitchenAndroidLabel(result.id, result.type_operation, kitchenToken)
        : kitchenToken ? await printHaccpLabel(result.id, result.type_operation, kitchenToken)
        : await printHaccpLabel(result.id, result.type_operation);
      setPrintQueued(true);
      setPrintState(`${haccpPrintStatus(job.status, job.transport)}. ${job.detail || ""} Aucun doublon ne sera envoyé automatiquement.`);
      if (kitchenMode && job.status === "accepted") showKitchenPrintSuccess();
    } catch (failure) {
      // Sans poste configuré, le serveur refuse avant de créer la demande : aucun doublon possible.
      if (/^Configurez d.abord un poste d.impression/.test(failure.message)) {
        setNoStation(true);
      } else if ((kitchenToken && failure.status === 409 && failure.message.startsWith("Le relais d'impression est hors ligne."))
          || failure.noPrintStarted) {
        setError(failure.message);
      } else {
        setError(failure.message);
        setPrintState("Demande non confirmée. Consultez l’état et vérifiez le papier avant toute autre impression.");
      }
    }
    finally { pending.current = false; setBusy(false); }
  };
  const checkPrintState = async () => {
    setError("");
    try {
      const state = await haccpPrintRequest("/etat", undefined, kitchenToken);
      const job = state.jobs.find((item) => item.label_id === result.id);
      setPrintState(job ? `${haccpPrintStatus(job.status, job.transport)}. ${job.detail || ""}`
        : "Aucune demande trouvée pour cette étiquette.");
      if (kitchenMode && job?.status === "accepted") showKitchenPrintSuccess();
    } catch (failure) { setError(failure.message); }
  };
  const resetCapture = () => {
    if (onScanAgain) {
      onScanAgain();
      return;
    }
    setResult(null); setError(""); setPrintState(""); setPrintQueued(false); setNoStation(false); setPhonePrintRequested(false); setPrintSuccess(false); setConfirmed(false); setFile(null);
    captureId.current = null; submitted.current = null;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null; setPreview(null);
  };
  const autoPrintStarted = useRef(false);
  useEffect(() => {
    if (!autoPrint || kitchenToken || autoPrintStarted.current || !result?.dlc_secondaire || !result.conforme_reception) return;
    autoPrintStarted.current = true;
    queuePrint();
  });
  const showKitchenPrintSuccess = () => {
    setPrintSuccess(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => {
      if (!mounted.current) return;
      resetCapture();
      resetTimer.current = null;
    }, 1500);
  };

  let captureBlocker = "";
  if (!sessionReady) {
    captureBlocker = "Attendez l’ouverture du dossier de l’établissement ou vérifiez le restaurant actif.";
  } else if (!establishmentName.trim()) {
    captureBlocker = "Indiquez le restaurant actif avant la capture.";
  } else if (!operator.trim()) {
    captureBlocker = "Renseignez l’opérateur avant la capture.";
  } else if (!automaticOpening && mode === "ouverture" && hasRule
    && (!confirmed || !reason.trim() || !Number.isSafeInteger(Number(hours)) || Number(hours) <= 0)) {
    captureBlocker = "Renseignez la durée, sa justification et confirmez la règle avant la capture.";
  }
  const canCapture = cameraReady && !busy && !capturing && !result && !captureBlocker;
  const cameraStatus = cameraError || (result
    ? "Photo traitée : vérifiez le résultat ci-dessous."
    : captureBlocker || (!cameraReady ? "Démarrage de la caméra…" : ""));
  const isPreparation = result?.type_operation === "preparation";
  const nativeKitchenPrinter = !!kitchenToken && hasAndroidHaccpPrinter();
  const relayPrintButton = <button className={`${kitchenToken ? "" : "haccp-primary"}${kitchenMode ? " haccp-kitchen-print" : ""}`} disabled={busy || !!printState} onClick={() => queuePrint()}>
    <Printer size={20} aria-hidden="true" />{kitchenMode
      ? `J’ai vérifié le produit, le lot et la DLC — imprimer${kitchenToken ? " avec le relais" : ""}`
      : kitchenToken ? "J’ai vérifié : imprimer avec le relais" : "J’ai vérifié : valider et imprimer"}
  </button>;

  return (
    <section aria-label={isPreparation ? "Préparation enregistrée" : kitchenMode ? "Cuisine simplifiée — capture HACCP" : "Capture des étiquettes ΣIRIUS"}
      className={`haccp-ui workspace-surface haccp-card haccp-capture${kitchenMode ? " haccp-kitchen" : ""}`}>
      {!kitchenMode && <p className="haccp-kicker">{savedRecord ? "Preuve archivée" : "Capture intelligente"}</p>}
      <h3>{kitchenMode ? (operations.length === 1 && operations[0] === "ouverture" ? "Cuisine · Ouverture d’un produit" : "Cuisine · Scanner une étiquette") : `ΣIRIUS · ${savedRecord ? "Vérifier l’étiquette archivée" : "Scanner une étiquette"}`}</h3>
      {!savedRecord && !kitchenMode && <ol className="haccp-steps" aria-label="Étapes de capture"><li><span>1</span>Choisir l’action</li><li><span>2</span>Photographier</li><li><span>3</span>Vérifier et imprimer</li></ol>}
      {!savedRecord && <form onSubmit={save}>
        <fieldset disabled={busy || capturing || !!result || !sessionReady} className="haccp-capture-fields">
          <legend>Action</legend>
          {operations.length > 1 && <div className="haccp-modes" role="group" aria-label="Type d’opération">
            <button type="button" aria-pressed={mode === "reception"} onClick={() => changeMode("reception")}><PackageCheck size={20} aria-hidden="true" />Réception</button>
            <button type="button" aria-pressed={mode === "ouverture"} onClick={() => changeMode("ouverture")}><Scissors size={20} aria-hidden="true" />Ouverture produit</button>
          </div>}
          {!kitchenToken && <label>Opérateur
            <input value={operator} maxLength={100} required onChange={(e) => setOperator(e.target.value)} />
          </label>}
          {mode === "ouverture" && <>
            <p>L’heure d’ouverture enregistrée sera celle du serveur à l’envoi. Scanner immédiatement après l’ouverture ; aucune durée J+3 n’est présumée.</p>
            {automaticOpening ? <p>Photographiez aussi la consigne après ouverture. ΣIRIUS lit la durée et les conditions du fabricant et calcule la DLC automatiquement, sans dépasser la DLC d’origine. Consigne absente ou illisible : photo archivée, DLC non calculable, sans étiquette d’utilisation.</p> : <>
            <label className="haccp-check"><input type="checkbox" checked={hasRule} onChange={(e) => { setHasRule(e.target.checked); setConfirmed(false); }} /> Appliquer une durée fabricant/PMS validée pour ce produit et ses conditions de stockage</label>
            {hasRule ? <>
              <label>Durée après ouverture (heures entières)
                <input type="number" min="1" step="1" value={hours} required onChange={(e) => { setHours(e.target.value); setConfirmed(false); }} />
              </label>
              <label>Justification : indication fabricant ou référence PMS
                <textarea value={reason} maxLength={500} required onChange={(e) => { setReason(e.target.value); setConfirmed(false); }} />
              </label>
              <label className="haccp-check"><input type="checkbox" checked={confirmed} required onChange={(e) => setConfirmed(e.target.checked)} /> Je confirme cette durée et ses conditions pour le produit photographié.</label>
            </> : <p role="status">Sans règle confirmée : ouverture archivée avec alerte, sans DLC secondaire ni étiquette d’utilisation.</p>}
            </>}
          </>}
          <div className={`haccp-camera-stage${capturing || busy ? " is-capturing" : ""}${canCapture ? " is-ready" : ""}`}>
            <video ref={video} autoPlay playsInline muted aria-label="Aperçu en direct de la caméra arrière" />
            <div className="haccp-viewfinder" aria-hidden="true"><span className="haccp-laser" /></div>
            {!capturing && !busy && cameraStatus && <p className="haccp-camera-state" role="status">{cameraStatus}</p>}
            {(capturing || busy) && <p className="haccp-camera-state haccp-camera-loading" role="status">
              <LoaderCircle className="haccp-loading" size={26} aria-hidden="true" />Analyse de l’étiquette en cours…
            </p>}
            <canvas ref={canvas} className="haccp-capture-canvas" aria-hidden="true" />
            <button type="button" className={`haccp-scan haccp-primary haccp-camera-action${kitchenMode ? " haccp-kitchen-scan" : ""}`}
              aria-busy={capturing || busy}
                disabled={!canCapture}
                onClick={capture}>
              {capturing || busy ? <LoaderCircle className="haccp-loading" size={30} aria-hidden="true" /> : <Camera size={30} aria-hidden="true" />}
              <span>{capturing || busy ? "Analyse de l’étiquette en cours…" : "Capturer l’étiquette"}</span>
              <ScanLine size={22} aria-hidden="true" />
            </button>
          </div>
          <p className="haccp-camera-hint">Le balayage est un repère de cadrage, pas une lecture automatique. Appuyez sur « Capturer l’étiquette » pour prendre la photo et lancer l’analyse.</p>
          {!cameraReady && <button type="button" disabled={busy || capturing} onClick={() => setCameraAttempt((attempt) => attempt + 1)}>
            <RotateCcw size={18} aria-hidden="true" />Réessayer l’accès caméra
          </button>}
          {!cameraReady && automaticOpening && <label>Photographier ou choisir l’étiquette
            <input type="file" accept="image/*" capture="environment" onChange={(event) => {
              const selected = event.target.files?.[0];
              event.target.value = "";
              if (!selected) return;
              captureId.current = null; submitted.current = null;
              void save(null, selected);
            }} />
          </label>}
          {file && error && <button type="submit"><RotateCcw size={18} aria-hidden="true" />Réessayer la même photo sans doublon</button>}
        </fieldset>
      </form>}
      <p className="haccp-notice">{isPreparation
        ? "Préparation déclarée par l’opérateur, sans photo ni analyse IA. Calcul selon la règle PMS confirmée, sans certification sanitaire."
        : kitchenMode
        ? "Après le scan, vérifiez le produit, le lot et la date avant de confirmer l’impression. La température n’est pas mesurée."
        : "Analyse OpenAI, archivage sur le serveur. Aucun contrôle physique ou de température n’est certifié."}</p>
      {!kitchenMode && !savedRecord && !result && <details onToggle={(event) => setPrinterSettingsOpen(event.currentTarget.open)}>
        <summary>Configurer l’imprimante (une seule fois)</summary>
        {printerSettingsOpen && <HaccpPrinter />}
      </details>}
      {(preview || originalPhotoUrl) && <img src={preview || originalPhotoUrl} alt="Photo originale à relire avant validation" style={{ maxWidth: "100%", maxHeight: 500, objectFit: "contain" }} />}
      {cameraError && <p role="alert">{cameraError}</p>}
      {error && <p role="alert">{error}</p>}
      {printSuccess && <p className="haccp-print-success" role="status">
        Demande d’impression envoyée — vérifiez la sortie papier. Préparation du scan suivant…
      </p>}
      {result && <div className={`haccp-result ${result.conforme_reception ? "" : "haccp-result-warning"}`} role="status">
        <h4>{result.conforme_reception
          ? isPreparation ? "Préparation enregistrée — vérifiez l’étiquette" : "Aucune anomalie détectée sur l’étiquette — à vérifier"
          : "Vérification requise — ne pas valider l’utilisation"}</h4>
        <p>{result.nom_produit} · Lot {result.numero_lot}
          {!isPreparation && <> · {result.type_date} : {result.dlc_ou_ddm || "Illisible ou absente"}</>}
        </p>
        <p>Catégorie : {result.categorie || "Non classé"} · Température réelle : non vérifiée{!isPreparation && " par le scan"}.</p>
        {result.restaurant_name && <p>Établissement : {result.restaurant_name}</p>}
        {result.chemin_donnees && <details>
          <summary>{isPreparation ? "Déclaration archivée — voir l’emplacement" : "Photo et métadonnées archivées — voir les emplacements"}</summary>
          <p>Emplacements sur le serveur du registre, pas sur le téléphone :</p>
          {result.chemin_photo && <p style={{ overflowWrap: "anywhere" }}>Photo : <code>{result.chemin_photo}</code></p>}
          <p style={{ overflowWrap: "anywhere" }}>Données SQLite : <code>{result.chemin_donnees}</code></p>
          {result.date_reception && <p>Réception enregistrée : {displayTime(result.date_reception)} (Europe/Paris)</p>}
        </details>}
        {result.commentaire_anomalie && <p>{result.commentaire_anomalie}</p>}
        {result.reception_source_id && <details>
          <summary>Traçabilité fournisseur et lecture des allergènes</summary>
          <p>Fournisseur / marque lu : {result.fournisseur_ou_marque || "Non lu"} · Estampille : {result.agrement_sanitaire || "Non lue"}</p>
          <p>Origines — naissance : {result.origines?.naissance || "Non lue"} ; élevage : {result.origines?.elevage?.join(", ") || "Non lu"} ;
            abattage : {result.origines?.abattage || "Non lu"} ; découpe : {result.origines?.decoupe || "Non lue"}.</p>
          <p>Poids net déclaré : {result.poids_net ? `${result.poids_net.valeur} ${result.poids_net.unite}` : "Non lu"} · Consigne d’origine : {result.temperature_stockage || "Non lue"}.</p>
          <p>Allergènes présents détectés : {result.allergenes?.join(", ") || "Non détectés"} · Traces possibles : {result.traces_allergenes?.join(", ") || "Non détectées"}.</p>
          {result.mentions_traces && <p>Mention de traces : {result.mentions_traces}</p>}
          <p>Lecture allergènes : {result.allergenes_lecture} ; aucune absence d’allergène n’est certifiée.</p>
          {!!result.champs_incertains?.length && <p role="alert">Champs à relire : {result.champs_incertains.join(", ")}</p>}
          {result.chemin_image_brute && <p>Original brut : <code>{result.chemin_image_brute}</code><br />SHA-256 : <code>{result.empreinte_image_brute}</code></p>}
        </details>}
        {result.type_operation === "reception" && Number.isSafeInteger(result.reception_source_id)
          && result.reception_source_id > 0 && result.reception_source_id === result.id
          && <HaccpReceptionStatus key={result.id} record={result} onDistributionChange={onDistributionChange} />}
        {(result.type_operation === "ouverture" || isPreparation) && <>
          {isPreparation ? <>
            {result.quantite && <p>Quantité : {result.quantite}</p>}
            <p>Fabrication : {displayTime(result.date_fabrication, true)}</p>
            <p>DLC interne exacte : {displayTime(result.dlc_secondaire, true)} (Europe/Paris)</p>
            <p>Conditions de conservation : {result.conditions_conservation}</p>
          </> : <p>Ouverture : {displayTime(result.date_ouverture)} · DLC secondaire : {displayTime(result.dlc_secondaire)} (Europe/Paris)</p>}
          <p>{!isPreparation && (kitchenMode || kitchenToken) ? "Consigne fabricant lue" : "Durée déclarée"} : {result.duree_conservation_heures ?? "Non renseignée"} h · Référence : {result.justification_duree || "Aucune"}</p>
          {!isPreparation && (kitchenMode || kitchenToken) && result.temperature_stockage && <p>Après ouverture : {result.temperature_stockage} · Conditions à respecter, température réelle non mesurée.</p>}
          {result.dlc_secondaire && result.conforme_reception && <>
            {noStation && !phonePrintRequested && !nativeKitchenPrinter ? <>
              <p role="status">{kitchenToken
                ? "Aucun relais d’impression n’est associé. L’étiquette est enregistrée : choisissez une imprimante sur ce téléphone."
                : "Aucune imprimante reliée à ΣIRIUS pour l’instant. L’étiquette est enregistrée : imprimez-la avec le navigateur, ou reliez la Brother dans « Configurer l’imprimante »."}</p>
              {!kitchenToken && <button type="button" className="haccp-primary" disabled={busy} onClick={print}>
                <Printer size={20} aria-hidden="true" />Imprimer avec le navigateur
              </button>}
            </> : <p>{autoPrint && !kitchenToken ? "Impression lancée automatiquement."
              : isPreparation ? "Vérifiez le produit, le lot, la fabrication, la DLC et les conditions avant d’imprimer."
              : "Vérifiez la photo, le produit, le lot et les dates avant de valider."}</p>}
            {kitchenToken && phonePrintRequested ? <MobileHaccpLabelPrinter labelId={result.id} kitchenToken={kitchenToken}
              busy={busy} onBusyChange={(value) => { setBusy(value); onPrintBusyChange?.(value); }} autoStart
              className={`haccp-primary${kitchenMode ? " haccp-kitchen-print" : ""}`}
              label="J’ai vérifié : imprimer cette étiquette" /> : <>
              {kitchenToken && <button type="button" className={`haccp-primary${kitchenMode ? " haccp-kitchen-print" : ""}`}
                disabled={busy || !!printState} onClick={() => hasAndroidHaccpPrinter() ? queuePrint("android") : setPhonePrintRequested(true)}>
                <Printer size={20} aria-hidden="true" />{nativeKitchenPrinter ? "Imprimer" : "J’ai vérifié : imprimer cette étiquette"}
              </button>}
              {nativeKitchenPrinter ? <details><summary>Autre mode d’impression</summary>{relayPrintButton}</details> : relayPrintButton}
              {printState && <button disabled={busy} onClick={checkPrintState}>Voir l’état d’impression</button>}
            </>}
            {!kitchenMode && !kitchenToken && <details><summary>Secours manuel (risque de doublon)</summary><p>Uniquement si aucune demande n’a été envoyée au relais. Vérifiez le registre et le papier avant toute impression manuelle.</p><button disabled={busy || (autoPrint ? printQueued : !!printState)} onClick={print}>Imprimer l’étiquette {isPreparation ? "de préparation" : "d’ouverture"} manuellement</button></details>}
          </>}
          {printState && <p role="status">{printState}</p>}
        </>}
      </div>}
      {result && (!savedRecord || onScanAgain) && !printSuccess && <button type="button" disabled={busy} onClick={resetCapture}><Camera size={20} aria-hidden="true" />Scanner une autre étiquette</button>}
    </section>
  );
}
