// Accès au stockage local, toujours protégé par try/catch :
// sur iOS, localStorage peut lever une exception (navigation privée, quota, mode restreint).
// Attention iOS : l'app ajoutée à l'écran d'accueil a son PROPRE stockage,
// séparé de celui de Safari (les paquets créés dans Safari n'y apparaissent pas).

import { GESTES, MOTS_MIN_PAQUET } from './config.js';

const PREFIXE = 'slf:';
const memoire = new Map(); // repli si le stockage est indisponible

function lire(cle, defaut, zone = 'local') {
  try {
    const s = zone === 'session' ? sessionStorage : localStorage;
    const brut = s.getItem(PREFIXE + cle);
    if (brut === null) return memoire.has(zone + cle) ? memoire.get(zone + cle) : defaut;
    return JSON.parse(brut);
  } catch {
    return memoire.has(zone + cle) ? memoire.get(zone + cle) : defaut;
  }
}

function ecrire(cle, valeur, zone = 'local') {
  memoire.set(zone + cle, valeur);
  try {
    const s = zone === 'session' ? sessionStorage : localStorage;
    s.setItem(PREFIXE + cle, JSON.stringify(valeur));
    return true;
  } catch {
    return false;
  }
}

function supprimer(cle, zone = 'local') {
  memoire.delete(zone + cle);
  try {
    const s = zone === 'session' ? sessionStorage : localStorage;
    s.removeItem(PREFIXE + cle);
  } catch { /* rien */ }
}

// ---------- Réglages ----------
export const REGLAGES_DEFAUT = {
  duree: 60,
  inverser: false,
  seuil: GESTES.seuilParDefaut,
  tactile: true,
  son: true,
  video: false,
  musique: true,          // musique de tension pendant la manche
  variante: 'classique',  // classique | survie | sprint | mime
  memoriserVus: true,     // ne pas revoir les mêmes mots d'une soirée à l'autre
};

export function lireReglages() {
  return { ...REGLAGES_DEFAUT, ...(lire('reglages', {}) || {}) };
}

export function ecrireReglages(r) {
  ecrire('reglages', r);
}

// Sens de l'axe z de l'accéléromètre propre à l'appareil (+1 ou -1), détecté automatiquement.
export function lireConvention() { return lire('convention', null); }
export function ecrireConvention(c) { ecrire('convention', c); }

export function lireCapteursAutorises() { return lire('capteursOK', false); }
export function ecrireCapteursAutorises(v) { ecrire('capteursOK', v); }

// ---------- Paquets perso ----------
export function lirePaquetsPerso() {
  const liste = lire('paquets', []);
  return Array.isArray(liste) ? liste.filter(p => validerPaquet(p).ok) : [];
}

export function ecrirePaquetsPerso(liste) {
  return ecrire('paquets', liste);
}

