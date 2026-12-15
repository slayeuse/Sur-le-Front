// Sons générés avec la Web Audio API (aucun fichier audio).
// iOS : l'AudioContext démarre « suspendu » et ne peut être débloqué que pendant
// un geste de l'utilisateur (touchend/click). On le débloque au premier toucher.
// iOS : le bouton silencieux (sonnerie coupée) rend la Web Audio muette dans Safari.
// navigator.vibrate n'existe pas sur iPhone : on ne s'en sert pas.

let ctx = null;
let actif = true;
let maitre = null;

function contexte() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    maitre = ctx.createGain();
    maitre.gain.value = 0.9;
    maitre.connect(ctx.destination);
  }
  return ctx;
}

// À appeler dans un gestionnaire de clic/toucher.
export function debloquer() {
  const c = contexte();
  if (!c) return;
  if (c.state === 'suspended' || c.state === 'interrupted') c.resume().catch(() => {});
  // iOS : jouer un buffer silencieux pendant le geste finalise le déblocage
  try {
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(0);
  } catch { /* rien */ }
}

export function installerDeblocageAuto() {
  const h = () => debloquer();
  ['touchend', 'click', 'keydown'].forEach(ev => document.addEventListener(ev, h, { passive: true }));
  // iOS met le contexte en pause quand l'app passe en arrière-plan
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  });
}

export function setSon(v) { actif = !!v; }
export function sonActif() { return actif; }

// Joue une note avec enveloppe
function note({ freq = 440, type = 'sine', debut = 0, duree = 0.2, volume = 0.5, glisse = null, filtre = null }) {
  const c = contexte();
  if (!c || !actif) return;
  if (c.state !== 'running') c.resume().catch(() => {});
  const t0 = c.currentTime + debut;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (glisse) osc.frequency.exponentialRampToValueAtTime(glisse, t0 + duree);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duree);
  let sortie = g;
  osc.connect(g);
  if (filtre) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filtre;
    g.connect(f);
    sortie = f;
  }
  sortie.connect(maitre);
  osc.start(t0);
  osc.stop(t0 + duree + 0.05);
}

export const sons = {
  // « Ding » clair : deux harmoniques
  trouve() {
    note({ freq: 1046.5, type: 'sine', duree: 0.5, volume: 0.45 });
    note({ freq: 1568, type: 'sine', debut: 0.07, duree: 0.6, volume: 0.35 });
    note({ freq: 2093, type: 'triangle', debut: 0.07, duree: 0.3, volume: 0.08 });
  },
  // Son grave pour « passe »
  passe() {
    note({ freq: 180, type: 'sawtooth', duree: 0.35, volume: 0.35, glisse: 110, filtre: 900 });
    note({ freq: 90, type: 'square', duree: 0.3, volume: 0.15, filtre: 500 });
  },
  // Bips du compte à rebours 3, 2, 1
  bip() { note({ freq: 660, type: 'sine', duree: 0.16, volume: 0.45 }); },
  go() {
    note({ freq: 990, type: 'sine', duree: 0.35, volume: 0.5 });
    note({ freq: 1320, type: 'sine', debut: 0.02, duree: 0.3, volume: 0.2 });
  },
  // Tic des 5 dernières secondes
  tic() { note({ freq: 1200, type: 'square', duree: 0.07, volume: 0.18, filtre: 3000 }); },
  // Fin de manche : klaxon + accord descendant
  fin() {
    [523.25, 659.25, 783.99].forEach(f => note({ freq: f, type: 'sawtooth', duree: 0.9, volume: 0.14, filtre: 2200 }));
    note({ freq: 261.6, type: 'square', debut: 0, duree: 0.9, volume: 0.12, filtre: 1200 });
  },
  // Victoire en mode équipes
  victoire() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      note({ freq: f, type: 'triangle', debut: i * 0.12, duree: 0.45, volume: 0.35 }));
    [523.25, 659.25, 783.99, 1046.5].forEach(f =>
      note({ freq: f, type: 'sine', debut: 0.55, duree: 1.2, volume: 0.15 }));
  },
  clic() { note({ freq: 800, type: 'sine', duree: 0.05, volume: 0.12 }); },
  // Buzz du Tabou express : grosse sonnerie désagréable
  buzz() {
    note({ freq: 110, type: 'sawtooth', duree: 0.55, volume: 0.35, filtre: 1400 });
    note({ freq: 116, type: 'square', duree: 0.55, volume: 0.2, filtre: 1200 });
    note({ freq: 220, type: 'sawtooth', duree: 0.4, volume: 0.12, filtre: 2000 });
  },
  // Roue des catégories : petit « clac » à chaque pilule qui passe
  cran() { note({ freq: 1800, type: 'triangle', duree: 0.03, volume: 0.12 }); },
};

// ---------- Musique de tension (générée, en boucle) ----------
// Grosse caisse + charleston + basse sur 4 temps. Accélère sur les 10 dernières secondes.
// Volume volontairement bas pour laisser entendre les « ding » et les voix.
let bruit = null;
function tamponBruit(c) {
  if (bruit) return bruit;
  bruit = c.createBuffer(1, c.sampleRate * 0.2, c.sampleRate);
  const d = bruit.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return bruit;
}

function grosseCaisse(c, t, sortie) {
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.9, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  o.connect(g); g.connect(sortie);
  o.start(t); o.stop(t + 0.25);
}

function charleston(c, t, sortie, vol) {
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = tamponBruit(c);
  f.type = 'highpass'; f.frequency.value = 7000;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  s.connect(f); f.connect(g); g.connect(sortie);
  s.start(t); s.stop(t + 0.06);
}

function basse(c, t, freq, duree, sortie) {
  const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
  o.type = 'sawtooth'; o.frequency.value = freq;
  f.type = 'lowpass'; f.frequency.value = 420;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
  o.connect(f); f.connect(g); g.connect(sortie);
  o.start(t); o.stop(t + duree + 0.02);
}

const LIGNE_BASSE = [55, 55, 65.4, 55, 73.4, 55, 65.4, 49];

export const musique = {
  minuteur: null, prochain: 0, pas: 0, tempo: 116, sortie: null,
  demarrer() {
    const c = contexte();
    if (!c || !actif || this.minuteur) return;
    if (c.state !== 'running') c.resume().catch(() => {});
    this.sortie = c.createGain();
    this.sortie.gain.value = 0.22;
    this.sortie.connect(maitre);
    this.tempo = 116;
    this.prochain = c.currentTime + 0.05;
    // Programmation en avance (technique du « lookahead ») pour un rythme régulier
    this.minuteur = setInterval(() => {
      while (this.prochain < c.currentTime + 0.15) {
        const croche = 60 / this.tempo / 2;
        const temps = this.pas % 2 === 0;
        if (temps && (this.pas % 4 === 0 || this.tempo > 130)) grosseCaisse(c, this.prochain, this.sortie);
        charleston(c, this.prochain, this.sortie, temps ? 0.12 : 0.22);
        if (temps) basse(c, this.prochain, LIGNE_BASSE[(this.pas / 2) % LIGNE_BASSE.length] * (this.tempo > 130 ? 2 : 1), croche * 1.6, this.sortie);
        this.prochain += croche;
        this.pas++;
      }
    }, 25);
  },
  accelerer() { this.tempo = 150; },
  arreter() {
    clearInterval(this.minuteur);
    this.minuteur = null;
    this.pas = 0;
    if (this.sortie && ctx) {
      const s = this.sortie;
      s.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      setTimeout(() => { try { s.disconnect(); } catch { /* rien */ } }, 400);
    }
    this.sortie = null;
  },
};
