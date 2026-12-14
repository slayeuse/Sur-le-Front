// Interface : navigation entre écrans, accueil, fiches, récap, réglages, éditeur, équipes.
// Point d'entrée de l'application (chargé par index.html).

import { APP_NAME, APP_VERSION, DUREES, MOTS_MIN_PAQUET } from './config.js';
import { DECKS, MELANGE_ID, construireMelange } from './decks.js';
import * as stock from './stockage.js';
import * as audio from './audio.js';
import { sons } from './audio.js';
import * as eveil from './eveil.js';
import {
  flux, DetecteurGestes, permissionNecessaire, demanderPermission, capteursExistent,
  MESSAGE_REFUS, rotationPourGravite,
} from './capteurs.js';
import { Manche, Pioche } from './jeu.js';
import { Enregistreur, videoPossible, partagerVideo, telechargerVideo } from './video.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ---------- État ----------
const etat = {
  reglages: stock.lireReglages(),
  mode: 'libre',
  paquet: null,           // paquet de la fiche / de la partie en cours
  pioches: new Map(),
  manche: null,
  dernier: null,          // { resultats, paquet, historiqueId, score }
  video: null,            // résultat de l'enregistrement
  partie: stock.lirePartieEquipes(),
  editeurId: null,
  configEquipes: { nombre: 2, noms: [], manches: 3 },
  retourAutorisation: 'accueil',
};
if (etat.partie && !etat.partie.termine) etat.mode = 'equipes';

const NOMS_EQUIPES = ['Les Lions', 'Les Requins', 'Les Aigles', 'Les Loups', 'Les Pandas', 'Les Dragons'];
const COULEURS_EQUIPES = ['#ffd23f', '#3aa0ff', '#ff4d8d', '#16c86e', '#a855f7', '#ff8c14'];
const EMOJIS = ['🎬', '🎵', '⚽', '🍔', '🐶', '🌍', '🦸', '🎮', '📺', '🏰', '🚗', '🎨', '🎄', '👑', '🤖', '🧙', '🏝️', '😂'];
const COULEURS = ['#7c5cff', '#ff4d8d', '#ff8c14', '#f5b400', '#16c86e', '#14b8a6', '#3aa0ff', '#2563eb', '#a855f7', '#ef3b55', '#64748b', '#9a6b3f'];

// ---------- Utilitaires d'interface ----------
let ecranCourant = null;
function afficher(id) {
  $$('.ecran').forEach(e => { e.hidden = e.id !== 'ecran-' + id; });
  const ecran = $('#ecran-' + id);
  if (ecran) ecran.scrollTop = 0;
  ecranCourant = id;
}

let minuteurToast = null;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('visible');
  clearTimeout(minuteurToast);
  minuteurToast = setTimeout(() => t.classList.remove('visible'), ms);
}

// Fenêtre de dialogue (remplace alert/confirm, mal adaptés à une app plein écran)
function modale(titre, texte, boutons = [{ id: 'ok', label: 'OK', style: 'principal' }]) {
  return new Promise(resolve => {
    $('#modale-titre').textContent = titre;
    $('#modale-texte').textContent = texte;
    const zone = $('#modale-actions');
    zone.innerHTML = '';
    boutons.forEach(b => {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.style || 'secondaire');
      el.textContent = b.label;
      el.addEventListener('click', () => { $('#modale').hidden = true; resolve(b.id); });
      zone.appendChild(el);
    });
    $('#modale').hidden = false;
  });
}

