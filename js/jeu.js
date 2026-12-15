// Moteur d'une manche : préparation, compte à rebours + calibration, mots, gestes, chrono, fin.

import { flux, DetecteurGestes, rotationPourGravite } from './capteurs.js';
import { sons, musique } from './audio.js';
import { lireVus, ecrireVus } from './stockage.js';

// ---------- Pioche : pas deux fois le même mot avant épuisement du paquet ----------
// Nombre aléatoire dans [0, n) : crypto si disponible (meilleur hasard), sinon Math.random
function hasard(n) {
  try {
    const t = new Uint32Array(1);
    crypto.getRandomValues(t);
    return t[0] % n;
  } catch {
    return Math.floor(Math.random() * n);
  }
}

export function melanger(tab) {
  const a = [...tab];
  for (let i = a.length - 1; i > 0; i--) {       // Fisher-Yates
    const j = hasard(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Pioche {
  constructor(paquet, masques = []) {
    this.id = paquet.id;
    // Les mots masqués ne sortent plus (sauf s'il ne restait presque plus rien)
    const caches = new Set(masques.map(m => m.toLowerCase()));
    const visibles = paquet.mots.filter(m => !caches.has(m.toLowerCase()));
    this.mots = visibles.length >= 5 ? visibles : [...paquet.mots];
    const ensemble = new Set(this.mots);
    this.vus = new Set(lireVus(this.id).filter(m => ensemble.has(m)));
    this.file = melanger(this.mots.filter(m => !this.vus.has(m)));
    this.dernier = null;
  }

  // Appelé avant chaque manche : les mots pas encore vus sont remélangés,
  // pour que deux parties ne commencent jamais pareil.
  remelanger() {
    this.file = melanger(this.file);
  }

  suivant() {
    if (!this.file.length) {
      // Paquet épuisé : on remélange tout (en évitant de répéter le dernier mot)
      this.vus.clear();
      this.file = melanger(this.mots);
      const n = this.file.length;
      if (n > 1 && this.file[n - 1] === this.dernier) [this.file[0], this.file[n - 1]] = [this.file[n - 1], this.file[0]];
    }
    const mot = this.file.pop();
    this.vus.add(mot);
    ecrireVus(this.id, [...this.vus]);
    this.dernier = mot;
    return mot;
  }
}

// ---------- Ajustement automatique de la taille du mot (2 lignes max) ----------
export function ajusterTexte(el, boite, max = 400, min = 22) {
  // 2 lignes max pour un mot ; jusqu'à 4 pour une longue réplique
  const n = (el.textContent || '').length;
  const maxLignes = n > 45 ? 4 : n > 24 ? 3 : 2;
  const largeur = boite.clientWidth;
  const hauteur = boite.clientHeight;
  if (!largeur || !hauteur) return;
  let bas = min, haut = Math.min(max, hauteur * 0.78);
  el.style.fontSize = haut + 'px';
  const tient = taille => {
    el.style.fontSize = taille + 'px';
    const lignes = Math.round(el.offsetHeight / (taille * 1.05));
    return el.scrollWidth <= largeur + 1 && lignes <= maxLignes && el.offsetHeight <= hauteur;
  };
  if (tient(haut)) return;
  for (let i = 0; i < 14; i++) {
    const milieu = (bas + haut) / 2;
    if (tient(milieu)) bas = milieu; else haut = milieu;
  }
  el.style.fontSize = Math.floor(bas) + 'px';
}

// Noir ou blanc selon la clarté de la couleur de fond
export function couleurTexte(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#000';
  const n = parseInt(m[1], 16);
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.18 ? '#000' : '#fff';
}

export function appInstallee() {
  return window.navigator.standalone === true
    || window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: fullscreen)').matches;
}

// Diagnostic affiché dans les réglages (pour comprendre une bande noire sur un iPhone précis)
export function infosEcran() {
  const sonde = document.createElement('div');
  sonde.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:100vh;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none';
  document.body.appendChild(sonde);
  const cs = getComputedStyle(sonde);
  const vh = Math.round(sonde.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
  const haut = Math.round(parseFloat(cs.paddingTop)), bas = Math.round(parseFloat(cs.paddingBottom));
  sonde.remove();
  const vv = window.visualViewport;
  return `écran ${screen.width}×${screen.height} · fenêtre ${innerWidth}×${innerHeight} · html ${document.documentElement.clientHeight} · 100vh ${vh}` +
    ` · vv ${vv ? Math.round(vv.height) + '+' + Math.round(vv.offsetTop) : '—'} · zones ${haut}/${bas} · app ${appInstallee() ? 'oui' : 'non'}`;
}

// ---------- Variantes de jeu ----------
export const VARIANTES = {
  classique: { nom: 'Classique', aide: 'Le plus de mots possible avant la fin du chrono.' },
  survie: { nom: 'Survie', aide: 'Chaque mot passé enlève 5 secondes au chrono.' },
  sprint: { nom: 'Sprint final', aide: 'Les mots trouvés dans les 10 dernières secondes valent double.' },
  mime: { nom: 'Mime', aide: 'Interdit de parler : les autres ne peuvent que mimer.' },
};

// Score d'une manche : +1 par mot trouvé (+2 en sprint final), −1 par buzz (Tabou express)
export function calculerScore(resultats) {
  return resultats.reduce((s, r) => s + (r.statut === 'trouve' ? (r.double ? 2 : 1) : r.statut === 'buzz' ? -1 : 0), 0);
}

const reduireMouvements = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Une manche ----------
export class Manche {
  /**
   * @param {object} o
   * @param {object} o.paquet       paquet joué
   * @param {Pioche} o.pioche
   * @param {number} o.duree        secondes
   * @param {object} o.reglages     { inverser, seuil, tactile }
   * @param {Enregistreur|null} o.enregistreur
   * @param {HTMLElement} o.ecran   section #ecran-jeu
   * @param {function} o.onFin      appelé avec le résultat
   * @param {function} o.onAbandon
   */
  constructor(o) {
    Object.assign(this, o);
    this.el = {
      pivot: this.ecran.querySelector('.pivot'),
      mot: this.ecran.querySelector('.mot'),
      centre: this.ecran.querySelector('.mot-boite'),
      sous: this.ecran.querySelector('.sous-texte'),
      chrono: this.ecran.querySelector('.chrono'),
      aide: this.ecran.querySelector('.aide-tactile'),
      pause: this.ecran.querySelector('.pause'),
      interdits: this.ecran.querySelector('.interdits'),
      mode: this.ecran.querySelector('.etiquette-mode'),
      buzz: this.ecran.querySelector('.btn-buzz'),
    };
    // Tabou express : chaque mot a 3 mots interdits que les autres ne doivent pas dire
    this.tabou = !!this.paquet.tabou;
    this.variante = VARIANTES[this.variante] ? this.variante : 'classique';
    this.sprintActif = false;
    this.phase = 'arret';
    this.resultats = [];
    this.motCourant = null;
    this.rotation = 0;
    this.tactile = !!this.reglages.tactile;
    this.restantMs = this.duree * 1000;
    this.dernierTic = null;
    this.timers = [];
    this.detecteur = new DetecteurGestes({
      seuil: this.reglages.seuil,
      onGeste: type => this.geste(type, 'capteur'),
      onNeutre: () => this.surNeutre(),
    });
    this._clavier = this._clavier.bind(this);
    this._toucher = this._toucher.bind(this);
    // iOS : on re-mesure aussi un peu après la rotation, quand la taille est stabilisée
    this._redim = () => {
      this.appliquerRotation(this.rotation, true);
      clearTimeout(this._redimT1); clearTimeout(this._redimT2);
      this._redimT1 = setTimeout(() => this.appliquerRotation(this.rotation, true), 250);
      this._redimT2 = setTimeout(() => this.appliquerRotation(this.rotation, true), 700);
    };
    this._visibilite = () => { if (document.hidden) this.pause(); };
    this._stabilite = 0;
  }

  // ---- Démarrage ----
  lancer() {
    flux.inverser = !!this.reglages.inverser;
    this.desabonner = flux.abonner(ech => this._surCapteur(ech));
    document.addEventListener('keydown', this._clavier);
    this.ecran.addEventListener('pointerdown', this._toucher);
    window.addEventListener('resize', this._redim);
    window.addEventListener('orientationchange', this._redim);
    if (window.ResizeObserver) {
      this._observateur = new ResizeObserver(() => this.appliquerRotation(this.rotation, true));
      this._observateur.observe(document.documentElement);
    }
    document.addEventListener('visibilitychange', this._visibilite);
    this.ecran.classList.toggle('sans-tactile', !this.tactile);
    // Couleur du paquet pour l'écran du mot (texte noir ou blanc selon la clarté)
    this.el.pivot.style.setProperty('--c', this.paquet.couleur);
    this.el.pivot.style.setProperty('--ct', couleurTexte(this.paquet.couleur));
    // Étiquette en haut : mode et variante
    const etiquettes = [];
    if (this.tabou) etiquettes.push('Tabou express');
    if (this.variante === 'survie') etiquettes.push('Survie · passer = −5 s');
    if (this.variante === 'sprint') etiquettes.push('Sprint final');
    if (this.variante === 'mime') etiquettes.push('Mime · sans parler');
    this.el.mode.textContent = etiquettes.join(' · ');
    this.el.mode.hidden = !etiquettes.length;
    this.el.mode.classList.remove('chaud');
    // Tabou express : bouton « Buzz » pour les autres joueurs
    this.el.pivot.classList.toggle('avec-buzz', this.tabou);
    this.appliquerRotation(0, true);
    this.preparation();
  }

  preparation() {
    this.phase = 'prep';
    this.etatVisuel('prep');
    this.el.chrono.textContent = this.duree;
    this.el.chrono.classList.remove('urgent');
    const consigne = {
      mime: '\nMime : les autres miment, sans un mot.',
      survie: '\nSurvie : chaque mot passé coûte 5 secondes.',
      sprint: '\nSprint final : les 10 dernières secondes comptent double.',
    }[this.variante] || '';
    this.afficherMot('Sur le front !', 'En paysage, écran vers les autres.\nÇa démarre tout seul. Ou touche l\'écran.' + consigne);
  }

  decompte() {
    if (this.phase !== 'prep') return;
    this.phase = 'decompte';
    this.etatVisuel('decompte');
    this.detecteur.debutCalibration();
    if (this.enregistreur && this.videoActive === undefined) {
      this.videoActive = this.enregistreur.demarrer();
      if (!this.videoActive) this.enregistreur.liberer();
    }
    let n = 3;
    const etape = () => {
      if (this.phase !== 'decompte') return;
      if (n > 0) {
        this.afficherMot(String(n), '');
        this.el.mot.classList.remove('pop'); void this.el.mot.offsetWidth; this.el.mot.classList.add('pop');
        this.enreg({ decompte: n, mot: '' });
        sons.bip();
        n--;
        this.timers.push(setTimeout(etape, 1000));
      } else {
        this.demarrerChrono();
      }
    };
    etape();
  }

  demarrerChrono() {
    this.detecteur.finCalibration();
    // Sans données de capteur (ordinateur, refus) : contrôles tactiles forcés
    this.capteursOK = flux.recoitDesDonnees(1200);
    this.detecteur.actif = this.capteursOK;
    if (!this.capteursOK && !this.tactile) {
      this.tactile = true;
      this.ecran.classList.remove('sans-tactile');
    }
    sons.go();
    if (this.musique) musique.demarrer();
    this.enreg({ decompte: null });
    this.phase = 'jeu';
    this.tDernier = performance.now();
    this.motSuivant();
    this.boucle = requestAnimationFrame(t => this._tic(t));
  }

  // ---- Boucle du chrono ----
  _tic(t) {
    if (this.phase === 'fin' || this.phase === 'arret') return;
    if (this.phase !== 'pause') {
      this.restantMs -= t - this.tDernier;
      const s = Math.max(0, Math.ceil(this.restantMs / 1000));
      if (this.el.chrono.textContent !== String(s)) {
        this.el.chrono.textContent = s;
        this.el.chrono.classList.toggle('urgent', s <= 5);
        if (s <= 5 && s > 0 && this.dernierTic !== s) { this.dernierTic = s; sons.tic(); }
      }
      // 10 dernières secondes : la musique accélère, le sprint final commence
      if (this.restantMs <= 10000 && !this.dernieresSecondes) {
        this.dernieresSecondes = true;
        if (this.musique) musique.accelerer();
        if (this.variante === 'sprint') {
          this.sprintActif = true;
          this.el.mode.textContent = 'Points ×2 !';
          this.el.mode.hidden = false;
          this.el.mode.classList.add('chaud');
          sons.go();
        }
      }
      this.enreg({ restant: this.restantMs / 1000 });
      if (this.restantMs <= 0) return this.terminer();
    }
    this.tDernier = t;
    this.boucle = requestAnimationFrame(tt => this._tic(tt));
  }

  // ---- Mots ----
  motSuivant() {
    this.motCourant = this.pioche.suivant();
    this.etatVisuel('mot');
    const interdits = this.tabou && this.paquet.interdits ? (this.paquet.interdits[this.motCourant] || []) : null;
    this.afficherMot(this.motCourant, '', interdits);
    this.enreg({ interdits });
    if (!reduireMouvements()) {
      this.el.mot.classList.remove('pop'); void this.el.mot.offsetWidth; this.el.mot.classList.add('pop');
    }
    this.enreg({ mot: this.motCourant });
    this.phase = 'jeu';
  }

  geste(type, source) {
    if (this.phase !== 'jeu' || !this.motCourant) return;
    const r = { mot: this.motCourant, statut: type };
    let texte = type === 'trouve' ? 'Trouvé !' : type === 'buzz' ? 'Buzz ! −1' : 'Passe';
    if (type === 'trouve' && this.sprintActif) { r.double = true; texte = 'Trouvé ! ×2'; }
    if (type === 'passe' && this.variante === 'survie') {
      this.restantMs = Math.max(0, this.restantMs - 5000);
      texte = 'Passe −5 s';
      this.el.chrono.classList.remove('malus'); void this.el.chrono.offsetWidth; this.el.chrono.classList.add('malus');
    }
    this.resultats.push(r);
    this.motCourant = null;
    this.phase = 'retour';
    if (type === 'trouve') sons.trouve(); else if (type === 'buzz') sons.buzz(); else sons.passe();
    this.etatVisuel(type);
    this.afficherMot(texte, '');
    if (this.enregistreur) this.enregistreur.bandeau(type);
    const debut = performance.now();
    if (source !== 'capteur' || !this.detecteur.actif || type === 'buzz') {
      // Geste tactile/clavier : pas besoin de revenir au neutre
      this.detecteur.attendreNeutre();
      this.timers.push(setTimeout(() => {
        if (this.phase !== 'retour') return;
        this.detecteur.armer();
        this.motSuivant();
      }, 650));
    }
    this._debutRetour = debut;
  }

  // Appelé par le détecteur quand le téléphone revient en position neutre
  surNeutre() {
    if (this.phase !== 'retour') return;
    const attente = Math.max(0, 350 - (performance.now() - this._debutRetour));
    this.timers.push(setTimeout(() => { if (this.phase === 'retour') this.motSuivant(); }, attente));
  }

  // ---- Capteurs ----
  _surCapteur(ech) {
    if (this.phase === 'decompte') this.detecteur.ajouterCalibration(ech.pitch);
    if (this.phase === 'jeu' || this.phase === 'retour') this.detecteur.traiter(ech.pitch, ech.t);

    // Orientation : on ne réévalue que quand le téléphone est à peu près vertical
    const rel = ech.pitch - (this.phase === 'jeu' || this.phase === 'retour' ? this.detecteur.neutre : 0);
    if (Math.abs(rel) < 20) {
      const r = rotationPourGravite(ech);
      if (r !== null && r !== this.rotation) this.appliquerRotation(r);
    }

    // Préparation : démarrage auto quand le téléphone est tenu en paysage, vertical, stable ~0,8 s
    if (this.phase === 'prep' && this.el.pause.hidden) {
      const paysage = Math.abs(ech.gx) > 7 && Math.abs(ech.pitch) < 30;
      this._stabilite = paysage ? this._stabilite + 1 : 0;
      if (this._stabilite > 45) this.decompte();
    }
  }

  // Taille de l'écran de jeu.
  // iOS 26 : dans une app ajoutée à l'écran d'accueil, la zone d'affichage peut être plus
  // courte que l'écran (bande noire de la hauteur de la barre d'état, en bas). Dans ce cas
  // on agrandit l'écran de jeu jusqu'à la vraie taille de l'écran (screen.width/height).
  tailleEcran() {
    const e = this.ecran;
    Object.assign(e.style, { width: '', height: '', right: '', bottom: '' });
    let w = e.clientWidth || window.innerWidth;
    let h = e.clientHeight || window.innerHeight;
    if (appInstallee() && window.screen && screen.width && screen.height) {
      // App installée = plein écran : on prend la taille physique de l'écran, orientée
      const petit = Math.min(screen.width, screen.height);
      const grand = Math.max(screen.width, screen.height);
      const [sw, sh] = h >= w ? [petit, grand] : [grand, petit];
      if (sw > w || sh > h) {
        w = Math.max(w, sw); h = Math.max(h, sh);
        Object.assign(e.style, { width: w + 'px', height: h + 'px', right: 'auto', bottom: 'auto' });
      }
    }
    return [w, h];
  }

  appliquerRotation(r, force = false) {
    if (!force && r === this.rotation) return;
    // Taille réelle de l'écran de jeu (position: fixed, inset: 0), pas window.innerHeight :
    // iOS envoie « resize » pendant la rotation, avant que innerHeight soit à jour,
    // ce qui laissait des bandes noires.
    const [w, h] = this.tailleEcran();
    if (w > h) r = 0;
    this.rotation = r;
    const p = this.el.pivot;
    if (r) {
      p.style.width = h + 'px';
      p.style.height = w + 'px';
    } else {
      // Sans rotation : le pivot suit l'écran tout seul, quelle que soit sa taille
      p.style.width = '100%';
      p.style.height = '100%';
    }
    p.style.setProperty('--rot', r + 'deg');
    p.classList.toggle('pivote', !!r);
    this.enreg({ rotation: r });
    // Le texte doit être réajusté aux nouvelles dimensions
    requestAnimationFrame(() => ajusterTexte(this.el.mot, this.el.centre));
  }

  // ---- Entrées ----
  _toucher(e) {
    if (e.target.closest('button')) return;
    if (this.phase === 'prep') { e.preventDefault(); return this.decompte(); }
    if (!this.tactile || this.phase !== 'jeu') return;
    const zone = e.target.closest('[data-geste]');
    if (zone) { e.preventDefault(); this.geste(zone.dataset.geste, 'tactile'); }
  }

  _clavier(e) {
    if (this.phase === 'prep' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); return this.decompte(); }
    if (e.key === 'Escape') return this.pause();
    if (this.phase !== 'jeu') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); this.geste('trouve', 'clavier'); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); this.geste('passe', 'clavier'); }
  }

  // ---- Pause / reprise / abandon ----
  pause() {
    if (!['jeu', 'retour', 'decompte'].includes(this.phase)) {
      if (this.phase === 'prep') this.el.pause.hidden = false;
      return;
    }
    this.phasePrecedente = this.phase === 'decompte' ? 'decompte' : this.phase;
    if (this.phase === 'decompte') {
      // On recommence le compte à rebours au retour
      this.timers.forEach(clearTimeout); this.timers = [];
      this.phase = 'prep';
      this.el.pause.hidden = false;
      return;
    }
    this.phase = 'pause';
    this.el.pause.hidden = false;
    musique.arreter();
  }

  reprendre() {
    this.el.pause.hidden = true;
    if (this.phase === 'prep') { this.preparation(); return; }
    if (this.phase !== 'pause') return;
    this.tDernier = performance.now();
    if (this.musique) { musique.demarrer(); if (this.dernieresSecondes) musique.accelerer(); }
    if (this.phasePrecedente === 'retour' || !this.motCourant) {
      this.detecteur.armer();
      this.motSuivant();
    } else {
      this.phase = 'jeu';
    }
  }

  // « Texte à l'envers ? » : inverse le sens des capteurs (rotation + haut/bas)
  retournerEcran() {
    flux.retournerConvention();
    this.detecteur.neutre = -this.detecteur.neutre;
    this.appliquerRotation(this.rotation ? -this.rotation : 0, true);
  }

  abandonner() {
    this.nettoyer();
    this.onAbandon && this.onAbandon();
  }

  // ---- Fin ----
  terminer() {
    if (this.phase === 'fin') return;
    // Le mot affiché à la fin compte comme passé (modifiable dans le récap)
    if (this.motCourant) this.resultats.push({ mot: this.motCourant, statut: 'passe', fin: true });
    this.motCourant = null;
    this.phase = 'fin';
    this.el.chrono.textContent = '0';
    musique.arreter();
    sons.fin();
    this.etatVisuel('fin');
    this.afficherMot('Temps écoulé !', '');
    this.enreg({ mot: 'Temps écoulé !', restant: 0 });
    const promesseVideo = new Promise(resolve => {
      setTimeout(() => {
        if (this.enregistreur && this.videoActive) this.enregistreur.arreter().then(resolve);
        else { if (this.enregistreur) this.enregistreur.liberer(); resolve(null); }
      }, 1200);
    });
    this.timers.push(setTimeout(() => {
      this.nettoyer(false);
      this.onFin({ resultats: this.resultats, video: promesseVideo, avecVideo: !!this.videoActive, variante: this.variante });
    }, 1500));
  }

  nettoyer(libererVideo = true) {
    if (this.phase !== 'fin') this.phase = 'arret';
    cancelAnimationFrame(this.boucle);
    this.timers.forEach(clearTimeout);
    this.timers = [];
    if (this.desabonner) this.desabonner();
    this.desabonner = null;
    musique.arreter();
    document.removeEventListener('keydown', this._clavier);
    this.ecran.removeEventListener('pointerdown', this._toucher);
    window.removeEventListener('resize', this._redim);
    window.removeEventListener('orientationchange', this._redim);
    clearTimeout(this._redimT1); clearTimeout(this._redimT2);
    if (this._observateur) { this._observateur.disconnect(); this._observateur = null; }
    Object.assign(this.ecran.style, { width: '', height: '', right: '', bottom: '' });
    document.removeEventListener('visibilitychange', this._visibilite);
    this.el.pause.hidden = true;
    if (libererVideo && this.enregistreur) this.enregistreur.liberer();
  }

  // ---- Affichage ----
  etatVisuel(etat) {
    this.el.pivot.dataset.etat = etat;
  }

  afficherMot(texte, sous, interdits = null) {
    this.el.mot.textContent = texte;
    this.el.sous.textContent = sous || '';
    this.el.sous.hidden = !sous;
    const zone = this.el.interdits;
    zone.innerHTML = '';
    if (interdits && interdits.length) {
      const lib = document.createElement('span');
      lib.className = 'etiquette-interdit';
      lib.textContent = 'Interdit :';
      zone.appendChild(lib);
      interdits.forEach((m, i) => {
        const b = document.createElement('span');
        b.className = 'interdit';
        b.style.setProperty('--i', i);
        b.textContent = m;
        zone.appendChild(b);
      });
      zone.hidden = false;
    } else {
      zone.hidden = true;
      if (this.enregistreur) this.enregistreur.majEtat({ interdits: null });
    }
    ajusterTexte(this.el.mot, this.el.centre);
  }

  enreg(champs) {
    if (this.enregistreur) this.enregistreur.majEtat(champs);
  }
}
