import { validReceivedQuantity } from "./HaccpEntries";
import { HACCP_CATEGORIES } from "./haccpCategories";

export const validDocument = (record) => record && ["facture", "bon_livraison", "inconnu"].includes(record.type_document)
  && typeof record.id === "string" && /^[0-9a-f-]{36}$/i.test(record.id)
  && typeof record.restaurant_name === "string" && Array.isArray(record.lignes)
  && record.lignes.every((line) => line && (line.produit === null || typeof line.produit === "string")
    && (line.lot === null || typeof line.lot === "string")
    && (line.categorie === undefined || HACCP_CATEGORIES.includes(line.categorie))
    && (line.quantite === undefined || validReceivedQuantity(line.quantite))
    && (line.unite == null || typeof line.unite === "string"))
  && Array.isArray(record.incertitudes) && record.incertitudes.every((value) => typeof value === "string");