function echapper(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function pluriel(n, mot) { return `${n} ${mot}${n > 1 ? 's' : ''}`; }

// ---------- Paquets ----------
function tousLesPaquets() {
  return [...DECKS, ...stock.lirePaquetsPerso()];
}

function paquetsAffiches() {
  const base = tousLesPaquets();
  // « Mélange » n'apparaît qu'à partir de 2 paquets
  return base.length >= 2 ? [...base, construireMelange(base)] : base;
}

function paquetParId(id) {
  if (id === MELANGE_ID) {
    const base = tousLesPaquets();
    return base.length >= 2 ? construireMelange(base) : null;
  }
  return tousLesPaquets().find(p => p.id === id) || null;
}

function piochePour(paquet) {
  // On recrée la pioche si le paquet a changé (modification d'un paquet perso)
  const cle = paquet.id;
  const existante = etat.pioches.get(cle);
  if (existante && existante.mots.length === paquet.mots.length) return existante;
  const p = new Pioche(paquet);
  etat.pioches.set(cle, p);
  return p;
}

// ============================================================
// ACCUEIL
// ============================================================
function rendreAccueil() {
  $$('.mode').forEach(b => b.classList.toggle('actif', b.dataset.mode === etat.mode));

  const bandeau = $('#bandeau-equipes');
  const p = etat.partie;
  if (etat.mode === 'equipes' && p && !p.termine) {
    const eq = p.equipes[p.tour];
    bandeau.innerHTML = `<p>Manche ${p.manche}/${p.manches}<br><small>Au tour de</small> ${echapper(eq.nom)}<br><small>Choisissez un paquet</small></p>
      <button class="btn secondaire" data-action="voir-scores">Scores</button>`;
    bandeau.hidden = false;
  } else {
    bandeau.hidden = true;
  }

  const grille = $('#grille-paquets');
  grille.innerHTML = '';
  for (const pq of paquetsAffiches()) {
    const b = document.createElement('button');
    b.className = 'carte-paquet';
    b.style.setProperty('--c', pq.couleur);
    b.dataset.paquet = pq.id;
    b.innerHTML = `
      ${pq.perso ? '<span class="carte-badge">Perso</span>' : ''}
      <span class="carte-emoji">${echapper(pq.emoji)}</span>
      <span><span class="carte-nom">${echapper(pq.nom)}</span><br><span class="carte-nb">${pluriel(pq.mots.length, 'mot')}</span></span>`;
    grille.appendChild(b);
  }
  const creer = document.createElement('button');
  creer.className = 'carte-creer';
  creer.dataset.action = 'creer-paquet';
  creer.innerHTML = '<span>+</span><span>Créer un paquet</span>';
  grille.appendChild(creer);

  const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const ios = /iP(hone|od|ad)/.test(navigator.userAgent);
  $('#pied-accueil').innerHTML = `${echapper(APP_NAME)} · v${APP_VERSION}` +
    (ios && !standalone ? '<br>Astuce : Partager › « Sur l\'écran d\'accueil » pour jouer en plein écran.' : '');
}

// ============================================================
// FICHE PAQUET
// ============================================================
function ouvrirPaquet(id) {
  const p = paquetParId(id);
  if (!p) { toast('Paquet introuvable'); return rendreAccueil(); }
  etat.paquet = p;
  $('#fiche-carte').style.setProperty('--c', p.couleur);
  $('#fiche-emoji').textContent = p.emoji;
  $('#fiche-nom').textContent = p.nom;
  $('#fiche-nb').textContent = pluriel(p.mots.length, 'mot');
  $('#fiche-desc').textContent = p.description || '';
  $('#fiche-desc').hidden = !p.description;

  const tour = $('#fiche-tour');
  if (etat.mode === 'equipes' && etat.partie && !etat.partie.termine) {
    const pt = etat.partie;
    tour.textContent = `👥 Au tour de : ${pt.equipes[pt.tour].nom} (manche ${pt.manche}/${pt.manches})`;
    tour.hidden = false;
  } else tour.hidden = true;

  rendreSegmentsDuree($('#fiche-durees'));
  const v = $('#fiche-video');
  const possible = videoPossible();
  v.checked = possible && etat.reglages.video;
  v.disabled = !possible;
  $('#fiche-note-video').hidden = possible;

  $('#actions-perso').hidden = !p.perso;
  afficher('paquet');
}

function rendreSegmentsDuree(conteneur) {
  conteneur.innerHTML = '';
  DUREES.forEach(d => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = d + ' s';
    b.dataset.duree = d;
    b.classList.toggle('actif', d === etat.reglages.duree);
    conteneur.appendChild(b);
  });
}

function changerDuree(d) {
  etat.reglages.duree = d;
  stock.ecrireReglages(etat.reglages);
  $$('[data-duree]').forEach(b => b.classList.toggle('actif', Number(b.dataset.duree) === d));
}

// ============================================================
// LANCER UNE MANCHE
// ============================================================
// IMPORTANT iOS : cette fonction est appelée directement dans le gestionnaire du clic
// « Jouer ». Tout ce qui exige un geste utilisateur (déblocage audio, vidéo anti-veille,
// demande d'accès aux capteurs) doit être lancé AVANT le premier await.
function jouer() {
  const paquet = etat.paquet;
  if (!paquet) return afficher('accueil');
  audio.debloquer();
  eveil.activer();
  const pPermission = permissionNecessaire() ? demanderPermission() : Promise.resolve('granted');
  demarrerManche(paquet, pPermission);
}

async function demarrerManche(paquet, pPermission) {
  const perm = await pPermission;
  if (perm === 'granted') stock.ecrireCapteursAutorises(true);
  else if (perm === 'denied' && capteursExistent()) toast('Capteurs refusés : jouez avec l\'écran tactile', 3500);

  // Libère la vidéo de la manche précédente
  if (etat.video) { URL.revokeObjectURL(etat.video.url); etat.video = null; }

  let enregistreur = null;
  if (etat.reglages.video && videoPossible()) {
    enregistreur = new Enregistreur();
    toast('Ouverture de la caméra…', 1500);
    const ok = await enregistreur.preparer();
    if (!ok) {
      enregistreur = null;
      toast('Caméra indisponible : partie sans vidéo', 3000);
    }
  }

  afficher('jeu');
  const ecran = $('#ecran-jeu');
  etat.manche = new Manche({
    paquet,
    pioche: piochePour(paquet),
    duree: etat.reglages.duree,
    reglages: etat.reglages,
    enregistreur,
    ecran,
    onFin: res => finDeManche(paquet, res),
    onAbandon: () => {
      eveil.desactiver();
      etat.manche = null;
      ouvrirPaquet(paquet.id);
    },
  });
  etat.manche.lancer();
}

// ============================================================
// RÉCAP
// ============================================================
function finDeManche(paquet, { resultats, video, avecVideo }) {
  eveil.desactiver();
  etat.manche = null;
  const score = resultats.filter(r => r.statut === 'trouve').length;
  const enEquipes = etat.mode === 'equipes' && etat.partie && !etat.partie.termine;
  const equipe = enEquipes ? etat.partie.equipes[etat.partie.tour].nom : null;
  const historiqueId = Date.now().toString(36);
  stock.ajouterHistorique({
    id: historiqueId, date: new Date().toISOString(), paquet: paquet.nom, emoji: paquet.emoji,
    score, total: resultats.length, mode: enEquipes ? 'equipes' : 'libre', equipe,
  });
  etat.dernier = { resultats, paquet, historiqueId, score, equipe, enEquipes };
  rendreRecap();

  const zoneVideo = $('#recap-video');
  const btnVideo = $('[data-action="voir-video"]');
  btnVideo.hidden = true;
  if (avecVideo) {
    zoneVideo.textContent = '⏳ Préparation de la vidéo…';
    zoneVideo.hidden = false;
    video.then(r => {
      etat.video = r;
      if (r) { zoneVideo.hidden = true; btnVideo.hidden = false; }
      else zoneVideo.textContent = 'La vidéo n\'a pas pu être enregistrée.';
    });
  } else {
    zoneVideo.hidden = true;
  }
  afficher('recap');
}

