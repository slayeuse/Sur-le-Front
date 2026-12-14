// Lecture de l'accéléromètre et détection des gestes « trouvé » / « passe ».
//
// Pourquoi pas deviceorientation (beta/gamma) ? En paysage, téléphone vertical sur le front,
// gamma passe brutalement de +90 à -90 (singularité des angles d'Euler). On calcule donc
// l'angle de tangage directement à partir de la gravité :
//     pitch = atan2(z, sqrt(x² + y²))   (en degrés, de -90 à +90)
// Ce calcul ne dépend pas du côté vers lequel le téléphone est tourné en paysage.
// Convention dans ce fichier : pitch > 0 = écran vers le plafond (PASSE),
//                              pitch < 0 = écran vers le sol (TROUVÉ).

import { GESTES } from './config.js';
import { lireConvention, ecrireConvention } from './stockage.js';

// iOS (Safari et tous les navigateurs iPhone, qui utilisent WebKit) renvoie
// accelerationIncludingGravity avec les 3 axes INVERSÉS par rapport à la norme W3C :
// téléphone à plat écran vers le haut → z ≈ -9,81 sur iPhone, +9,81 sur Android.
// On part de ce sens par défaut, puis on le confirme automatiquement (voir _detecterConvention).
const ESTIOS = /iP(hone|od|ad)/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const CONVENTION_DEFAUT = ESTIOS ? -1 : 1;

// iOS 13+ : l'accès aux capteurs demande une autorisation explicite,
// qui ne peut être demandée QUE dans un gestionnaire de clic/toucher.
export function permissionNecessaire() {
  return typeof window.DeviceMotionEvent !== 'undefined'
    && typeof window.DeviceMotionEvent.requestPermission === 'function';
}

export function capteursExistent() {
  return typeof window.DeviceMotionEvent !== 'undefined';
}

// À appeler directement dans le gestionnaire de clic (pas après un await).
// Renvoie 'granted', 'denied' ou 'unsupported'.
export function demanderPermission() {
  if (!capteursExistent()) return Promise.resolve('unsupported');
  if (!permissionNecessaire()) return Promise.resolve('granted');
  // iOS : on lance les deux demandes de façon synchrone dans le même geste.
  // Une seule fenêtre « Mouvement et orientation » s'affiche pour les deux.
  const pMotion = window.DeviceMotionEvent.requestPermission();
  let pOrient = Promise.resolve('granted');
  try {
    if (window.DeviceOrientationEvent && typeof window.DeviceOrientationEvent.requestPermission === 'function') {
      pOrient = window.DeviceOrientationEvent.requestPermission();
    }
  } catch { /* on n'utilise que devicemotion, ce n'est pas bloquant */ }
  return Promise.allSettled([pMotion, pOrient]).then(([m]) => {
    if (m.status === 'fulfilled') return m.value === 'granted' ? 'granted' : 'denied';
    // Exception = appel hors geste utilisateur, ou refus mémorisé
    return 'denied';
  });
}

export const MESSAGE_REFUS =
  "L'accès aux capteurs de mouvement a été refusé. Pour le réactiver sur iPhone : " +
  "Réglages › Apps › Safari (ou Réglages › Safari sur les iOS plus anciens) › " +
  "activez « Mouvement et orientation ». Fermez ensuite complètement Safari ou l'app " +
  "(balayez-la vers le haut dans le sélecteur d'apps), puis rouvrez-la. " +
  "En attendant, vous pouvez jouer avec les contrôles tactiles.";

// ---------- Flux de capteurs ----------
// Un seul écouteur devicemotion partagé ; les abonnés reçoivent des échantillons lissés.
class FluxCapteurs {
  constructor() {
    this.abonnes = new Set();
    this.tampon = [];
    this.ecoute = false;
    this.dernier = null;           // dernier échantillon lissé
    this.dernierTemps = 0;
    this.inverser = false;         // réglage utilisateur « Inverser haut/bas »
    this.convention = lireConvention() ?? CONVENTION_DEFAUT; // +1 = norme W3C ; -1 = axes inversés (iOS)
    this.conventionDetectee = lireConvention() !== null;
    this._compteurDetection = 0;
    this._surMouvement = this._surMouvement.bind(this);
  }

  demarrer() {
    if (this.ecoute || !capteursExistent()) return;
    window.addEventListener('devicemotion', this._surMouvement);
    this.ecoute = true;
  }

  arreter() {
    if (!this.ecoute) return;
    window.removeEventListener('devicemotion', this._surMouvement);
    this.ecoute = false;
    this.tampon = [];
  }

  abonner(fn) {
    this.abonnes.add(fn);
    this.demarrer();
    // Se désabonner arrête l'écoute quand plus personne n'écoute
    return () => {
      this.abonnes.delete(fn);
      if (!this.abonnes.size) this.arreter();
    };
  }

  recoitDesDonnees(ms = 1500) {
    return this.dernierTemps > 0 && performance.now() - this.dernierTemps < ms;
  }

  definirConvention(c) {
    this.convention = c;
    this.conventionDetectee = true;
    ecrireConvention(c);
  }

  // Bouton « Texte à l'envers ? » : inverse le sens (rotation de l'écran ET haut/bas)
  retournerConvention() {
    this.definirConvention(-this.convention);
    this.tampon = [];
  }

