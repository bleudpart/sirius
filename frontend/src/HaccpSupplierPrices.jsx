import { useCallback, useEffect, useMemo, useState } from "react";
import { API_BASE_URL } from "./lib/api";
import { checkHaccpResponse, haccpFetch } from "./haccpRequest";

const ROOT = `${API_BASE_URL}/haccp/receptions/documents`;
const amountPattern = /^\d{1,9}(?:[.,]\d{1,4})?$/;
const emptyDraft = (line, index, supplier) => ({
  source_line_index: index,
  selected: line.prix_unitaire != null,
  supplier_name: supplier || "",
  product_name: line.produit || "",
  product_reference: line.reference_fournisseur || "",
  quantity: line.quantite || "",
  quantity_unit: line.unite || "",
  unit_price: line.prix_unitaire == null ? "" : String(line.prix_unitaire),
  price_unit: line.unite_prix || "",
  line_amount: line.montant_ligne == null ? "" : String(line.montant_ligne),
  price_basis: ["HT", "TTC", "inconnue"].includes(line.base_prix) ? line.base_prix : "inconnue",
});

async function request(path, options = {}) {
  return haccpFetch(`${ROOT}${path}`, {
    credentials: "include",
    ...options,
  }, async (response) => (await checkHaccpResponse(response)).json());
}

function validDocument(document) {
  return document && ["facture", "bon_livraison", "inconnu"].includes(document.type_document)
    && typeof document.id === "string" && Array.isArray(document.lignes)
    && typeof document.restaurant_name === "string"
    && document.lignes.every((line) => line && (line.produit == null || typeof line.produit === "string")
      && (line.prix_unitaire == null || amountPattern.test(String(line.prix_unitaire)))
      && (line.unite_prix == null || typeof line.unite_prix === "string")
      && (line.base_prix === undefined || ["HT", "TTC", "inconnue"].includes(line.base_prix))
      && (line.reference_fournisseur == null || typeof line.reference_fournisseur === "string"));
}

function validHistoryEntry(entry) {
  return entry && typeof entry.id === "string" && typeof entry.source_document_id === "string"
    && Number.isSafeInteger(entry.source_line_index) && typeof entry.restaurant_name === "string"
    && typeof entry.supplier_name === "string"
    && typeof entry.product_name === "string" && typeof entry.unit_price === "string"
    && amountPattern.test(entry.unit_price)
    && typeof entry.price_unit === "string" && ["HT", "TTC", "inconnue"].includes(entry.price_basis)
    && (entry.previous_unit_price == null || typeof entry.previous_unit_price === "string")
    && (entry.change_percent == null || typeof entry.change_percent === "string");
}

function formatPrice(value) {
  return `${String(value).replace(".", ",")} €`;
}