function rendreRecap() {
  const d = etat.dernier;
  d.score = d.resultats.filter(r => r.statut === 'trouve').length;
  $('#recap-sur').textContent = d.enEquipes ? `${d.equipe} · ${d.paquet.emoji} ${d.paquet.nom}` : `${d.paquet.emoji} ${d.paquet.nom}`;
  $('#recap-score').textContent = d.score;
  $('#recap-label').textContent = d.score > 1 ? 'mots trouvés' : 'mot trouvé';
  const liste = $('#recap-mots');
  liste.innerHTML = '';
  if (!d.resultats.length) {
    liste.innerHTML = '<li class="vide">Aucun mot joué.</li>';
  }
  d.resultats.forEach((r, i) => {
    const li = document.createElement('li');
    li.className = r.statut;
    li.innerHTML = `<button type="button" data-index="${i}" aria-label="${echapper(r.mot)} : ${r.statut === 'trouve' ? 'trouvé' : 'passé'}">${r.statut === 'trouve' ? '✓ ' : ''}${echapper(r.mot)}</button>`;
    liste.appendChild(li);
  });
  stock.majHistorique(d.historiqueId, { score: d.score });

  $('[data-action="equipe-suivante"]').hidden = !d.enEquipes;
  $('[data-action="rejouer"]').hidden = d.enEquipes;
  $('[data-action="joueur-suivant"]').hidden = d.enEquipes;
  $('[data-action="changer-paquet"]').hidden = d.enEquipes;
}

function basculerMot(i) {
  const r = etat.dernier.resultats[i];
  if (!r) return;
  r.statut = r.statut === 'trouve' ? 'passe' : 'trouve';
  sons.clic();
  rendreRecap();
}

// ============================================================
// VIDÉO
// ============================================================
function voirVideo() {
  if (!etat.video) return;
  const v = $('#lecteur-video');
  v.src = etat.video.url;
  afficher('video');
}

// ============================================================
// MODE ÉQUIPES
// ============================================================
function ouvrirConfigEquipes() {
  const c = etat.configEquipes;
  if (!c.noms.length) c.noms = [...NOMS_EQUIPES];
  rendreConfigEquipes();
  afficher('equipes');
}

function rendreConfigEquipes() {
  const c = etat.configEquipes;
  const seg = $('#eq-nombre');
  seg.innerHTML = '';
  for (let n = 2; n <= 6; n++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = n;
    b.dataset.nbEquipes = n;
    b.classList.toggle('actif', n === c.nombre);
    seg.appendChild(b);
  }
  const noms = $('#eq-noms');
  noms.innerHTML = '';
  for (let i = 0; i < c.nombre; i++) {
    const l = document.createElement('label');
    l.innerHTML = `<span class="pastille" style="--c:${COULEURS_EQUIPES[i]}"></span><input type="text" maxlength="24" data-eq-nom="${i}" value="${echapper(c.noms[i] || NOMS_EQUIPES[i])}" aria-label="Nom de l'équipe ${i + 1}">`;
    noms.appendChild(l);
  }
  $('#eq-manches').textContent = c.manches;
}

function commencerEquipes() {
  const c = etat.configEquipes;
  $$('[data-eq-nom]').forEach(inp => { c.noms[Number(inp.dataset.eqNom)] = inp.value.trim() || NOMS_EQUIPES[Number(inp.dataset.eqNom)]; });
  etat.partie = {
    equipes: c.noms.slice(0, c.nombre).map(nom => ({ nom, score: 0 })),
    manches: c.manches,
    manche: 1,
    tour: 0,
    paquetId: null,
    termine: false,
  };
  stock.ecrirePartieEquipes(etat.partie);
  etat.mode = 'equipes';
  rendreAccueil();
  afficher('accueil');
  toast(`C'est parti ! ${etat.partie.equipes[0].nom} commence.`);
}

function equipeSuivante() {
  const p = etat.partie;
  const d = etat.dernier;
  if (!p || !d) return;
  p.equipes[p.tour].score += d.score;
  p.paquetId = d.paquet.id;
  p.tour++;
  if (p.tour >= p.equipes.length) { p.tour = 0; p.manche++; }
  if (p.manche > p.manches) {
    p.termine = true;
    stock.ecrirePartieEquipes(p);
    return afficherVainqueur();
  }
  stock.ecrirePartieEquipes(p);
  afficherScores();
}

function classement(p) {
  return p.equipes.map((e, i) => ({ ...e, i })).sort((a, b) => b.score - a.score);
}

function rendreTableau(ol, p, courant = null) {
  ol.innerHTML = '';
  const tri = classement(p);
  tri.forEach((e, rang) => {
    const li = document.createElement('li');
    if (e.score === tri[0].score && e.score > 0) li.classList.add('premier');
    if (courant === e.i) li.classList.add('courant');
    li.innerHTML = `<span class="rang">${rang + 1}</span><span class="pastille" style="width:12px;height:12px;border-radius:50%;background:${COULEURS_EQUIPES[e.i]}"></span><span class="nom">${echapper(e.nom)}</span><span class="pts">${e.score}</span>`;
    ol.appendChild(li);
  });
}