export function nouvelId() {
  return 'perso-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Nettoie et valide un paquet (création, import fichier ou lien).
export function validerPaquet(brut) {
  if (!brut || typeof brut !== 'object') return { ok: false, erreur: 'Paquet illisible.' };
  const nom = String(brut.nom ?? brut.name ?? '').trim().slice(0, 40);
  if (!nom) return { ok: false, erreur: 'Le paquet doit avoir un nom.' };
  const motsBruts = Array.isArray(brut.mots) ? brut.mots : (Array.isArray(brut.words) ? brut.words : []);
  const vus = new Set();
  const mots = [];
  for (const m of motsBruts) {
    const t = String(m ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const cle = t.toLowerCase();
    if (t && !vus.has(cle)) { vus.add(cle); mots.push(t); }
    if (mots.length >= 1000) break;
  }
  if (mots.length < MOTS_MIN_PAQUET) {
    return { ok: false, erreur: `Il faut au moins ${MOTS_MIN_PAQUET} mots différents (actuellement ${mots.length}).` };
  }
  const couleur = /^#[0-9a-f]{6}$/i.test(brut.couleur || '') ? brut.couleur.toLowerCase() : '#9ecbf3';
  const emoji = String(brut.emoji || '🃏').trim().slice(0, 8) || '🃏';
  const description = String(brut.description || '').trim().slice(0, 200);
  return {
    ok: true,
    paquet: { id: brut.id || nouvelId(), nom, emoji, couleur, description, mots, perso: true },
  };
}

// ---------- Historique ----------
export function lireHistorique() {
  const h = lire('historique', []);
  return Array.isArray(h) ? h : [];
}

export function ajouterHistorique(entree) {
  const h = lireHistorique();
  h.unshift(entree);
  ecrire('historique', h.slice(0, 50));
}

export function majHistorique(id, champs) {
  const h = lireHistorique();
  const e = h.find(x => x.id === id);
  if (e) { Object.assign(e, champs); ecrire('historique', h); }
}

// ---------- Partie en équipes (survit à un rechargement) ----------
export function lirePartieEquipes() { return lire('equipes', null); }
export function ecrirePartieEquipes(p) { p ? ecrire('equipes', p) : supprimer('equipes'); }

// ---------- Mots déjà vus ----------
// Mémorisés dans localStorage (d'une soirée à l'autre) ou seulement pour la session.
let zoneVus = 'local';
export function setMemoireVus(persistant) { zoneVus = persistant ? 'local' : 'session'; }
export function lireVus(idPaquet) {
  const v = lire('vus:' + idPaquet, [], zoneVus);
  return Array.isArray(v) ? v : [];
}
export function ecrireVus(idPaquet, liste) { ecrire('vus:' + idPaquet, liste, zoneVus); }
export function effacerVus() {
  for (const k of [...memoire.keys()]) if (k.includes('vus:')) memoire.delete(k);
  for (const st of [safe(() => localStorage), safe(() => sessionStorage)]) {
    if (!st) continue;
    try { Object.keys(st).filter(k => k.startsWith(PREFIXE + 'vus:')).forEach(k => st.removeItem(k)); } catch { /* rien */ }
  }
}

// ---------- Mots masqués (« ne plus me montrer ce mot ») ----------
export function lireMasques() { const m = lire('masques', []); return Array.isArray(m) ? m : []; }
export function ecrireMasques(liste) { ecrire('masques', liste); }

// ---------- Records par paquet : { idPaquet: { score, date } } ----------
export function lireRecords() { const r = lire('records', {}); return r && typeof r === 'object' ? r : {}; }
export function ecrireRecords(r) { ecrire('records', r); }

// ---------- Statistiques par mot : { mot: [fois joué, fois trouvé] } ----------
export function lireStatsMots() { const r = lire('statsMots', {}); return r && typeof r === 'object' ? r : {}; }
export function ajouterStatsMots(resultats) {
  const st = lireStatsMots();
  for (const r of resultats) {
    const e = st[r.mot] || [0, 0];
    e[0]++; if (r.statut === 'trouve') e[1]++;
    st[r.mot] = e;
  }
  // On garde les 1500 mots les plus joués pour ne pas remplir le stockage
  const cles = Object.keys(st);
  if (cles.length > 1500) cles.sort((a, b) => st[a][0] - st[b][0]).slice(0, cles.length - 1500).forEach(k => delete st[k]);
  ecrire('statsMots', st);
}

// ---------- Victoires en mode équipes ----------
export function lireVictoires() { const v = lire('victoires', []); return Array.isArray(v) ? v : []; }
export function ajouterVictoire(noms) {
  const v = lireVictoires();
  v.unshift({ noms, date: new Date().toISOString() });
  ecrire('victoires', v.slice(0, 200));
}

// ---------- Mots mis de côté pour un futur paquet ----------
export function lireAttente() { const a = lire('attente', []); return Array.isArray(a) ? a : []; }
export function ecrireAttente(liste) { ecrire('attente', liste.slice(0, 500)); }

// ---------- Tuto vu ----------
export function lireTutoVu() { return lire('tutoVu', false); }
export function ecrireTutoVu(v) { ecrire('tutoVu', v); }

// ---------- Tout effacer ----------
export function effacerTout() {
  memoire.clear();
  for (const s of [safe(() => localStorage), safe(() => sessionStorage)]) {
    if (!s) continue;
    try {
      Object.keys(s).filter(k => k.startsWith(PREFIXE)).forEach(k => s.removeItem(k));
    } catch { /* rien */ }
  }
}

function safe(f) { try { return f(); } catch { return null; } }