  _surMouvement(e) {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x === null || a.z === null) return;
    // Lissage : moyenne glissante sur ~5 échantillons
    this.tampon.push({ x: a.x, y: a.y, z: a.z });
    if (this.tampon.length > GESTES.lissage) this.tampon.shift();
    let x = 0, y = 0, z = 0;
    for (const s of this.tampon) { x += s.x; y += s.y; z += s.z; }
    const n = this.tampon.length;
    x /= n; y /= n; z /= n;

    this._detecterConvention(x, y, z);

    // Gravité ramenée à la norme W3C (téléphone à plat écran vers le haut : z ≈ +9,8)
    const c = this.convention;
    const gx = c * x, gy = c * y, gz = c * z;
    let pitch = Math.atan2(gz, Math.hypot(gx, gy)) * 180 / Math.PI;
    if (this.inverser) pitch = -pitch;

    const ech = { pitch, gx, gy, gz, brut: { x: a.x, y: a.y, z: a.z }, t: performance.now() };
    this.dernier = ech;
    this.dernierTemps = ech.t;
    this.abonnes.forEach(fn => { try { fn(ech); } catch (err) { console.error(err); } });
  }

  // Le signe des axes de l'accéléromètre n'est pas le même sur tous les navigateurs
  // (certains iOS renvoient z ≈ -9,8 écran vers le haut, l'inverse de la norme).
  // Quand la page est en portrait et le téléphone tenu debout (cas des menus),
  // la gravité est le long de y : son signe révèle la convention de l'appareil.
  _detecterConvention(x, y, z) {
    if (this.conventionDetectee) return;
    // On tolère un téléphone incliné en arrière (tenu en main), mais pas couché à plat.
    const portrait = window.innerHeight > window.innerWidth;
    if (portrait && Math.abs(y) > 4 && Math.abs(x) < 3.5 && Math.abs(y) > Math.abs(x) * 2) {
      this._compteurDetection += Math.sign(y);
      if (Math.abs(this._compteurDetection) > 20) this.definirConvention(Math.sign(this._compteurDetection));
    } else if (Math.abs(x) > 6) {
      this._compteurDetection = 0;
    }
  }
}

export const flux = new FluxCapteurs();

// ---------- Détecteur de gestes (seuils + hystérésis + anti-rebond) ----------
export class DetecteurGestes {
  constructor({ seuil = GESTES.seuilParDefaut, onGeste = () => {}, onNeutre = () => {} } = {}) {
    this.seuil = seuil;
    this.reArmement = Math.min(GESTES.seuilReArmement, seuil - 5);
    this.onGeste = onGeste;
    this.onNeutre = onNeutre;
    this.neutre = 0;
    this.etat = 'arme';          // 'arme' | 'declenche'
    this.tGeste = -Infinity;
    this.tArme = 0;
    this.calibration = [];
    this.actif = false;
  }

  debutCalibration() { this.calibration = []; }
  ajouterCalibration(p) { this.calibration.push(p); }

  // Position neutre = moyenne des mesures (on écarte les extrêmes : médiane tronquée)
  finCalibration() {
    const v = [...this.calibration].sort((a, b) => a - b);
    if (v.length >= 5) {
      const q = Math.floor(v.length * 0.2);
      const centre = v.slice(q, v.length - q);
      this.neutre = centre.reduce((s, x) => s + x, 0) / centre.length;
    } else if (v.length) {
      this.neutre = v.reduce((s, x) => s + x, 0) / v.length;
    } else {
      this.neutre = 0;
    }
    // Garde-fou : un neutre extrême rendrait un des gestes impossible
    this.neutre = Math.max(-40, Math.min(40, this.neutre));
    return this.neutre;
  }

  // Force l'état « en attente du retour au neutre » (ex. après un geste tactile)
  attendreNeutre(t = performance.now()) {
    this.etat = 'declenche';
    this.tGeste = t;
  }

  armer(t = performance.now()) {
    this.etat = 'arme';
    this.tArme = t;
  }

  traiter(pitch, t = performance.now()) {
    if (!this.actif) return;
    const rel = pitch - this.neutre;
    if (this.etat === 'arme') {
      if (t - this.tGeste < GESTES.antiRebondMs || t - this.tArme < 150) return;
      if (rel <= -this.seuil) this._declencher('trouve', t);
      else if (rel >= this.seuil) this._declencher('passe', t);
    } else if (t - this.tGeste >= GESTES.antiRebondMs && Math.abs(rel) < this.reArmement) {
      this.armer(t);
      this.onNeutre();
    }
  }

  _declencher(type, t) {
    this.etat = 'declenche';
    this.tGeste = t;
    this.onGeste(type);
  }
}

// ---------- Orientation de l'écran de jeu ----------
// Renvoie la rotation CSS à appliquer (0, 90 ou -90) pour que le texte soit
// à l'endroit pour les personnes en face, ou null si on ne peut pas décider.
// iOS : si le verrouillage de rotation est activé, la page reste en portrait
// alors que le téléphone est en paysage → on fait pivoter le contenu en CSS.
export function rotationPourGravite(ech) {
  if (window.innerWidth > window.innerHeight) return 0; // la page a déjà pivoté
  if (!ech) return null;
  // Téléphone nettement en paysage : la gravité est surtout portée par x
  if (Math.abs(ech.gx) > 5.5 && Math.abs(ech.gx) > Math.abs(ech.gy) * 1.3) {
    return ech.gx > 0 ? 90 : -90;
  }
  return null;
}
