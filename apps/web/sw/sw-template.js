/* LayoutHero app-shell service worker. Generated at build time from apps/web/sw/sw-template.js. */
const VERSION = "__LH_VERSION__";
const PRECACHE = __LH_PRECACHE__;
const CACHE_PREFIX = "layouthero-shell-";
const CACHE_NAME = CACHE_PREFIX + VERSION;
const META_URL = "/__lh_offline_meta__";
const clientVersions = new Map();

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        for (const entry of PRECACHE) {
          const response = await fetch(entry.url, { cache: "reload" });
          if (!response || !response.ok) {
            throw new Error(`precache failed: ${entry.url} status=${response ? response.status : "none"}`);
          }
          await cache.put(entry.url, response.clone());
        }
        await cache.put(
          META_URL,
          new Response(JSON.stringify({ version: VERSION, entries: PRECACHE }), {
            headers: { "Content-Type": "application/json" },
          }),
        );
      } catch (error) {
        // An incomplete set never becomes the active version.
        await caches.delete(CACHE_NAME);
        throw error;
      }
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function cacheFor(version) {
  return CACHE_PREFIX + version;
}

async function matchInCache(cacheName, pathname) {
  if (!(await caches.has(cacheName))) return null;
  const cache = await caches.open(cacheName);
  return cache.match(pathname);
}

async function handleNavigation(request, clientId) {
  const clientVersion = clientVersions.get(clientId) || VERSION;
  const order = [cacheFor(clientVersion), CACHE_NAME];
  for (const name of order) {
    const hit = await matchInCache(name, "/index.html");
    if (hit) return hit;
  }
  try {
    return await fetch(request);
  } catch {
    return new Response(
      '<!doctype html><html lang="pl"><meta charset="utf-8"><title>LayoutHero offline</title>' +
        '<p role="status">LayoutHero nie ma jeszcze zapisanej powłoki offline. Połącz się z siecią i uruchom aplikację online, ' +
        "aby zapisać powłokę, WASM, fonty systemowe i pliki lokalne.</p></html>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

async function handleFixedAsset(url, request, clientId) {
  const requestedVersion = url.searchParams.get("v");
  const clientVersion = clientVersions.get(clientId);
  const order = [];
  if (requestedVersion) order.push(cacheFor(requestedVersion));
  if (clientVersion) order.push(cacheFor(clientVersion));
  order.push(CACHE_NAME);
  for (const name of order) {
    const hit = await matchInCache(name, url.pathname);
    if (hit) return hit;
  }
  return fetch(request);
}

async function handleHashedAsset(url, request, clientId) {
  const clientVersion = clientVersions.get(clientId) || VERSION;
  const allNames = await caches.keys();
  const order = [
    cacheFor(clientVersion),
    CACHE_NAME,
    ...allNames.filter((name) => name.startsWith(CACHE_PREFIX)),
  ];
  const seen = new Set();
  for (const name of order) {
    if (seen.has(name)) continue;
    seen.add(name);
    const hit = await matchInCache(name, url.pathname);
    if (hit) return hit;
  }
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      if (request.mode === "navigate") {
        return handleNavigation(request, event.clientId);
      }
      if (url.pathname === "/lh_adapter.wasm" || url.pathname === "/favicon.svg") {
        return handleFixedAsset(url, request, event.clientId);
      }
      if (url.pathname.startsWith("/assets/")) {
        return handleHashedAsset(url, request, event.clientId);
      }
      return fetch(request);
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (data.type === "GET_VERSION") {
    const port = event.ports && event.ports[0];
    if (port) port.postMessage({ type: "VERSION", version: VERSION });
    return;
  }
  if (data.type === "CLIENT_VERSION") {
    const sourceId = event.source && event.source.id;
    if (sourceId && typeof data.version === "string") {
      clientVersions.set(sourceId, data.version);
    }
    return;
  }
  if (data.type === "RELEASE_VERSION") {
    const sourceId = event.source && event.source.id;
    if (sourceId) clientVersions.delete(sourceId);
    const version = typeof data.version === "string" ? data.version : null;
    if (version && version !== VERSION) {
      const stillUsed = Array.from(clientVersions.values()).includes(version);
      if (!stillUsed) {
        event.waitUntil(caches.delete(cacheFor(version)));
      }
    }
  }
});
