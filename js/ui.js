// Interface : navigation entre écrans, accueil, fiches, récap, réglages, éditeur, équipes.
// Point d'entrée de l'application (chargé par index.html).

import { APP_NAME, APP_VERSION, DUREES, MOTS_MIN_PAQUET } from './config.js';
import { DECKS, GROUPES, MELANGE_ID, construireMelange } from './decks.js';
import * as stock from './stockage.js';
import * as audio from './audio.js';
import { sons } from './audio.js';
import * as eveil from './eveil.js';
import {
  flux, DetecteurGestes, permissionNecessaire, demanderPermission, capteursExistent,
  MESSAGE_REFUS, rotationPourGravite,
} from './capteurs.js';
import { Manche, Pioche, couleurTexte, infosEcran } from './jeu.js';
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
  filtre: 'tout',         // catégorie affichée sur l'accueil
  configEquipes: { nombre: 2, noms: [], manches: 3 },
  retourAutorisation: 'accueil',
};
if (etat.partie && !etat.partie.termine) etat.mode = 'equipes';

// Palette : couleurs vives et plates, toutes lisibles avec du texte noir
const PALETTE = ['#f4e83c', '#2ec66b', '#f47b3f', '#6f7ef3', '#f48dba', '#ee5d5b', '#9ecbf3', '#c3e85a', '#c7a2f5', '#63d9c6'];
const NOMS_EQUIPES = ['Les Lions', 'Les Requins', 'Les Aigles', 'Les Loups', 'Les Pandas', 'Les Dragons'];
const COULEURS_EQUIPES = ['#f4e83c', '#9ecbf3', '#f48dba', '#2ec66b', '#c7a2f5', '#f47b3f'];
const EMOJIS = ['🎬', '🎵', '⚽', '🍔', '🐶', '🌍', '🦸', '🎮', '📺', '🏰', '🚗', '🎨', '🎄', '👑', '🤖', '🧙', '🏝️', '😂'];
const COULEURS = PALETTE;
const couleurPalette = i => PALETTE[i % PALETTE.length];

// Pilule colorée (liste façon « habitudes ») : nom à gauche, info à droite
function pilule({ nom, info = '', sousInfo = '', couleur = PALETTE[0], balise = 'button', classe = '', data = {} }) {
  const el = document.createElement(balise);
  el.className = 'pilule ' + classe;
  if (balise === 'button') el.type = 'button';
  el.style.setProperty('--c', couleur);
  el.style.setProperty('--ct', couleurTexte(couleur));
  Object.entries(data).forEach(([k, v]) => { el.dataset[k] = v; });
  el.innerHTML = `<span class="pilule-nom">${echapper(nom)}</span><span class="pilule-info">${echapper(info)}${sousInfo ? `<small>${echapper(sousInfo)}</small>` : ''}</span>`;
  return el;
}

// Collage de pilules inclinées (écran d'accueil iOS, relais, vainqueur)
function collage(conteneur, bouts) {
  conteneur.innerHTML = '';
  bouts.forEach((b, i) => {
    const d = document.createElement('div');
    d.className = 'bout';
    d.textContent = b.t;
    d.style.cssText = `--x:${b.x};--y:${b.y};--r:${b.r}deg;--c:${b.c};--d:${(i * 0.07).toFixed(2)}s;` +
      (b.h ? `--h:${b.h}px;` : '') + (b.ts ? `--t:${b.ts}px;` : '');
    d.style.color = couleurTexte(b.c);
    conteneur.appendChild(d);
  });
}

