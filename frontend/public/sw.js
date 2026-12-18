// © 2026 Daniel Partel – SIRIUS Assistant. Tous droits réservés. Toute reproduction, modification, distribution ou utilisation non autorisée est strictement interdite. Logiciel protégé par le droit d'auteur (Code de la propriété intellectuelle – France).
// Service worker SIRIUS — installable (PWA) + hors ligne de base
const CACHE = "sirius-v9";
const SHELL = [
  "/",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-180.png",
  "/holo/hand.png",
  "/holo/triangle.png",
  "/holo/antique.jpg",
  "/holo/zeus.jpg",
  "/holo/ring-gold.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method === "POST" && url.origin === self.location.origin && url.pathname === "/cuisine/share-target") {
    event.respondWith(receiveKitchenShare(req));
    return;
  }
  // Jamais de cache pour les appels API ni les requêtes non-GET
  if (req.method !== "GET" || req.url.includes("/api/")) return;
  // Standalone legal pages must never replace the offline application shell.
  if (["/confidentialite.html", "/suppression-compte.html", "/aide-emails.html"].includes(new URL(req.url).pathname)) return;

  // Navigation : réseau d'abord, sinon shell hors ligne. `no-cache` revalide la page auprès du
  // serveur : sans cela le cache HTTP pouvait resservir une ancienne page et ses anciens styles.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("/", copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match("/"))
    );
    return;
  }

  // Ressources : réseau d'abord avec mise en cache, repli sur le cache hors ligne
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});

async function receiveKitchenShare(request) {
  let result = "ok";
  try {
    const form = await request.formData();
    const photos = form.getAll("photos");
    if (!photos.length || photos.length > 20 || photos.some((photo) =>
      !(photo instanceof File) || !["image/jpeg", "image/png", "image/webp"].includes(photo.type)
      || !photo.size || photo.size > 20 * 1024 * 1024)) {
      throw new Error("Photos invalides");
    }
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open("sirius-haccp-share", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("photos", { keyPath: "id" });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
      open.onblocked = () => reject(new Error("Stockage indisponible"));
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction("photos", "readwrite");
        const store = tx.objectStore("photos");
        photos.forEach((file) => store.add({ id: crypto.randomUUID(), file, created: Date.now() }));
        tx.oncomplete = resolve;
        tx.onabort = tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch (error) {
    result = "erreur";
  }
  return Response.redirect(new URL(`/cuisine?partage=${result}`, self.location.origin).href, 303);
}

// Notifications push SIRIUS
self.addEventListener("push", (event) => {
  let data = { title: "ΣIRIUS", body: "", url: "/" };
  try { data = Object.assign(data, event.data.json()); } catch (e) {}
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url },
      vibrate: [80, 40, 80],
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) { c.navigate(url); return c.focus(); }
      }
      return clients.openWindow(url);
    })
  );
});