export default function HaccpSupplierPrices({ establishmentName, onBack, onPhoto }) {
  const [documents, setDocuments] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [supplier, setSupplier] = useState("");
  const [drafts, setDrafts] = useState([]);
  const [sourcePhoto, setSourcePhoto] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selectedDocument = useMemo(
    () => documents.find((document) => document.id === selectedId) || null,
    [documents, selectedId],
  );
  const alreadyConfirmed = useMemo(() => new Set(history
    .filter((entry) => entry.source_document_id === selectedId)
    .map((entry) => entry.source_line_index)), [history, selectedId]);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ restaurant_name: establishmentName });
      const [documentRows, priceRows] = await Promise.all([
        request(`?${params}`),
        request(`/prices?${params}`),
      ]);
      if (!Array.isArray(documentRows) || !documentRows.every(validDocument)
          || !Array.isArray(priceRows) || !priceRows.every(validHistoryEntry)) {
        throw new Error("Les documents ou l’historique des prix sont invalides.");
      }
      setDocuments(documentRows.filter((document) => ["facture", "bon_livraison"].includes(document.type_document)));
      setHistory(priceRows);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }, [establishmentName]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!selectedDocument) {
      setDrafts([]);
      setSupplier("");
      setConfirmed(false);
      return;
    }
    setSupplier(selectedDocument.fournisseur || "");
    setDrafts(selectedDocument.lignes.map((line, index) => emptyDraft(
      line, index, selectedDocument.fournisseur || "",
    )));
    setConfirmed(false);
    setNotice("");
  }, [selectedDocument]);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setSourcePhoto("");
    setPhotoError("");
    if (!selectedDocument) return undefined;
    haccpFetch(`${ROOT}/${selectedDocument.id}/photo`, { credentials: "include" }, async (response) => {
      await checkHaccpResponse(response);
      if (!response.headers.get("content-type")?.startsWith("image/")) {
        throw new Error("Photo originale indisponible.");
      }
      return response.blob();
    }).then((blob) => {
      objectUrl = URL.createObjectURL(blob);
      if (active) setSourcePhoto(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    }).catch((failure) => {
      if (active) setPhotoError(failure.message);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedDocument]);

  const updateLine = (index, key, value) => {
    setDrafts((rows) => rows.map((row, at) => at === index ? { ...row, [key]: value } : row));
    setConfirmed(false);
  };

  const save = async (event) => {
    event.preventDefault();
    const lines = drafts.filter((line) => line.selected && !alreadyConfirmed.has(line.source_line_index));
    if (!confirmed) {
      setError("Compare chaque ligne avec la facture, puis coche la confirmation.");
      return;
    }
    if (!lines.length) {
      setError("Sélectionne au moins une ligne de prix à enregistrer.");
      return;
    }
    if (lines.some((line) => !line.supplier_name.trim() || !line.product_name.trim()
        || !line.price_unit.trim() || !amountPattern.test(line.unit_price.trim()))) {
      setError("Pour chaque ligne choisie, vérifie le fournisseur, le produit, le prix et son unité.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await request("/prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: selectedId,
          restaurant_name: establishmentName,
          lines: lines.map((line) => ({
            source_line_index: line.source_line_index,
            supplier_name: supplier.trim(),
            product_name: line.product_name.trim(),
            product_reference: line.product_reference.trim() || null,
            quantity: line.quantity.trim() || null,
            quantity_unit: line.quantity_unit.trim() || null,
            unit_price: line.unit_price.trim().replace(",", "."),
            price_unit: line.price_unit.trim(),
            price_basis: line.price_basis,
          })),
        }),
      });
      if (!Array.isArray(saved) || !saved.every(validHistoryEntry)) {
        throw new Error("Réponse de confirmation des prix invalide.");
      }
      setHistory(saved);
      setConfirmed(false);
      setNotice("Prix confirmés et ajoutés à l’historique. Aucune commande n’a été envoyée.");
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  };

  return <section className="haccp-supplier-prices" aria-label="Mercuriale fournisseurs">
    <button type="button" className="haccp-simple-back" onClick={onBack}>← Retour</button>
    <h2>Prix fournisseurs</h2>
    <p>Photographie une facture ou un bon, vérifie les valeurs, puis confirme. Les prix restent privés à cet établissement et ne sont pas transmis au commercial. Aucune commande n’est envoyée.</p>
    <button type="button" onClick={onPhoto}>Photographier une facture ou un bon</button>
    {busy && <p role="status">Chargement des documents et des prix…</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!busy && !documents.length && <p>Aucune facture ni aucun bon archivé. Photographiez d’abord le document.</p>}
    {!busy && <label>Document à vérifier
      <select value={selectedId} onChange={(event) => { setSelectedId(event.target.value); setError(""); }}>
        <option value="">Choisir une facture ou un bon de livraison</option>
        {documents.map((document) => <option key={document.id} value={document.id}>
          {document.fournisseur || "Fournisseur non lu"} · {document.reference || "Sans référence"}
        </option>)}
      </select>
    </label>}
    {selectedDocument && <form onSubmit={save}>
      <p>Compare chaque valeur avec la photo avant de confirmer. Une ligne sans prix lisible peut être complétée ici.</p>
      {sourcePhoto && <img className="haccp-supplier-price-photo" src={sourcePhoto}
        alt={`Photo originale — ${selectedDocument.fournisseur || "facture ou bon"}`} />}
      {photoError && <p role="alert">Photo non affichée : {photoError}</p>}
      <label>Fournisseur
        <input required maxLength={255} value={supplier} onChange={(event) => {
          setSupplier(event.target.value);
          setDrafts((rows) => rows.map((row) => ({ ...row, supplier_name: event.target.value })));
          setConfirmed(false);
        }} />
      </label>
      {drafts.map((line, index) => <fieldset key={line.source_line_index} className="haccp-supplier-price-line">
        <legend>Ligne {index + 1}{alreadyConfirmed.has(line.source_line_index) ? " · déjà confirmée" : ""}</legend>
        <label><input type="checkbox" checked={line.selected} disabled={alreadyConfirmed.has(line.source_line_index)}
          onChange={(event) => updateLine(index, "selected", event.target.checked)} />
          Ajouter cette ligne à l’historique</label>
        <label>Produit<input required={line.selected && !alreadyConfirmed.has(line.source_line_index)}
          maxLength={255} value={line.product_name}
          onChange={(event) => updateLine(index, "product_name", event.target.value)} /></label>
        <label>Référence produit<input maxLength={255} value={line.product_reference}
          onChange={(event) => updateLine(index, "product_reference", event.target.value)} /></label>
        <p>Quantité lue : {line.quantity || "non lue"} {line.quantity_unit}</p>
        <label>Prix unitaire
          <input required={line.selected && !alreadyConfirmed.has(line.source_line_index)}
            inputMode="decimal" value={line.unit_price}
            onChange={(event) => updateLine(index, "unit_price", event.target.value)} />
        </label>
        <label>Prix pour<input required={line.selected && !alreadyConfirmed.has(line.source_line_index)}
          maxLength={30} value={line.price_unit}
          onChange={(event) => updateLine(index, "price_unit", event.target.value)} /></label>
        <p>Montant de ligne lu : {line.line_amount ? formatPrice(line.line_amount) : "non lu"}</p>
        <label>Prix indiqué
          <select value={line.price_basis} onChange={(event) => updateLine(index, "price_basis", event.target.value)}>
            <option value="inconnue">Base non précisée</option><option value="HT">HT</option><option value="TTC">TTC</option>
          </select>
        </label>
      </fieldset>)}
      <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        J’ai vérifié les prix sélectionnés sur le document original.
      </label>
      <button type="submit" disabled={saving || !drafts.some((line) => line.selected && !alreadyConfirmed.has(line.source_line_index))}>
        {saving ? "Enregistrement…" : "Confirmer les prix sélectionnés"}
      </button>
    </form>}
    <section aria-label="Comparaison des prix">
      <h3>Historique et variations confirmés</h3>
      {!history.length && !busy && <p>Aucun prix confirmé pour cet établissement.</p>}
      <ul>{history.map((entry) => <li key={entry.id}>
        <strong>{entry.product_name}</strong> · {entry.supplier_name} · {formatPrice(entry.unit_price)} / {entry.price_unit} ({entry.price_basis})
        {entry.previous_unit_price != null
          ? <p>Avant : {formatPrice(entry.previous_unit_price)} · {entry.change_percent != null
            ? `Variation : ${Number(entry.change_percent) > 0 ? "+" : ""}${entry.change_percent.replace(".", ",")} %`
            : "Pourcentage non calculé car le prix précédent était nul."}</p>
          : <p>Pas encore de comparaison équivalente confirmée.</p>}
      </li>)}</ul>
    </section>
  </section>;
}