const COLLAGE_ACCUEIL = [
  { t: 'Trouvé', c: '#2ec66b', x: '24%', y: '13%', r: -28 },
  { t: 'Tour Eiffel', c: '#f47b3f', x: '80%', y: '12%', r: 62 },
  { t: 'Mime', c: '#9ecbf3', x: '90%', y: '44%', r: -10 },
  { t: 'Pizza', c: '#ee5d5b', x: '50%', y: '40%', r: 64, h: 110, ts: 40 },
  { t: 'Passe', c: '#f48dba', x: '14%', y: '52%', r: 34 },
  { t: 'Chante', c: '#6f7ef3', x: '76%', y: '74%', r: -52 },
  { t: 'Accent', c: '#c3e85a', x: '8%', y: '86%', r: 18 },
  { t: 'Devine !', c: '#f4e83c', x: '44%', y: '84%', r: -16, h: 112, ts: 42 },
];
const COLLAGE_RELAIS = [
  { t: 'À toi', c: '#f4e83c', x: '30%', y: '34%', r: -14, h: 104, ts: 42 },
  { t: 'Sur le front', c: '#9ecbf3', x: '64%', y: '66%', r: 12 },
  { t: 'Prêt ?', c: '#f48dba', x: '84%', y: '26%', r: 58 },
];

// ---------- Utilitaires d'interface ----------
// Écrans « racines » : ceux de la barre d'onglets du bas
const RACINES = ['accueil', 'mes-paquets', 'parties', 'reglages'];
let ecranCourant = null;
let derniereRacine = 'accueil';

