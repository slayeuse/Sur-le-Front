// Réglages globaux de l'application.
// Pour renommer l'app : changer APP_NAME ici, puis "name"/"short_name" dans manifest.json
// et le <title> / apple-mobile-web-app-title dans index.html (lus par iOS avant le JS).
export const APP_NAME = 'Sur le Front';
export const APP_VERSION = '0.2.0-test';

// Paramètres de détection des gestes (voir capteurs.js)
export const GESTES = {
  seuilParDefaut: 35,   // degrés par rapport au neutre pour déclencher
  seuilReArmement: 15,  // retour sous ce seuil = position neutre (hystérésis)
  antiRebondMs: 400,    // délai minimal entre deux gestes
  lissage: 5,           // moyenne glissante sur N échantillons
};

export const DUREES = [30, 60, 90, 120];
export const MOTS_MIN_PAQUET = 10;
