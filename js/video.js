// Enregistrement vidéo de la manche avec la caméra AVANT (elle filme les amis qui font deviner).
// L'image n'est jamais affichée pendant le jeu : on compose la vidéo dans un <canvas> caché
// (caméra + mot en surimpression + bandeau TROUVÉ/PASSE + chrono), puis on enregistre
// canvas.captureStream(30) + la piste audio du micro avec MediaRecorder.
// iOS : MediaRecorder produit du video/mp4 (pas de WebM) → détection via isTypeSupported.

import { APP_NAME } from './config.js';

const LARGEUR = 1280;
const HAUTEUR = 720;

const TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function videoPossible() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia
    && window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
}

function choisirType() {
  if (!window.MediaRecorder || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  return TYPES.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || '';
}

export class Enregistreur {
  constructor() {
    this.flux = null;
    this.videoEl = null;
    this.canvas = null;
    this.ctx = null;
    this.recorder = null;
    this.morceaux = [];
    this.boucle = null;
    this.etat = { mot: '', restant: null, rotation: 0, decompte: null, bandeau: null, interdits: null };
    this.type = '';
  }

  // Demande caméra + micro. Renvoie true si prêt, false sinon (la partie continue sans vidéo).
  async preparer() {
    if (!videoPossible()) return false;
    try {
      this.flux = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        // Sans annulation d'écho : on garde les sons du jeu et les voix dans la vidéo
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      });
    } catch (e) {
      // Micro refusé ? On retente avec la caméra seule.
      try {
        this.flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      } catch {
        this.flux = null;
        return false;
      }
    }

    // iOS : la vidéo source doit être « visible » (pas display:none) et playsinline,
    // sinon les images ne sont pas décodées et le canvas reste noir.
    this.videoEl = document.createElement('video');
    this.videoEl.setAttribute('playsinline', '');
    this.videoEl.setAttribute('autoplay', '');
    this.videoEl.muted = true;
    this.videoEl.srcObject = this.flux;
    Object.assign(this.videoEl.style, {
      position: 'fixed', left: '0', top: '0', width: '2px', height: '2px',
      opacity: '0.01', pointerEvents: 'none', zIndex: '-1',
    });
    document.body.appendChild(this.videoEl);
    try { await this.videoEl.play(); } catch { /* lancement au prochain geste */ }

    this.canvas = document.createElement('canvas');
    this.canvas.width = LARGEUR;
    this.canvas.height = HAUTEUR;
    this.ctx = this.canvas.getContext('2d');
    this.type = choisirType();
    return true;
  }

  majEtat(champs) { Object.assign(this.etat, champs); }

  bandeau(type) {
    this.etat.bandeau = { type, t: performance.now() };
  }

  demarrer() {
    if (!this.flux || !this.canvas) return false;
    const fluxCanvas = this.canvas.captureStream(30);
    const pistes = [...fluxCanvas.getVideoTracks(), ...this.flux.getAudioTracks()];
    const sortie = new MediaStream(pistes);
    try {
      this.recorder = this.type ? new MediaRecorder(sortie, { mimeType: this.type, videoBitsPerSecond: 3_000_000 })
        : new MediaRecorder(sortie);
    } catch {
      try { this.recorder = new MediaRecorder(sortie); } catch { return false; }
    }
    this.morceaux = [];
    this.recorder.ondataavailable = e => { if (e.data && e.data.size) this.morceaux.push(e.data); };
    const dessiner = () => {
      this._dessiner();
      this.boucle = requestAnimationFrame(dessiner);
    };
    dessiner();
    try { this.recorder.start(1000); } catch { return false; }
    return true;
  }

  // Arrête l'enregistrement. Renvoie { blob, url, type, nomFichier } ou null.
  arreter() {
    return new Promise(resolve => {
      const fin = () => {
        cancelAnimationFrame(this.boucle);
        this.boucle = null;
        const type = (this.recorder && this.recorder.mimeType) || this.type || 'video/mp4';
        const blob = this.morceaux.length ? new Blob(this.morceaux, { type: type.split(';')[0] }) : null;
        this.liberer();
        if (!blob || blob.size < 1000) return resolve(null);
        const ext = type.includes('webm') ? 'webm' : 'mp4';
        const d = new Date();
        const p = n => String(n).padStart(2, '0');
        const nomFichier = `sur-le-front-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
        resolve({ blob, url: URL.createObjectURL(blob), type: blob.type, nomFichier });
      };
      if (!this.recorder || this.recorder.state === 'inactive') return fin();
      this.recorder.onstop = fin;
      try { this.recorder.requestData(); } catch { /* rien */ }
      try { this.recorder.stop(); } catch { fin(); }
    });
  }

  // Coupe la caméra et le micro (le voyant vert d'iOS disparaît)
  liberer() {
    if (this.boucle) cancelAnimationFrame(this.boucle);
    this.boucle = null;
    if (this.flux) this.flux.getTracks().forEach(t => t.stop());
    this.flux = null;
    if (this.videoEl) { this.videoEl.srcObject = null; this.videoEl.remove(); }
    this.videoEl = null;
  }

  _dessiner() {
    const c = this.ctx, v = this.videoEl;
    c.fillStyle = '#000';
    c.fillRect(0, 0, LARGEUR, HAUTEUR);

    // --- Image de la caméra ---
    if (v && v.readyState >= 2 && v.videoWidth) {
      const vw = v.videoWidth, vh = v.videoHeight;
      // Verrouillage de rotation iOS : la page (donc la caméra) reste en portrait alors
      // que le téléphone est en paysage → on pivote l'image comme l'écran de jeu.
      const rot = (vh > vw && this.etat.rotation) ? this.etat.rotation : 0;
      const lw = rot ? vh : vw;   // dimensions après rotation
      const lh = rot ? vw : vh;
      const echelle = Math.max(LARGEUR / lw, HAUTEUR / lh);
      c.save();
      c.translate(LARGEUR / 2, HAUTEUR / 2);
      if (rot) c.rotate(rot * Math.PI / 180);
      c.scale(echelle, echelle);
      c.drawImage(v, -vw / 2, -vh / 2, vw, vh);
      c.restore();
    }

    // --- Surimpressions : pilules plates, texte noir (même style que l'app) ---
    const police = t => `700 ${t}px "Helvetica Neue", Helvetica, -apple-system, system-ui, sans-serif`;
    const pilule = (x, y, w, h, couleur) => {
      const r = h / 2;
      c.beginPath();
      c.moveTo(x + r, y);
      c.lineTo(x + w - r, y);
      c.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
      c.lineTo(x + r, y + h);
      c.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5);
      c.closePath();
      c.fillStyle = couleur;
      c.fill();
    };
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    if (this.etat.decompte) {
      pilule(LARGEUR / 2 - 130, HAUTEUR / 2 - 130, 260, 260, '#f4e83c');
      c.font = police(180);
      c.fillStyle = '#000';
      c.fillText(String(this.etat.decompte), LARGEUR / 2, HAUTEUR / 2 + 8);
    } else if (this.etat.mot) {
      const maxL = LARGEUR - 340;
      let lignes = [this.etat.mot];
      let taille = 78;
      c.font = police(taille);
      // Trop long : coupe en 2 lignes à l'espace le plus proche du milieu
      if (c.measureText(this.etat.mot).width > maxL * 1.4 && this.etat.mot.includes(' ')) {
        const mots = this.etat.mot.split(' ');
        let meilleur = 1, ecart = Infinity;
        for (let i = 1; i < mots.length; i++) {
          const d = Math.abs(mots.slice(0, i).join(' ').length - mots.slice(i).join(' ').length);
          if (d < ecart) { ecart = d; meilleur = i; }
        }
        lignes = [mots.slice(0, meilleur).join(' '), mots.slice(meilleur).join(' ')];
      }
      const plusLarge = () => Math.max(...lignes.map(l => c.measureText(l).width));
      while (plusLarge() > maxL && taille > 24) {
        taille -= 2;
        c.font = police(taille);
      }
      const w = plusLarge() + 80;
      const hl = taille * 1.15;
      const h = hl * lignes.length + taille * 0.45;
      pilule(LARGEUR / 2 - w / 2, 28, w, h, '#fff');
      c.fillStyle = '#000';
      lignes.forEach((l, i) => c.fillText(l, LARGEUR / 2, 28 + taille * 0.225 + hl * (i + 0.5) + 3));
    }
    // Tabou express : les mots interdits sous le mot
    if (!this.etat.decompte && this.etat.interdits && this.etat.interdits.length) {
      const texte = 'Interdit : ' + this.etat.interdits.join(' · ');
      c.font = police(30);
      const w = Math.min(LARGEUR - 120, c.measureText(texte).width + 50);
      pilule(LARGEUR / 2 - w / 2, 178, w, 52, '#000');
      c.fillStyle = '#fff';
      c.fillText(texte, LARGEUR / 2, 206, LARGEUR - 160);
    }

    // --- Chrono ---
    if (this.etat.restant !== null && this.etat.restant !== undefined) {
      const r = Math.max(0, Math.ceil(this.etat.restant));
      pilule(LARGEUR - 148, 36, 116, 72, r <= 5 ? '#fff' : '#000');
      c.fillStyle = r <= 5 ? '#000' : '#fff';
      c.font = police(40);
      c.fillText(String(r), LARGEUR - 90, 74);
    }

    // --- Bandeau Trouvé / Passe ---
    const b = this.etat.bandeau;
    const bandeauVisible = b && performance.now() - b.t < 1100;
    if (bandeauVisible) {
      const trouve = b.type === 'trouve', buzz = b.type === 'buzz';
      pilule(40, HAUTEUR - 170, LARGEUR - 80, 130, trouve ? '#2ec66b' : buzz ? '#ee5d5b' : '#f47b3f');
      c.fillStyle = '#000';
      c.font = police(86);
      c.fillText(trouve ? 'Trouvé !' : buzz ? 'Buzz !' : 'Passe', LARGEUR / 2, HAUTEUR - 102);
    }

    // --- Signature ---
    c.textAlign = 'left';
    c.font = police(24);
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.fillText(APP_NAME, 40, bandeauVisible ? HAUTEUR - 196 : HAUTEUR - 36);
  }
}

// Enregistrer / partager. Sur iPhone, la feuille de partage propose « Enregistrer la vidéo »
// (→ app Photos). navigator.share doit être appelé directement dans un clic.
export async function partagerVideo(resultat) {
  if (!resultat) return 'aucune';
  const fichier = new File([resultat.blob], resultat.nomFichier, { type: resultat.type || 'video/mp4' });
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: APP_NAME });
      return 'partage';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'annule';
    }
  }
  telechargerVideo(resultat);
  return 'telechargement';
}

export function telechargerVideo(resultat) {
  const a = document.createElement('a');
  a.href = resultat.url;
  a.download = resultat.nomFichier;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
