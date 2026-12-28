/* HW Weather service worker: offline-first for the app shell, network-first for
 * navigation and weather APIs so data stays fresh when online. */
"use strict";

const VERSION = "hw-weather-v2.2-10";
const SHELL_CACHE = "weather-shell-" + VERSION;
const DATA_CACHE = "weather-data-" + VERSION;

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./privacy.html",
  "./manifest.json",
  "./css/style.css",
  "./css/bootstrap.min.css",
  "./css/all.min.css",
  "./js/index.js",
  "./js/bootstrap.bundle.min.js",
  "./imgs/logo.png",
  "./imgs/hw-weather-logo.png",
  "./imgs/weather-mark.svg",
  "./imgs/icons/favicon-64.png",
  "./imgs/icons/icon-128.png",
  "./imgs/icons/icon-160.png",
  "./imgs/icons/splash-logo.png",
  "./imgs/weather-news-fav.png",
  "./imgs/113.png",
  "./imgs/116.png",
  "./imgs/176.png",
  "./imgs/icon-compass.png",
  "./imgs/icon-umberella.png",
  "./imgs/icon-wind.png",
  "./imgs/icons/icon-192.png",
  "./imgs/icons/icon-512.png",
  "./imgs/icons/icon-maskable-192.png",
  "./imgs/icons/icon-maskable-512.png",
  "./imgs/icons/apple-touch-icon.png",
  "./webfonts/fa-solid-900.woff2",
  "./webfonts/fa-regular-400.woff2",
  "./webfonts/fa-brands-400.woff2",
  "./webfonts/fa-solid-900.ttf",
  "./webfonts/fa-regular-400.ttf",
  "./webfonts/fa-brands-400.ttf"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then(function (cache) {
        return cache.addAll(SHELL_ASSETS.map(function (url) { return new Request(url, { cache: "reload" }); }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) { return key !== SHELL_CACHE && key !== DATA_CACHE; })
            .map(function (key) { return caches.delete(key); })
        );
      })
      .then(function () { return self.clients.claim(); })
  );
});

function isApiRequest(url) {
  return (
    url.hostname === "api.open-meteo.com" ||
    url.hostname === "geocoding-api.open-meteo.com" ||
    url.hostname === "air-quality-api.open-meteo.com"
  );
}

function isShellAsset(url) {
  if (url.origin !== self.location.origin) return false;
  var path = url.pathname;
  return (
    path.endsWith(".css") ||
    path.endsWith(".js") ||
    path.endsWith(".png") ||
    path.endsWith(".jpg") ||
    path.endsWith(".jpeg") ||
    path.endsWith(".svg") ||
    path.endsWith(".webp") ||
    path.endsWith(".woff2") ||
    path.endsWith(".woff") ||
    path.endsWith(".ttf") ||
    path.endsWith(".json")
  );
}

function networkFirst(request, cacheName, fallbackUrl) {
  return fetch(request)
    .then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(cacheName).then(function (cache) { cache.put(request, copy); });
      }
      return response;
    })
    .catch(function () {
      return caches.match(request).then(function (cached) {
        if (cached) return cached;
        if (fallbackUrl) return caches.match(fallbackUrl);
        return new Response('{"error":"offline"}', {
          status: 503,
          headers: { "Content-Type": "application/json; charset=utf-8" }
        });
      });
    });
}

function staleWhileRevalidate(request) {
  return caches.match(request).then(function (cached) {
    var network = fetch(request)
      .then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(SHELL_CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      })
      .catch(function () { return cached; });
    return cached || network;
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;

  var url;
  try { url = new URL(request.url); } catch (err) { return; }

  // Page navigations: network-first, fall back to cached app shell.
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SHELL_CACHE, "./index.html"));
    return;
  }

  // Weather/geocoding/air-quality APIs: network-first, cache last good response.
  if (isApiRequest(url)) {
    event.respondWith(networkFirst(request, DATA_CACHE));
    return;
  }

  // Same-origin app assets/fonts/icons: stale-while-revalidate.
  if (isShellAsset(url)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // Cross-origin (e.g. Google Fonts): try network, fall back to cache.
  if (url.origin !== self.location.origin) {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(SHELL_CACHE).then(function (cache) { cache.put(request, copy); });
          }
          return response;
        })
        .catch(function () { return caches.match(request); })
    );
  }
});
