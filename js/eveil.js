// Garder l'écran allumé pendant une partie.
// 1) Screen Wake Lock API (Safari iOS 16.4+). Attention : dans une app ajoutée à l'écran
//    d'accueil, le verrou ne fonctionnait pas avant iOS 18.4 (la promesse réussit mais
//    l'écran s'éteint quand même).
// 2) Repli « NoSleep » : une petite vidéo muette, invisible, en boucle. iOS n'éteint pas
//    l'écran tant qu'une vidéo est en lecture. Elle doit être lancée pendant un geste
//    utilisateur (clic sur « Jouer »). Sur iOS on combine les deux par sécurité.

const estIOS = /iP(hone|od|ad)/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let verrou = null;
let actif = false;
let video = null;

function creerVideo() {
  if (video) return video;
  video = document.createElement('video');
  video.setAttribute('playsinline', '');      // iOS : pas de lecteur plein écran
  video.setAttribute('webkit-playsinline', '');
  video.setAttribute('muted', '');
  video.muted = true;
  video.loop = true;
  video.preload = 'auto';
  video.src = 'media/veille.mp4';
  // Invisible mais présente dans la page (iOS ne lit pas une vidéo en display:none)
  Object.assign(video.style, {
    position: 'fixed', left: '0', top: '0', width: '2px', height: '2px',
    opacity: '0.01', pointerEvents: 'none', zIndex: '-1',
  });
  document.body.appendChild(video);
  return video;
}

async function demanderVerrou() {
  if (!('wakeLock' in navigator) || document.hidden) return false;
  try {
    verrou = await navigator.wakeLock.request('screen');
    verrou.addEventListener('release', () => { verrou = null; });
    return true;
  } catch {
    verrou = null;
    return false;
  }
}

// À appeler DANS le gestionnaire du clic « Jouer » (synchrone pour la vidéo).
export function activer() {
  actif = true;
  const pasDeWakeLock = !('wakeLock' in navigator);
  if (estIOS || pasDeWakeLock) {
    const v = creerVideo();
    v.play().catch(() => {});
  }
  demanderVerrou().then(ok => {
    // Hors iOS, si le verrou échoue, on tente la vidéo (muette : lecture auto autorisée)
    if (!ok && !estIOS && actif) creerVideo().play().catch(() => {});
  });
}

export function desactiver() {
  actif = false;
  if (verrou) { verrou.release().catch(() => {}); verrou = null; }
  if (video) video.pause();
}

// Le verrou est libéré automatiquement quand la page passe en arrière-plan :
// on le redemande au retour au premier plan.
document.addEventListener('visibilitychange', () => {
  if (!actif || document.hidden) return;
  demanderVerrou();
  if (video && (estIOS || !verrou)) video.play().catch(() => {});
});

export function etat() {
  return { actif, verrou: !!verrou, video: !!(video && !video.paused) };
}
