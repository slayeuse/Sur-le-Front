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

// ---------- Mots déjà vus (durée de la session uniquement) ----------
export function lireVus(idPaquet) {
  const v = lire('vus:' + idPaquet, [], 'session');
  return Array.isArray(v) ? v : [];
}
export function ecrireVus(idPaquet, liste) { ecrire('vus:' + idPaquet, liste, 'session'); }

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