function afficherScores() {
  const p = etat.partie;
  if (!p) return afficher('accueil');
  $('#scores-manche').textContent = p.termine ? 'Partie terminée' : `Manche ${p.manche} sur ${p.manches}`;
  rendreTableau($('#tableau-scores'), p, p.termine ? null : p.tour);
  const prochain = $('#scores-prochain');
  if (!p.termine) {
    prochain.innerHTML = `<small>Au tour de</small><strong>${echapper(p.equipes[p.tour].nom)}</strong>`;
    prochain.hidden = false;
  } else prochain.hidden = true;
  const memePaquet = p.paquetId && paquetParId(p.paquetId);
  $('[data-action="scores-jouer"]').hidden = p.termine || !memePaquet;
  $('[data-action="scores-jouer"]').textContent = memePaquet ? `Jouer : ${memePaquet.emoji} ${memePaquet.nom}` : 'Jouer';
  $('[data-action="scores-changer"]').hidden = p.termine;
  afficher('scores');
}

function afficherVainqueur() {
  const p = etat.partie;
  const tri = classement(p);
  const max = tri[0].score;
  const gagnants = tri.filter(e => e.score === max);
  $('#vainqueur-nom').textContent = gagnants.map(g => g.nom).join(' & ');
  $('.vainqueur-sur').textContent = gagnants.length > 1 ? 'Égalité !' : 'Victoire de';
  $('#vainqueur-score').textContent = `${pluriel(max, 'point')}`;
  rendreTableau($('#vainqueur-tableau'), p);
  afficher('vainqueur');
  sons.victoire();
  lancerConfettis();
}

// Confettis en canvas (désactivés si « réduire les animations » est actif)
let animConfettis = null;
function lancerConfettis() {
  const canvas = $('#confettis');
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.scale(dpr, dpr);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const couleurs = ['#ffd23f', '#ff4d8d', '#3aa0ff', '#16c86e', '#a855f7', '#ff8c14'];
  const parts = Array.from({ length: 160 }, () => ({
    x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * 0.8,
    vx: (Math.random() - 0.5) * 2.5, vy: 2 + Math.random() * 3.5,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.25,
    w: 6 + Math.random() * 7, h: 9 + Math.random() * 9,
    c: couleurs[Math.floor(Math.random() * couleurs.length)],
  }));
  const debut = performance.now();
  cancelAnimationFrame(animConfettis);
  const pas = t => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const recycler = t - debut < 3500;
    let vivants = 0;
    for (const q of parts) {
      q.x += q.vx; q.y += q.vy; q.r += q.vr; q.vx += Math.sin((t + q.h * 99) / 400) * 0.03;
      if (q.y > innerHeight + 20 && recycler) { q.y = -20; q.x = Math.random() * innerWidth; }
      if (q.y < innerHeight + 20) vivants++;
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.rotate(q.r);
      ctx.fillStyle = q.c;
      ctx.fillRect(-q.w / 2, -q.h / 2, q.w, q.h * Math.abs(Math.cos(q.r * 2)));
      ctx.restore();
    }
    if (vivants && ecranCourant === 'vainqueur') animConfettis = requestAnimationFrame(pas);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
  animConfettis = requestAnimationFrame(pas);
}

function arreterEquipes() {
  etat.partie = null;
  stock.ecrirePartieEquipes(null);
  etat.mode = 'libre';
  rendreAccueil();
  afficher('accueil');
}

// ============================================================
// RÉGLAGES
// ============================================================
function ouvrirReglages() {
  const r = etat.reglages;
  rendreSegmentsDuree($('#reg-durees'));
  $('#reg-son').checked = r.son;
  $('#reg-video').checked = r.video && videoPossible();
  $('#reg-video').disabled = !videoPossible();
  $('#reg-inverser').checked = r.inverser;
  $('#reg-seuil').value = r.seuil;
  $('#reg-seuil-val').textContent = r.seuil + '°';
  $('#reg-tactile').checked = r.tactile;
  $('#reg-version').textContent = `${APP_NAME} · version ${APP_VERSION}`;

  const h = stock.lireHistorique();
  const ul = $('#reg-historique');
  ul.innerHTML = h.length ? '' : '<li class="vide">Aucune partie pour le moment.</li>';
  const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  h.slice(0, 30).forEach(e => {
    const li = document.createElement('li');
    let date = '';
    try { date = fmt.format(new Date(e.date)); } catch { date = ''; }
    li.innerHTML = `<div class="h-info"><div class="h-paquet">${echapper(e.emoji || '')} ${echapper(e.paquet)}${e.equipe ? ' · ' + echapper(e.equipe) : ''}</div><div class="h-date">${date}</div></div><div class="h-score">${e.score}</div>`;
    ul.appendChild(li);
  });
  afficher('reglages');
}

function majReglage(cle, valeur) {
  etat.reglages[cle] = valeur;
  stock.ecrireReglages(etat.reglages);
  if (cle === 'son') audio.setSon(valeur);
  if (cle === 'inverser') { flux.inverser = valeur; $('#test-inverser').checked = valeur; $('#reg-inverser').checked = valeur; }
}

async function effacerDonnees() {
  const ok = await modale('Effacer toutes les données ?',
    'Les paquets perso, les réglages, l\'historique et la partie en équipes seront supprimés. Cette action est définitive.',
    [{ id: 'non', label: 'Annuler' }, { id: 'oui', label: 'Tout effacer', style: 'danger' }]);
  if (ok !== 'oui') return;
  stock.effacerTout();
  etat.reglages = stock.lireReglages();
  audio.setSon(etat.reglages.son);
  etat.partie = null;
  etat.mode = 'libre';
  etat.pioches.clear();
  toast('Données effacées');
  ouvrirReglages();
}

