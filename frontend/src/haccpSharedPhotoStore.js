import { Capacitor, registerPlugin } from "@capacitor/core";

const nativeShare = registerPlugin("SiriusHaccpShare");
const DB_NAME = "sirius-haccp-share";

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error("Stockage des photos indisponible sur cet appareil.")); return; }
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("photos", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Stockage des photos bloqué."));
  });
}

async function transaction(mode, action) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("photos", mode);
      const request = action(tx.objectStore("photos"));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("Stockage des photos impossible."));
    });
  } finally { db.close(); }
}

export const listSharedPhotos = () => transaction("readonly", (store) => store.getAll());
export const putSharedPhoto = (photo) => transaction("readwrite", (store) => store.put(photo));
export const deleteSharedPhoto = (id) => transaction("readwrite", (store) => store.delete(id));

export async function setSharedPhotoType(id, type) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("photos", "readwrite");
      const store = tx.objectStore("photos");
      const request = store.get(id);
      let problem;
      request.onsuccess = () => {
        if (!request.result || request.result.binding || request.result.result) {
          problem = new Error("Cette photo est déjà en cours de traitement. Rechargez la liste.");
          tx.abort();
          return;
        }
        store.put({ ...request.result, type });
      };
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(problem || tx.error || new Error("Choix impossible."));
    });
  } finally { db.close(); }
}

export async function bindSharedPhoto(id, type, restaurant, owner) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("photos", "readwrite");
      const store = tx.objectStore("photos");
      const request = store.get(id);
      let bound;
      let problem;
      request.onsuccess = () => {
        const photo = request.result;
        if (!photo || !photo.file || photo.result || photo.type !== type) {
          problem = new Error("Cette photo ou son type a changé. Rechargez la liste.");
          tx.abort();
          return;
        }
        if (photo.binding && (photo.binding.restaurant !== restaurant || photo.binding.owner !== owner || photo.binding.type !== type)) {
          problem = new Error(`Cette photo a déjà été envoyée depuis un autre compte ou établissement (${photo.binding.restaurant}). Revenez à ce contexte pour réessayer.`);
          tx.abort();
          return;
        }
        bound = { ...photo, binding: { restaurant, owner, type } };
        store.put(bound);
      };
      tx.oncomplete = () => resolve(bound);
      tx.onerror = tx.onabort = () => reject(problem || tx.error || new Error("Impossible de réserver la photo."));
    });
  } finally { db.close(); }
}

export async function importNativePhotos() {
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("SiriusHaccpShare")) return;
  const { photos } = await nativeShare.list();
  for (const photo of photos) {
    const existing = (await listSharedPhotos()).some((entry) => entry.id === photo.id);
    if (!existing) {
      if (!Number.isInteger(photo.size) || photo.size <= 0 || photo.size > 20 * 1024 * 1024) {
        throw new Error("Taille de photo partagée invalide.");
      }
      const bytes = new Uint8Array(photo.size);
      for (let offset = 0; offset < photo.size; offset += 512 * 1024) {
        const length = Math.min(512 * 1024, photo.size - offset);
        const { data } = await nativeShare.read({ id: photo.id, offset, length });
        const binary = atob(data);
        if (binary.length !== length) throw new Error("Lecture incomplète d'une photo partagée.");
        for (let i = 0; i < binary.length; i += 1) bytes[offset + i] = binary.charCodeAt(i);
      }
      const file = new File([bytes], `photo.${photo.extension}`, { type: photo.type });
      await putSharedPhoto({ id: photo.id, file, created: photo.created });
    }
    await nativeShare.remove({ id: photo.id });
  }
}