function afficher(id, { garderFeuille = false } = {}) {
  if (!garderFeuille) fermerFeuille(true);
  const precedent = ecranCourant;
  $$('.ecran').forEach(e => { e.hidden = e.id !== 'ecran-' + id; });
  const ecran = $('#ecran-' + id);
  if (ecran) {
    ecran.scrollTop = 0;
    // Transition : fondu entre onglets, glissement depuis la droite sinon
    ecran.classList.remove('pousse', 'fondu');
    if (precedent && precedent !== id && id !== 'jeu') {
      void ecran.offsetWidth;
      ecran.classList.add(RACINES.includes(id) && RACINES.includes(precedent) ? 'fondu' : 'pousse');
    }
  }
  ecranCourant = id;
  if (RACINES.includes(id)) derniereRacine = id;
  const barre = $('#barre-onglets');
  barre.classList.toggle('cachee', !RACINES.includes(id));
  $$('#barre-onglets [data-onglet]').forEach(b => {
    const actif = b.dataset.onglet === id;
    b.classList.toggle('actif', actif);
    if (actif) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}

function allerOnglet(id) {
  if (id === 'accueil') rendreAccueil();
  if (id === 'mes-paquets') rendreMesPaquets();
  if (id === 'parties') rendreParties();
  if (id === 'reglages') return ouvrirReglages();
  afficher(id);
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

// « Mélange » n'existe qu'à partir de 2 paquets classiques (hors Tabou express)
function melangeDisponible() {
  return tousLesPaquets().filter(p => !p.tabou).length >= 2;
}

function paquetParId(id) {
  if (id === MELANGE_ID) return melangeDisponible() ? construireMelange(tousLesPaquets()) : null;
  return tousLesPaquets().find(p => p.id === id) || null;
}

function nomGroupe(id) {
  const g = GROUPES.find(x => x.id === id);
  return g ? g.nom : 'Autres';
}

function piochePour(paquet) {
  // On recrée la pioche si le paquet a changé (modification d'un paquet perso)
  const cle = paquet.id;
  let p = etat.pioches.get(cle);
  if (!p || p.mots.length !== paquet.mots.length) {
    p = new Pioche(paquet);
    etat.pioches.set(cle, p);
  }
  p.remelanger(); // nouveau mélange à chaque manche
  return p;
}

// ============================================================
// ACCUEIL
// ============================================================
function rendreAccueil() {
  $$('.onglet').forEach(b => b.classList.toggle('actif', b.dataset.mode === etat.mode));

  const bandeau = $('#bandeau-equipes');
  const p = etat.partie;
  if (etat.mode === 'equipes' && p && !p.termine) {
    const eq = p.equipes[p.tour];
    bandeau.innerHTML = `<p>Manche ${p.manche}/${p.manches} · au tour de<strong>${echapper(eq.nom)}</strong></p>
      <button class="btn blanc" data-action="voir-scores">Scores</button>`;
    bandeau.hidden = false;
  } else {
    bandeau.hidden = true;
  }

  rendrePuces();
  rendreSections();

  const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const ios = /iP(hone|od|ad)/.test(navigator.userAgent);
  $('#pied-accueil').innerHTML = `${echapper(APP_NAME)} · v${APP_VERSION}` +
    (ios && !standalone ? '<br>Partager › « Sur l\'écran d\'accueil » pour jouer en plein écran.' : '');
}

// Puces de catégories (Tout, Écrans, Musique…, Tabou)
function rendrePuces() {
  const zone = $('#puces');
  zone.innerHTML = '';
  const liste = [{ id: 'tout', nom: 'Tout' }, ...GROUPES.map(g => ({ id: g.id, nom: g.tabou ? 'Tabou' : g.nom }))];
  if (stock.lirePaquetsPerso().length) liste.push({ id: 'perso', nom: 'Mes paquets' });
  for (const g of liste) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = g.nom;
    b.dataset.filtre = g.id;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(g.id === etat.filtre));
    b.classList.toggle('actif', g.id === etat.filtre);
    zone.appendChild(b);
  }
}

function sectionPaquets(titre, paquets, compteur = true) {
  const frag = document.createDocumentFragment();
  const tete = document.createElement('div');
  tete.className = 'section-tete';
  tete.innerHTML = `<h2>${echapper(titre)}</h2>${compteur ? `<span>${pluriel(paquets.length, 'paquet')}</span>` : ''}`;
  frag.appendChild(tete);
  const liste = document.createElement('div');
  liste.className = 'liste-pilules';
  paquets.forEach(pq => liste.appendChild(pilulePaquet(pq)));
  frag.appendChild(liste);
  return frag;
}

let rangCascade = 0;
function pilulePaquet(pq) {
  const el = pilule({
    nom: pq.nom, info: String(pq.mots.length), couleur: pq.couleur,
    classe: 'anim' + (pq.special ? ' melange' : ''), data: { paquet: pq.id },
  });
  el.style.setProperty('--i', rangCascade++);
  if (pq.tabou) el.querySelector('.pilule-info').insertAdjacentHTML('afterbegin', '<span class="badge-tabou">Tabou</span>');
  return el;
}

function rendreSections() {
  const zone = $('#sections-accueil');
  zone.innerHTML = '';
  rangCascade = 0;
  const f = etat.filtre;
  const tous = tousLesPaquets();
  const integres = tous.filter(p => !p.perso);
  const perso = tous.filter(p => p.perso);
  $('#carte-tabou').hidden = f !== 'tout';

  if (f === 'tout') {
    if (melangeDisponible()) {
      const m = construireMelange(tous);
      const liste = document.createElement('div');
      liste.className = 'liste-pilules';
      liste.style.marginTop = '14px';
      liste.appendChild(pilulePaquet({ ...m, nom: 'Mélange' }));
      zone.appendChild(liste);
    }
    for (const g of GROUPES.filter(x => !x.tabou)) {
      const ps = integres.filter(p => p.groupe === g.id);
      if (ps.length) zone.appendChild(sectionPaquets(g.nom, ps));
    }
    const autres = integres.filter(p => !p.tabou && !GROUPES.some(g => g.id === p.groupe));
    if (autres.length) zone.appendChild(sectionPaquets('Autres', autres));
    if (perso.length) zone.appendChild(sectionPaquets('Mes paquets', perso));
  } else if (f === 'perso') {
    zone.appendChild(sectionPaquets('Mes paquets', perso));
  } else {
    const g = GROUPES.find(x => x.id === f);
    const ps = integres.filter(p => p.groupe === f);
    if (g && ps.length) zone.appendChild(sectionPaquets(g.nom, ps));
    if (g && g.tabou) {
      const n = document.createElement('p');
      n.className = 'note';
      n.textContent = 'Les autres voient le mot et 3 mots interdits : ils doivent te le faire deviner sans les dire.';
      zone.insertBefore(n, zone.children[1] || null);
    }
  }
}

function choisirFiltre(id) {
  if (etat.filtre === id) return;
  etat.filtre = id;
  rendrePuces();
  rendreSections();
  const puce = $(`#puces [data-filtre="${id}"]`);
  if (puce) puce.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  // Remonte juste sous le titre pour voir le début de la liste
  const ecran = $('#ecran-accueil');
  const haut = $('#puces').offsetTop - 12;
  if (ecran.scrollTop > haut) ecran.scrollTo({ top: haut, behavior: 'smooth' });
}

// ============================================================
// MES PAQUETS / PARTIES
// ============================================================
function rendreMesPaquets() {
  const perso = stock.lirePaquetsPerso();
  const liste = $('#liste-perso');
  liste.innerHTML = '';
  rangCascade = 0;
  perso.forEach(p => liste.appendChild(pilulePaquet(p)));
  $('#mes-paquets-vide').textContent = perso.length
    ? 'Touche un paquet pour le jouer, le modifier ou le partager.'
    : 'Crée tes propres paquets (10 mots minimum), puis partage-les par lien ou en fichier.';
}

function rendreParties() {
  const zone = $('#parties-equipes');
  const p = etat.partie;
  if (p && !p.termine) {
    zone.innerHTML = `<div class="carte-equipes"><p>Partie en équipes · manche ${p.manche}/${p.manches}</p>
      <strong>Au tour de ${echapper(p.equipes[p.tour].nom)}</strong>
      <button class="btn blanc" data-action="voir-scores">Voir les scores</button></div>`;
  } else {
    zone.innerHTML = `<div class="carte-equipes"><p>Entre amis</p><strong>Jouer en équipes</strong>
      <button class="btn blanc" data-action="nouvelle-partie-equipes">Créer une partie</button></div>`;
  }
  const h = stock.lireHistorique();
  const ul = $('#reg-historique');
  ul.innerHTML = h.length ? '' : '<li class="vide note">Aucune partie pour le moment.</li>';
  const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  h.slice(0, 40).forEach((e, k) => {
    let date = '';
    try { date = fmt.format(new Date(e.date)); } catch { date = ''; }
    const li = pilule({
      nom: e.equipe ? `${e.equipe} · ${e.paquet}` : e.paquet,
      info: String(e.score), sousInfo: date, couleur: couleurPalette(k), balise: 'li', classe: 'anim',
    });
    li.style.setProperty('--i', k);
    ul.appendChild(li);
  });
}

// ============================================================
// FICHE PAQUET
// ============================================================
function ouvrirPaquet(id) {
  const p = paquetParId(id);
  if (!p) { toast('Paquet introuvable'); return rendreAccueil(); }
  etat.paquet = p;
  // La feuille s'ouvre par-dessus l'écran racine (accueil ou mes paquets)
  if (!RACINES.includes(ecranCourant)) {
    const racine = p.perso && ecranCourant !== 'accueil' ? 'mes-paquets' : derniereRacine;
    allerOnglet(racine);
  }
  const hero = $('#fiche-nom');
  hero.style.setProperty('--c', p.couleur);
  hero.style.setProperty('--ct', couleurTexte(p.couleur));
  hero.textContent = p.nom;
  // Réduit la taille si le nom est long
  hero.style.fontSize = p.nom.length > 18 ? '30px' : p.nom.length > 12 ? '36px' : '';
  $('#fiche-nb').textContent = `${p.emoji} ${pluriel(p.mots.length, 'mot')}`;
  $('#fiche-groupe').textContent = p.special ? 'Au hasard' : p.perso ? 'Mon paquet' : p.tabou ? 'Tabou express' : nomGroupe(p.groupe);
  $('#fiche-desc').textContent = p.description || '';
  $('#fiche-desc').hidden = !p.description;

  const tour = $('#fiche-tour');
  if (etat.mode === 'equipes' && etat.partie && !etat.partie.termine) {
    const pt = etat.partie;
    tour.textContent = `Au tour de ${pt.equipes[pt.tour].nom} · manche ${pt.manche}/${pt.manches}`;
    tour.hidden = false;
  } else tour.hidden = true;

  rendreSegmentsDuree($('#fiche-durees'));
  const v = $('#fiche-video');
  const possible = videoPossible();
  v.checked = possible && etat.reglages.video;
  v.disabled = !possible;
  $('#fiche-note-video').hidden = possible;

  $('#actions-perso').hidden = !p.perso;
  ouvrirFeuille();
}

// ---------- Feuille : ouverture, fermeture, glisser vers le bas ----------
let minuteurFeuille = null;
function ouvrirFeuille() {
  const fond = $('#feuille-paquet');
  clearTimeout(minuteurFeuille);
  fond.classList.remove('glisse');
  fond.style.removeProperty('--tirer');
  fond.querySelector('.feuille').scrollTop = 0;
  fond.hidden = false;
  void fond.offsetWidth; // relance l'animation
  fond.classList.remove('ouverte');
  requestAnimationFrame(() => fond.classList.add('ouverte'));
  $('#barre-onglets').classList.add('cachee');
}

function fermerFeuille(immediat = false) {
  const fond = $('#feuille-paquet');
  if (!fond || fond.hidden) return;
  fond.classList.remove('ouverte', 'glisse');
  fond.style.removeProperty('--tirer');
  clearTimeout(minuteurFeuille);
  const fin = () => { fond.hidden = true; };
  if (immediat) fin(); else minuteurFeuille = setTimeout(fin, 380);
  if (RACINES.includes(ecranCourant)) $('#barre-onglets').classList.remove('cachee');
}

function brancherGlisserFeuille() {
  const fond = $('#feuille-paquet');
  const feuille = fond.querySelector('.feuille');
  let y0 = null, dy = 0;
  feuille.addEventListener('touchstart', e => {
    if (feuille.scrollTop > 0 || e.target.closest('input, button.btn, .onglets')) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  feuille.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    if (dy > 4) {
      fond.classList.add('glisse');
      fond.style.setProperty('--tirer', dy + 'px');
      if (e.cancelable) e.preventDefault();
    }
  }, { passive: false });
  feuille.addEventListener('touchend', () => {
    if (y0 === null) return;
    y0 = null;
    fond.classList.remove('glisse');
    if (dy > 110) fermerFeuille();
    else fond.style.removeProperty('--tirer');
  });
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

  afficher('jeu'); // ferme aussi la feuille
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
  etat.dernier = { resultats, paquet, historiqueId, score, equipe, enEquipes, cascade: true };
  rendreRecap();
  etat.dernier.cascade = false;
  compterScore(score);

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
  $('#recap-sur').textContent = d.enEquipes ? `${d.equipe} · ${d.paquet.nom}` : d.paquet.nom;
  $('#recap-score').textContent = d.score;
  $('#recap-label').textContent = d.score > 1 ? 'mots trouvés' : 'mot trouvé';
  const liste = $('#recap-mots');
  liste.innerHTML = '';
  if (!d.resultats.length) {
    liste.innerHTML = '<li class="vide">Aucun mot joué.</li>';
  }
  let n = 0;
  d.resultats.forEach((r, i) => {
    const li = document.createElement('li');
    const trouve = r.statut === 'trouve';
    const b = pilule({
      nom: r.mot,
      info: trouve ? 'trouvé' : (r.fin ? 'fin du temps' : 'passé'),
      couleur: trouve ? couleurPalette(n++) : '#1c1c1e',
      classe: trouve ? '' : 'barree',
      data: { index: i },
    });
    b.setAttribute('aria-label', `${r.mot} : ${trouve ? 'trouvé' : 'passé'}. Toucher pour corriger.`);
    if (d.cascade) { b.classList.add('anim'); b.style.setProperty('--i', i); }
    li.appendChild(b);
    liste.appendChild(li);
  });
  stock.majHistorique(d.historiqueId, { score: d.score });

  $('[data-action="equipe-suivante"]').hidden = !d.enEquipes;
  $('[data-action="rejouer"]').hidden = d.enEquipes;
  $('[data-action="joueur-suivant"]').hidden = d.enEquipes;
  $('[data-action="changer-paquet"]').hidden = d.enEquipes;
}

// Le score défile de 0 jusqu'au résultat
function compterScore(fin) {
  const el = $('#recap-score');
  el.classList.remove('compte'); void el.offsetWidth; el.classList.add('compte');
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || fin < 2) { el.textContent = fin; return; }
  const debut = performance.now(), duree = Math.min(900, 120 + fin * 60);
  const pas = t => {
    const k = Math.min(1, (t - debut) / duree);
    el.textContent = Math.round(fin * (1 - Math.pow(1 - k, 3)));
    if (k < 1 && ecranCourant === 'recap') requestAnimationFrame(pas);
    else el.textContent = etat.dernier ? etat.dernier.score : fin;
  };
  requestAnimationFrame(pas);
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
  noms.className = 'noms-equipes';
  noms.innerHTML = '';
  for (let i = 0; i < c.nombre; i++) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="text" maxlength="24" data-eq-nom="${i}" style="--c:${COULEURS_EQUIPES[i]}" value="${echapper(c.noms[i] || NOMS_EQUIPES[i])}" aria-label="Nom de l'équipe ${i + 1}">`;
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
  tri.forEach(e => {
    const li = pilule({
      nom: e.nom, info: String(e.score), sousInfo: e.score > 1 ? 'points' : 'point',
      couleur: COULEURS_EQUIPES[e.i], balise: 'li', classe: courant === e.i ? 'courant' : '',
    });
    ol.appendChild(li);
  });
}

function afficherScores() {
  const p = etat.partie;
  if (!p) return afficher('accueil');
  $('#scores-manche').textContent = p.termine ? 'Partie terminée' : `Manche ${p.manche} / ${p.manches}`;
  rendreTableau($('#tableau-scores'), p, p.termine ? null : p.tour);
  const prochain = $('#scores-prochain');
  if (!p.termine) {
    prochain.innerHTML = `<small>Au tour de</small><strong>${echapper(p.equipes[p.tour].nom)}</strong>`;
    prochain.hidden = false;
  } else prochain.hidden = true;
  const memePaquet = p.paquetId && paquetParId(p.paquetId);
  $('[data-action="scores-jouer"]').hidden = p.termine || !memePaquet;
  $('[data-action="scores-jouer"]').textContent = memePaquet ? `Jouer · ${memePaquet.nom}` : 'Jouer';
  $('[data-action="scores-changer"]').hidden = p.termine;
  afficher('scores');
}

function afficherVainqueur() {
  const p = etat.partie;
  const tri = classement(p);
  const max = tri[0].score;
  const gagnants = tri.filter(e => e.score === max);
  $('#vainqueur-nom').textContent = gagnants.map(g => g.nom).join(' & ');
  $('.vainqueur-sur').textContent = gagnants.length > 1 ? 'Égalité' : 'Victoire';
  $('#vainqueur-score').textContent = `${pluriel(max, 'point')}`;
  // Collage : grosse pilule « Bravo » + les couleurs des équipes autour
  const coins = [['14%', '16%', 32], ['88%', '20%', -38], ['10%', '86%', -20], ['90%', '84%', 24], ['50%', '6%', 8]];
  const bouts = tri.slice(1, 6).map((e, k) => ({
    t: e.nom, c: COULEURS_EQUIPES[e.i], x: coins[k][0], y: coins[k][1], r: coins[k][2], h: 64, ts: 24,
  }));
  bouts.push({ t: 'Bravo !', c: COULEURS_EQUIPES[tri[0].i], x: '50%', y: '52%', r: -8, h: 120, ts: 50 });
  collage($('#collage-vainqueur'), bouts);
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
  const couleurs = PALETTE;
  const parts = Array.from({ length: 160 }, () => ({
    x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * 0.8,
    vx: (Math.random() - 0.5) * 2.5, vy: 2 + Math.random() * 3.5,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.25,
    w: 7 + Math.random() * 5, h: 18 + Math.random() * 16,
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
      // Petites pilules (capsules) en guise de confettis
      const h = Math.max(q.w, q.h * Math.abs(Math.cos(q.r * 2))), w = q.w, rr = w / 2;
      ctx.beginPath();
      ctx.moveTo(-w / 2, -h / 2 + rr);
      ctx.arc(0, -h / 2 + rr, rr, Math.PI, 0);
      ctx.lineTo(w / 2, h / 2 - rr);
      ctx.arc(0, h / 2 - rr, rr, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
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
  $('#reg-diag').textContent = infosEcran();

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
  $('#ed-nom').value = p ? p.nom : '';
  $('#ed-emoji').value = p ? p.emoji : '🃏';
  $('#ed-desc').value = p ? p.description : '';
  $('#ed-mots').value = p ? p.mots.join('\n') : '';
  editeur.couleur = p ? p.couleur : COULEURS[Math.floor(Math.random() * COULEURS.length)];
  $('#editeur-titre').textContent = p ? 'Modifier' : 'Nouveau paquet';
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
  const ap = $('#editeur-apercu');
  ap.style.setProperty('--c', editeur.couleur);
  ap.style.setProperty('--ct', couleurTexte(editeur.couleur));
  $('#apercu-nom').textContent = $('#ed-nom').value.trim() || 'Mon paquet';
  $$('#ed-couleurs button').forEach(b => b.classList.toggle('actif', b.dataset.couleur === editeur.couleur));
  const n = motsSaisis().length;
  const c = $('#ed-compteur');
  c.textContent = `${pluriel(n, 'mot')}${n < MOTS_MIN_PAQUET ? ` / ${MOTS_MIN_PAQUET}` : ''}`;
  c.classList.toggle('insuffisant', n < MOTS_MIN_PAQUET);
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
  allerOnglet(derniereRacine);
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
    if (ajoutes === 1) ouvrirPaquet(dernierId); else allerOnglet('mes-paquets');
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

  // Cartes paquets, catégories, onglets
  if (cible.dataset.paquet) return ouvrirPaquet(cible.dataset.paquet);
  if (cible.dataset.filtre) return choisirFiltre(cible.dataset.filtre);
  if (cible.dataset.onglet) return allerOnglet(cible.dataset.onglet);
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
    case 'accueil': allerOnglet('accueil'); break;
    case 'reglages': ouvrirReglages(); break;
    case 'fermer-feuille': fermerFeuille(); break;
    case 'nouvelle-partie-equipes': ouvrirConfigEquipes(); break;
    case 'creer-paquet': ouvrirEditeur(); break;
    case 'jouer': jouer(); break;
    case 'pause-jeu': etat.manche && etat.manche.pause(); break;
    case 'retourner-ecran': if (etat.manche) { etat.manche.retournerEcran(); toast('Écran retourné'); } break;
    case 'test-retourner': flux.retournerConvention(); if (test.detecteur) test.detecteur.neutre = -test.detecteur.neutre; toast('Sens inversé'); break;
    case 'reprendre': etat.manche && etat.manche.reprendre(); break;
    case 'abandonner': etat.manche && etat.manche.abandonner(); break;
    case 'rejouer': jouer(); break;
    case 'joueur-suivant': collage($('#collage-relais'), COLLAGE_RELAIS); afficher('relais'); break;
    case 'changer-paquet': allerOnglet('accueil'); break;
    case 'voir-video': voirVideo(); break;
    case 'retour-recap': $('#lecteur-video').pause(); afficher('recap'); break;
    case 'partager-video': partagerVideo(etat.video).then(r => { if (r === 'telechargement') toast('Vidéo téléchargée'); }); break;
    case 'telecharger-video': if (etat.video) telechargerVideo(etat.video); break;
    case 'modifier-paquet': if (etat.paquet) ouvrirEditeur(etat.paquet.id); break;
    case 'annuler-editeur': etat.editeurId && paquetParId(etat.editeurId) ? ouvrirPaquet(etat.editeurId) : allerOnglet(derniereRacine); break;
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
  brancherGlisserFeuille();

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
  if (permissionNecessaire() && !stock.lireCapteursAutorises()) {
    collage($('#collage-autorisation'), COLLAGE_ACCUEIL);
    afficher('autorisation');
  }
  else afficher('accueil');

  verifierLienPartage();
  enregistrerServiceWorker();
}

initialiser();

// Accès pour le débogage dans la console
window.__surLeFront = { etat, flux };
