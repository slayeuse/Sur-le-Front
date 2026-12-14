// Service worker : met en cache tous les fichiers pour jouer hors ligne.
// À CHAQUE DÉPLOIEMENT : changer VERSION pour que les téléphones récupèrent la mise à jour.
const VERSION = 'sur-le-front-v0.2.0-test';

const FICHIERS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/ui.js',
  './js/config.js',
  './js/decks.js',
  './js/stockage.js',
  './js/audio.js',
  './js/capteurs.js',
  './js/eveil.js',
  './js/jeu.js',
  './js/video.js',
  './media/veille.mp4',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.svg',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(VERSION)
      .then(cache => cache.addAll(FICHIERS.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(cles => Promise.all(cles.filter(c => c !== VERSION).map(c => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // iOS : les requêtes de plage (Range) pour la vidéo ne doivent pas passer par le cache
  if (req.headers.has('range')) return;

  // Pages : réseau d'abord (pour les mises à jour), cache si hors ligne
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(rep => {
          const copie = rep.clone();
          caches.open(VERSION).then(c => c.put('./index.html', copie));
          return rep;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // Fichiers : cache d'abord, réseau sinon (et on complète le cache)
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(enCache => {
      if (enCache) return enCache;
      return fetch(req).then(rep => {
        if (rep.ok && rep.type === 'basic') {
          const copie = rep.clone();
          caches.open(VERSION).then(c => c.put(req, copie));
        }
        return rep;
      });
    })
  );
});