// ============================================================
// TEST DES GESTES
// ============================================================
const test = { desabonner: null, detecteur: null, compteurs: { trouve: 0, passe: 0 }, auto: null, verif: null };

function ouvrirTest() {
  test.compteurs = { trouve: 0, passe: 0 };
  $('#test-nb-trouve').textContent = '0';
  $('#test-nb-passe').textContent = '0';
  $('#test-inverser').checked = etat.reglages.inverser;
  $('#test-etat').textContent = capteursExistent() ? 'Touchez « Démarrer le test »' : 'Pas de capteur : utilisez les flèches ↑ ↓';
  $('#test-angle').textContent = '—';
  $('#test-brut').textContent = '';
  $('[data-action="test-demarrer"]').hidden = false;
  const zone = (90 - etat.reglages.seuil) / 180 * 100;
  $('.jauge').style.setProperty('--zone', zone + '%');
  afficher('test');
}

function demarrerTest() {
  audio.debloquer();
  const p = demanderPermission(); // dans le clic (iOS)
  p.then(res => {
    if (res === 'denied') {
      $('#test-etat').textContent = 'Accès refusé';
      return modale('Capteurs refusés', MESSAGE_REFUS);
    }
    if (res === 'granted') stock.ecrireCapteursAutorises(true);
    $('[data-action="test-demarrer"]').hidden = true;
    flux.inverser = etat.reglages.inverser;
    test.detecteur = new DetecteurGestes({
      seuil: etat.reglages.seuil,
      onGeste: type => {
        test.compteurs[type]++;
        $('#test-nb-' + type).textContent = test.compteurs[type];
        type === 'trouve' ? sons.trouve() : sons.passe();
      },
    });
    test.detecteur.actif = true;
    if (test.desabonner) test.desabonner();
    test.desabonner = flux.abonner(majTest);
    clearTimeout(test.verif);
    test.verif = setTimeout(() => {
      if (!flux.recoitDesDonnees()) $('#test-etat').textContent = 'Aucune donnée des capteurs. Sur ordinateur, utilisez ↑ ↓.';
    }, 1500);
  });
}

function majTest(ech) {
  const d = test.detecteur;
  d.traiter(ech.pitch, ech.t);
  const rel = ech.pitch - d.neutre;
  $('#test-angle').textContent = (rel > 0 ? '+' : '') + Math.round(rel) + '°';
  const y = 50 - Math.max(-90, Math.min(90, rel)) / 90 * 50;
  const curseur = $('#test-curseur');
  curseur.style.top = y + '%';
  let texte = 'Neutre', couleur = '#fff';
  if (rel <= -d.seuil) { texte = '⬇️ TROUVÉ'; couleur = 'var(--vert)'; }
  else if (rel >= d.seuil) { texte = '⬆️ PASSE'; couleur = 'var(--orange)'; }
  else if (d.etat === 'declenche') texte = 'Revenez au neutre…';
  $('#test-etat').textContent = texte;
  curseur.style.background = couleur;
  const r = rotationPourGravite(ech);
  $('#test-brut').textContent =
    `x ${ech.brut.x.toFixed(1)}  y ${ech.brut.y.toFixed(1)}  z ${ech.brut.z.toFixed(1)}\n` +
    `neutre ${Math.round(d.neutre)}° · seuil ±${d.seuil}° · convention ${flux.convention > 0 ? 'standard' : 'inversée'}${flux.conventionDetectee ? '' : ' (?)'} · rotation ${r === null ? '—' : r + '°'}`;

  // Détection automatique : téléphone à plat, écran vers le plafond, pendant 2 s
  if (test.auto) {
    test.auto.echantillons.push(ech.brut.z);
    if (performance.now() - test.auto.debut > 2000) {
      const zs = test.auto.echantillons;
      const moy = zs.reduce((s, v) => s + v, 0) / zs.length;
      test.auto = null;
      if (Math.abs(moy) < 8) {
        modale('Détection impossible', 'Posez le téléphone bien à plat sur une table, écran vers le plafond, puis recommencez.');
      } else {
        flux.definirConvention(Math.sign(moy));
        majReglage('inverser', false);
        test.detecteur.neutre = 0;
        toast('Sens détecté ✔ Écran vers le plafond = PASSE');
      }
    }
  }
}

function quitterTest() {
  if (test.desabonner) test.desabonner();
  test.desabonner = null;
  test.auto = null;
  clearTimeout(test.verif);
  ouvrirReglages();
}

// Simulation au clavier dans l'écran de test
function clavierTest(e) {
  if (ecranCourant !== 'test') return;
  const type = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 'trouve'
    : (e.key === 'ArrowUp' || e.key === 'ArrowLeft') ? 'passe' : null;
  if (!type) return;
  e.preventDefault();
  test.compteurs[type]++;
  $('#test-nb-' + type).textContent = test.compteurs[type];
  $('#test-etat').textContent = type === 'trouve' ? '⬇️ TROUVÉ (clavier)' : '⬆️ PASSE (clavier)';
  type === 'trouve' ? sons.trouve() : sons.passe();
}

// ============================================================
// ÉDITEUR DE PAQUETS PERSO
// ============================================================
const editeur = { couleur: COULEURS[0] };

