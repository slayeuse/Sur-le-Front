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
};
