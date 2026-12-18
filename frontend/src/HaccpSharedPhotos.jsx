import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "./lib/api";
import { checkHaccpResponse, haccpFetch } from "./haccpRequest";
import { validDocument } from "./haccpDocumentValidation";
import { bindSharedPhoto, deleteSharedPhoto, importNativePhotos, listSharedPhotos, putSharedPhoto, setSharedPhotoType } from "./haccpSharedPhotoStore";

async function identity(kitchenToken) {
  let value;
  if (kitchenToken) value = `cuisine:${kitchenToken}`;
  else {
    const user = await haccpFetch(`${API_BASE_URL}/auth/me`, {}, async (response) => (await checkHaccpResponse(response)).json());
    if (!user?.user_id) throw new Error("Compte impossible à identifier. Reconnectez-vous.");
    value = `compte:${user.user_id}`;
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function HaccpSharedPhotos({ establishmentName, kitchenToken, onCaptureSaved }) {
  const [photos, setPhotos] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const busyRef = useRef(false);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    const entries = await listSharedPhotos();
    if (mounted.current) setPhotos(entries.sort((a, b) => a.created - b.created));
  }, []);
  const load = useCallback(async () => {
    setError("");
    try { await importNativePhotos(); }
    catch (failure) { if (mounted.current) setError(`Photos partagées : ${failure.message}`); }
    try { await refresh(); }
    catch (failure) { if (mounted.current) setError(`Liste des photos indisponible : ${failure.message}`); }
  }, [refresh]);
  useEffect(() => {
    mounted.current = true;
    if (!window.indexedDB && !new URLSearchParams(window.location.search).has("partage")
      && !window.Capacitor?.isNativePlatform?.()) return undefined;
    void load();
    return () => { mounted.current = false; };
  }, [load]);

  const changeType = async (photo, type) => {
    try { await setSharedPhotoType(photo.id, type); await refresh(); }
    catch (failure) { setError(`Choix non enregistré : ${failure.message}`); }
  };
  const remove = async (photo) => {
    if (!photo.result && !window.confirm(photo.binding
      ? "L’envoi a commencé : vérifiez d’abord le registre. Retirer puis repartager cette photo peut créer un doublon. La photo d’origine reste sur le téléphone. Retirer ?"
      : "Retirer cette photo de la liste ? La photo d’origine reste dans votre téléphone.")) return;
    try { await deleteSharedPhoto(photo.id); await refresh(); }
    catch (failure) { setError(`Suppression impossible : ${failure.message}`); }
  };
  const send = async (photo) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(photo.id); setError("");
    try {
      if (!photo.type || !["etiquette", "document"].includes(photo.type)) throw new Error("Choisissez le type de cette photo.");
      const restaurant = establishmentName.trim();
      if (!restaurant) throw new Error("Choisissez d’abord un établissement.");
      const owner = await identity(kitchenToken);
      const bound = await bindSharedPhoto(photo.id, photo.type, restaurant, owner);
      await refresh();
      const body = new FormData();
      body.append("file", bound.file);
      body.append("operateur", "Cuisine");
      body.append("restaurant_name", restaurant);
      body.append("operation", JSON.stringify({ type_operation: "reception" }));
      if (!kitchenToken && photo.type === "etiquette") body.append("operateur_compte", "true");
      body.append("capture_id", photo.id);
      const record = await haccpFetch(`${API_BASE_URL}/haccp/${photo.type === "document" ? "receptions/documents" : "etiquettes/scan"}`, {
        method: "POST", body, ...(kitchenToken ? { headers: { "X-Sirius-Cuisine": kitchenToken } } : {}),
      }, async (response) => (await checkHaccpResponse(response)).json());
      if (!record || (photo.type === "document"
        ? !validDocument(record)
        : !Number.isInteger(record.id) || record.id < 1 || typeof record.nom_produit !== "string"
          || typeof record.conforme_reception !== "boolean")) {
        throw new Error("Réponse invalide. Vérifiez le registre avant de réessayer.");
      }
      const result = photo.type === "document"
        ? `Document enregistré : ${record.reference || "sans référence"}. Vérifiez les informations dans Documents reçus.`
        : `${record.conforme_reception ? "Enregistré" : "Enregistré — à vérifier"} : ${record.nom_produit}.`;
      await putSharedPhoto({ ...bound, file: null, result });
      await refresh();
      if (photo.type === "etiquette" && onCaptureSaved) {
        try { await onCaptureSaved(record); }
        catch (failure) { setError(`Photo enregistrée, mais actualisation du dossier impossible : ${failure.message}`); }
      }
    } catch (failure) {
      if (mounted.current) setError(`Photo non confirmée : ${failure.message} Réessayez depuis le même établissement.`);
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy("");
    }
  };

  if (!photos.length && !error) return null;
  return <section className="haccp-card haccp-shared-photos" aria-label="Photos partagées">
    <h2>Photos partagées</h2>
    <p>Établissement : <strong>{establishmentName || "à choisir"}</strong>. Choisissez le type de chaque photo avant son analyse.</p>
    {error && <div role="alert"><p>{error}</p><button type="button" disabled={!!busy} onClick={() => void load()}>Actualiser la liste</button></div>}
    <ul>{photos.map((photo, index) => <li key={photo.id}>
      <strong>Photo {index + 1}</strong>
      {photo.file && <SharedPreview file={photo.file} index={index} />}
      {photo.result ? <p role="status">{photo.result}</p> : <>
        <label> Type de la photo {index + 1}
          <select value={photo.type || ""} disabled={!!busy || !!photo.binding}
            onChange={(event) => void changeType(photo, event.target.value)}>
            <option value="">Choisir</option>
            <option value="etiquette">Étiquette de réception</option>
            <option value="document">Document de réception</option>
          </select>
        </label>
        {photo.binding && <p>Envoi commencé pour {photo.binding.restaurant} ; la reprise utilise le même compte et le même type.</p>}
        <button type="button" disabled={!!busy || !photo.type || !establishmentName.trim()}
          onClick={() => void send(photo)}>{busy === photo.id ? "Analyse…" : "Analyser cette photo"}</button>
      </>}
      <button type="button" disabled={!!busy} onClick={() => void remove(photo)}>Retirer de la liste</button>
    </li>)}</ul>
  </section>;
}

function SharedPreview({ file, index }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const value = URL.createObjectURL(file);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [file]);
  return url ? <img src={url} alt={`Photo partagée ${index + 1}`} /> : null;
}