function ouvrirEditeur(id = null) {
  etat.editeurId = id;
  const p = id ? stock.lirePaquetsPerso().find(x => x.id === id) : null;
  $('#editeur-titre').textContent = p ? 'Modifier le paquet' : 'Créer un paquet';
  $('#ed-nom').value = p ? p.nom : '';
  $('#ed-emoji').value = p ? p.emoji : '🃏';
  $('#ed-desc').value = p ? p.description : '';
  $('#ed-mots').value = p ? p.mots.join('\n') : '';
  editeur.couleur = p ? p.couleur : COULEURS[Math.floor(Math.random() * COULEURS.length)];
  $('#ed-erreur').hidden = true;

  const emojis = $('#ed-emojis');
  emojis.innerHTML = '';
  EMOJIS.forEach(em => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = em; b.dataset.emoji = em;
    emojis.appendChild(b);
  });
  const coul = $('#ed-couleurs');
  coul.innerHTML = '';
  COULEURS.forEach(c => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.couleur = c; b.style.setProperty('--c', c);
    b.setAttribute('aria-label', 'Couleur ' + c);
    coul.appendChild(b);
  });
  majApercu();
  afficher('editeur');
}

function motsSaisis() {
  const vus = new Set();
  return $('#ed-mots').value.split('\n').map(m => m.replace(/\s+/g, ' ').trim()).filter(m => {
    const k = m.toLowerCase();
    if (!m || vus.has(k)) return false;
    vus.add(k); return true;
  });
}

function majApercu() {
  $('#editeur-apercu').style.setProperty('--c', editeur.couleur);
  $('#apercu-emoji').textContent = $('#ed-emoji').value.trim() || '🃏';
  $('#apercu-nom').textContent = $('#ed-nom').value.trim() || 'Mon paquet';
  $$('#ed-couleurs button').forEach(b => b.classList.toggle('actif', b.dataset.couleur === editeur.couleur));
  const n = motsSaisis().length;
  const c = $('#ed-compteur');
  c.textContent = `${pluriel(n, 'mot')}${n < MOTS_MIN_PAQUET ? ` (min. ${MOTS_MIN_PAQUET})` : ''}`;
  c.style.color = n < MOTS_MIN_PAQUET ? '#ff8094' : '';
}

function enregistrerEditeur(e) {
  e.preventDefault();
  const brut = {
    id: etat.editeurId || undefined,
    nom: $('#ed-nom').value,
    emoji: $('#ed-emoji').value,
    couleur: editeur.couleur,
    description: $('#ed-desc').value,
    mots: motsSaisis(),
  };
  const v = stock.validerPaquet(brut);
  const err = $('#ed-erreur');
  if (!v.ok) { err.textContent = v.erreur; err.hidden = false; return; }
  const liste = stock.lirePaquetsPerso();
  const i = liste.findIndex(x => x.id === v.paquet.id);
  if (i >= 0) liste[i] = v.paquet; else liste.push(v.paquet);
  if (!stock.ecrirePaquetsPerso(liste)) toast('Attention : stockage indisponible, le paquet sera perdu à la fermeture', 4000);
  else toast(i >= 0 ? 'Paquet modifié ✔' : 'Paquet créé ✔');
  etat.pioches.delete(v.paquet.id);
  rendreAccueil();
  ouvrirPaquet(v.paquet.id);
}

async function supprimerPaquet() {
  const p = etat.paquet;
  if (!p || !p.perso) return;
  const r = await modale('Supprimer ce paquet ?', `« ${p.nom} » sera définitivement supprimé.`,
    [{ id: 'non', label: 'Annuler' }, { id: 'oui', label: 'Supprimer', style: 'danger' }]);
  if (r !== 'oui') return;
  stock.ecrirePaquetsPerso(stock.lirePaquetsPerso().filter(x => x.id !== p.id));
  toast('Paquet supprimé');
  rendreAccueil();
  afficher('accueil');
}

// ---------- Export / import / partage par lien ----------
function paquetPourExport(p) {
  return { nom: p.nom, emoji: p.emoji, couleur: p.couleur, description: p.description || '', mots: p.mots };
}

function nomFichier(p) {
  const base = p.nom.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'paquet';
  return `paquet-${base}.json`;
}

