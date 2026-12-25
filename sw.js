// Hors ligne. La page vient toujours du réseau quand il répond : la copie ne sert qu'en secours.
// Les fichiers de Python ne changent jamais pour une version donnée : la copie passe d'abord.
const BASE = "https://cdn.jsdelivr.net/pyodide/v0.29.4/full/", PAGE = "pyterrain-page", PYTHON = "pyterrain-python " + BASE;
const ACCUEIL = new URL("./", self.registration.scope).href;
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(PAGE).then(c => c.add(new Request(ACCUEIL, {cache: "reload"})))); });
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("pyterrain-") && k !== PAGE && k !== PYTHON) await caches.delete(k);
  await self.clients.claim();
})()));
async function page(e) {
  const cache = await caches.open(PAGE), secours = await cache.match(ACCUEIL);
  const reseau = fetch(e.request).then(async r => { if (r.ok) await cache.put(ACCUEIL, r.clone()); return r; });
  if (!secours) return reseau;
  e.waitUntil(reseau.catch(() => {}));
  return Promise.race([reseau.then(r => r.ok ? r : secours.clone(), () => secours.clone()), new Promise(ok => setTimeout(() => ok(secours.clone()), 4000))]);
}
async function python(url) {
  const cache = await caches.open(PYTHON), deja = await cache.match(url);
  if (deja) return deja;
  const r = await fetch(url, {mode: "cors", credentials: "omit"});
  if (r.ok) await cache.put(url, r.clone()).catch(() => {}); // plus de place : on continue sans copie
  return r;
}
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.href.startsWith(BASE)) e.respondWith(python(u.href));
  else if ([ACCUEIL, ACCUEIL + "index.html"].includes(u.origin + u.pathname)) e.respondWith(page(e));
});