async function exporterPaquet() {
  const p = etat.paquet;
  if (!p) return;
  const json = JSON.stringify({ format: 'sur-le-front', version: 1, paquet: paquetPourExport(p) }, null, 2);
  const fichier = new File([json], nomFichier(p), { type: 'application/json' });
  // iOS : la feuille de partage permet « Enregistrer dans Fichiers »
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try { await navigator.share({ files: [fichier], title: p.nom }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(fichier);
  const a = document.createElement('a');
  a.href = url; a.download = fichier.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('Fichier exporté');
}

function versBase64Url(texte) {
  const octets = new TextEncoder().encode(texte);
  let bin = '';
  for (let i = 0; i < octets.length; i += 0x8000) bin += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function depuisBase64Url(s) {
  let b = s.replace(/-/g, '+').replace(/_/g, '/');
  while (b.length % 4) b += '=';
  const bin = atob(b);
  const octets = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder().decode(octets);
}

function lienPartage(p) {
  const donnees = versBase64Url(JSON.stringify(paquetPourExport(p)));
  return `${location.origin}${location.pathname}#paquet=${donnees}`;
}

async function partagerPaquet() {
  const p = etat.paquet;
  if (!p) return;
  const url = lienPartage(p);
  if (navigator.share) {
    try { await navigator.share({ title: `${APP_NAME} : ${p.nom}`, text: `Mon paquet « ${p.nom} » pour ${APP_NAME}`, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Lien copié dans le presse-papiers');
  } catch {
    modale('Lien du paquet', url);
  }
}

function importerFichier() {
  const input = $('#fichier-import');
  input.value = '';
  input.click();
}

async function surFichierImporte(e) {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  let donnees;
  try { donnees = JSON.parse(await f.text()); }
  catch { return modale('Import impossible', 'Ce fichier n\'est pas un fichier .json valide.'); }
  const candidats = Array.isArray(donnees) ? donnees
    : Array.isArray(donnees.paquets) ? donnees.paquets
      : donnees.paquet ? [donnees.paquet] : [donnees];
  const liste = stock.lirePaquetsPerso();
  const erreurs = [];
  let ajoutes = 0, dernierId = null;
  for (const c of candidats) {
    const v = stock.validerPaquet({ ...c, id: undefined });
    if (!v.ok) { erreurs.push(`${c && c.nom ? c.nom : 'Paquet'} : ${v.erreur}`); continue; }
    liste.push(v.paquet); ajoutes++; dernierId = v.paquet.id;
  }
  if (ajoutes) stock.ecrirePaquetsPerso(liste);
  rendreAccueil();
  if (erreurs.length) await modale(ajoutes ? 'Import partiel' : 'Import impossible', erreurs.join('\n'));
  if (ajoutes) {
    toast(`${pluriel(ajoutes, 'paquet')} importé${ajoutes > 1 ? 's' : ''} ✔`);
    if (ajoutes === 1) ouvrirPaquet(dernierId); else afficher('accueil');
  }
}

// Ouverture d'un lien de partage : #paquet=<base64>
async function verifierLienPartage() {
  const m = location.hash.match(/^#paquet=([A-Za-z0-9_-]+)/);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  let v;
  try { v = stock.validerPaquet(JSON.parse(depuisBase64Url(m[1]))); }
  catch { v = { ok: false, erreur: 'Le lien est incomplet ou abîmé.' }; }
  if (!v.ok) return modale('Lien de paquet invalide', v.erreur);
  const p = v.paquet;
  const choix = await modale(`Importer « ${p.nom} » ?`,
    `${p.emoji} ${pluriel(p.mots.length, 'mot')}${p.description ? '\n' + p.description : ''}`,
    [{ id: 'non', label: 'Ignorer' }, { id: 'oui', label: 'Importer le paquet', style: 'principal' }]);
  if (choix !== 'oui') return;
  const liste = stock.lirePaquetsPerso();
  liste.push(p);
  stock.ecrirePaquetsPerso(liste);
  rendreAccueil();
  toast('Paquet importé ✔');
  ouvrirPaquet(p.id);
}

// ============================================================
// AUTORISATION DES CAPTEURS (1er lancement sur iOS)
// ============================================================
function autoriserCapteurs() {
  audio.debloquer();
  demanderPermission().then(res => {   // appelé dans le clic (obligatoire sur iOS)
    if (res === 'granted' || res === 'unsupported') {
      stock.ecrireCapteursAutorises(true);
      // On écoute brièvement pour détecter le sens des axes (téléphone tenu en portrait)
      const stop = flux.abonner(() => {});
      setTimeout(stop, 2500);
      toast('Capteurs activés ✔');
      afficher('accueil');
    } else {
      const err = $('#erreur-capteurs');
      err.textContent = MESSAGE_REFUS;
      err.hidden = false;
    }
  });
}

// ============================================================
// ÉVÉNEMENTS
// ============================================================
function surClic(e) {
  const cible = e.target.closest('button, [data-action]');
  if (!cible) return;

  // Cartes paquets
  if (cible.dataset.paquet) return ouvrirPaquet(cible.dataset.paquet);
  if (cible.dataset.duree) return changerDuree(Number(cible.dataset.duree));
  if (cible.dataset.mode) {
    const m = cible.dataset.mode;
    if (m === 'equipes' && (!etat.partie || etat.partie.termine)) return ouvrirConfigEquipes();
    etat.mode = m;
    return rendreAccueil();
  }
  if (cible.dataset.index !== undefined && cible.closest('#recap-mots')) return basculerMot(Number(cible.dataset.index));
  if (cible.dataset.emoji) { $('#ed-emoji').value = cible.dataset.emoji; return majApercu(); }
  if (cible.dataset.couleur) { editeur.couleur = cible.dataset.couleur; return majApercu(); }
  if (cible.dataset.nbEquipes) {
    $$('[data-eq-nom]').forEach(inp => { etat.configEquipes.noms[Number(inp.dataset.eqNom)] = inp.value; });
    etat.configEquipes.nombre = Number(cible.dataset.nbEquipes);
    return rendreConfigEquipes();
  }

  const action = cible.dataset.action;
  if (!action) return;
  switch (action) {
    case 'accueil': rendreAccueil(); afficher('accueil'); break;
    case 'reglages': ouvrirReglages(); break;
    case 'creer-paquet': ouvrirEditeur(); break;
    case 'jouer': jouer(); break;
    case 'pause-jeu': etat.manche && etat.manche.pause(); break;
    case 'reprendre': etat.manche && etat.manche.reprendre(); break;
    case 'abandonner': etat.manche && etat.manche.abandonner(); break;
    case 'rejouer': jouer(); break;
    case 'joueur-suivant': afficher('relais'); break;
    case 'changer-paquet': rendreAccueil(); afficher('accueil'); break;
    case 'voir-video': voirVideo(); break;
    case 'retour-recap': $('#lecteur-video').pause(); afficher('recap'); break;
    case 'partager-video': partagerVideo(etat.video).then(r => { if (r === 'telechargement') toast('Vidéo téléchargée'); }); break;
    case 'telecharger-video': if (etat.video) telechargerVideo(etat.video); break;
    case 'modifier-paquet': if (etat.paquet) ouvrirEditeur(etat.paquet.id); break;
    case 'annuler-editeur': etat.editeurId && paquetParId(etat.editeurId) ? ouvrirPaquet(etat.editeurId) : (rendreAccueil(), afficher('accueil')); break;
    case 'supprimer-paquet': supprimerPaquet(); break;
    case 'exporter-paquet': exporterPaquet(); break;
    case 'partager-paquet': partagerPaquet(); break;
    case 'importer-paquet': importerFichier(); break;
    case 'tester-gestes': ouvrirTest(); break;
    case 'test-demarrer': demarrerTest(); break;
    case 'test-neutre':
      if (test.detecteur && flux.dernier) { test.detecteur.neutre = flux.dernier.pitch; toast('Position neutre enregistrée'); }
      else toast('Démarrez d\'abord le test');
      break;
    case 'test-auto':
      if (!test.detecteur) { toast('Démarrez d\'abord le test'); break; }
      test.auto = { debut: performance.now(), echantillons: [] };
      toast('Posez le téléphone à plat, écran vers le plafond…', 2200);
      break;
    case 'quitter-test': quitterTest(); break;
    case 'effacer': effacerDonnees(); break;
    case 'autoriser': autoriserCapteurs(); break;
    case 'sans-capteurs': stock.ecrireCapteursAutorises(true); afficher('accueil'); break;
    // Équipes
    case 'eq-moins': etat.configEquipes.manches = Math.max(1, etat.configEquipes.manches - 1); $('#eq-manches').textContent = etat.configEquipes.manches; break;
    case 'eq-plus': etat.configEquipes.manches = Math.min(10, etat.configEquipes.manches + 1); $('#eq-manches').textContent = etat.configEquipes.manches; break;
    case 'eq-commencer': commencerEquipes(); break;
    case 'annuler-equipes': rendreAccueil(); afficher('accueil'); break;
    case 'equipe-suivante': equipeSuivante(); break;
    case 'voir-scores': afficherScores(); break;
    case 'scores-jouer': {
      const p = paquetParId(etat.partie.paquetId);
      if (p) { etat.paquet = p; jouer(); }
      break;
    }
    case 'scores-changer': rendreAccueil(); afficher('accueil'); break;
    case 'arreter-equipes':
      modale('Arrêter la partie ?', 'Les scores de cette partie en équipes seront perdus.',
        [{ id: 'non', label: 'Continuer la partie' }, { id: 'oui', label: 'Arrêter', style: 'danger' }])
        .then(r => { if (r === 'oui') arreterEquipes(); });
      break;
    case 'eq-rejouer': cancelAnimationFrame(animConfettis); etat.partie = null; stock.ecrirePartieEquipes(null); ouvrirConfigEquipes(); break;
    case 'fin-equipes': cancelAnimationFrame(animConfettis); arreterEquipes(); break;
  }
}

function brancherEvenements() {
  document.addEventListener('click', surClic);

  // Réglages
  $('#reg-son').addEventListener('change', e => majReglage('son', e.target.checked));
  $('#reg-video').addEventListener('change', e => majReglage('video', e.target.checked));
  $('#reg-inverser').addEventListener('change', e => majReglage('inverser', e.target.checked));
  $('#test-inverser').addEventListener('change', e => majReglage('inverser', e.target.checked));
  $('#reg-tactile').addEventListener('change', e => majReglage('tactile', e.target.checked));
  $('#reg-seuil').addEventListener('input', e => {
    const v = Number(e.target.value);
    $('#reg-seuil-val').textContent = v + '°';
    majReglage('seuil', v);
  });
  $('#fiche-video').addEventListener('change', e => majReglage('video', e.target.checked));

  // Éditeur
  ['#ed-nom', '#ed-emoji', '#ed-mots'].forEach(s => $(s).addEventListener('input', majApercu));
  $('#form-editeur').addEventListener('submit', enregistrerEditeur);
  $('#fichier-import').addEventListener('change', surFichierImporte);

  document.addEventListener('keydown', clavierTest);
  window.addEventListener('hashchange', verifierLienPartage);

  // iOS : bloque le zoom par pincement (user-scalable=no est ignoré par Safari depuis iOS 10)
  document.addEventListener('gesturestart', e => e.preventDefault());
  // Bloque le double-tap zoom résiduel
  let dernierToucher = 0;
  document.addEventListener('touchend', e => {
    const t = Date.now();
    if (t - dernierToucher < 300 && !e.target.closest('input, textarea, video')) e.preventDefault();
    dernierToucher = t;
  }, { passive: false });
  // Empêche le défilement élastique pendant le jeu
  $('#ecran-jeu').addEventListener('touchmove', e => e.preventDefault(), { passive: false });
}

// ============================================================
// SERVICE WORKER (hors ligne)
// ============================================================
function enregistrerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (location.protocol !== 'https:' && !local) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service worker :', err));
  });
}

// ============================================================
// DÉMARRAGE
// ============================================================
function initialiser() {
  document.title = APP_NAME;
  $$('[data-nom-app]').forEach(el => { el.textContent = APP_NAME; });
  audio.installerDeblocageAuto();
  audio.setSon(etat.reglages.son);
  brancherEvenements();
  rendreAccueil();

  // iOS 13+ : écran d'autorisation des capteurs au premier lancement
  if (permissionNecessaire() && !stock.lireCapteursAutorises()) afficher('autorisation');
  else afficher('accueil');

  verifierLienPartage();
  enregistrerServiceWorker();
}

initialiser();

// Accès pour le débogage dans la console
window.__surLeFront = { etat, flux };
