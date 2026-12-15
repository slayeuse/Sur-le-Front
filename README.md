# Sur le Front

Jeu de devinettes « mot sur le front » en PWA, pour iPhone (Safari puis écran d'accueil).
HTML/CSS/JS vanilla, aucun backend, aucune dépendance, aucune étape de build.

32 paquets intégrés, rangés en catégories sur l'accueil :

- **Écrans** : Films cultes, Répliques de films, Séries, Dessins animés, Anime, Émissions télé, Méchants iconiques
- **Musique** : Chanteurs internationaux, Artistes pop, Chansons pop
- **Célébrités** : Personnalités connues, Personnalités françaises, Icônes et légendes, Influenceurs français
- **Pop et délire** : Mèmes, Red flags, Super-pouvoirs nuls, Pop culture, Vibes 90s/00s, Jeux vidéo
- **Monde** : Nourriture, Pays et villes, Monuments, Animaux, Marques
- **À mimer** : Mimes à faire, Objets du quotidien, Expressions françaises
- **Tabou express** : Nourriture, Objets du quotidien, Monuments, Films et séries. Sous chaque mot s'affichent
  3 mots interdits, que les autres ne doivent pas dire pour le faire deviner.

Le paquet « Mélange » pioche dans tous les paquets classiques et les paquets perso (pas dans le Tabou express).
Les mots sont remélangés avant chaque manche, et aucun mot ne revient tant que le paquet n'a pas été
entièrement joué (pendant la même session).

L'app a une barre d'onglets en bas (Jouer, Mes paquets, Parties, Réglages). La fiche d'un paquet monte
du bas de l'écran ; on la ferme avec la croix, en touchant le fond, ou en la faisant glisser vers le bas.

## Nouveautés de la v1.2

- **Tuto** au premier lancement (3 écrans), à revoir depuis les réglages.
- **La roue** : des pilules qui défilent et ralentissent pour tirer le paquet au hasard (accueil et scores d'équipe).
- **Variantes** dans la fiche d'un paquet : Classique, Survie (passer = −5 s), Sprint final (×2 sur les 10 dernières secondes), Mime (sans parler).
- **Buzz** en Tabou express : les autres touchent « Buzz ! » si un mot interdit est dit (−1 point).
- **Musique de tension** générée, qui accélère sur les 10 dernières secondes (réglage on/off).
- **Récap** : image à partager (format story), nouveau record, bouton pour ne plus revoir un mot, ajout d'un mot à un paquet perso (ou mis de côté).
- **Parties** : manches jouées, mots trouvés, records par paquet, mots qui résistent, équipe la plus forte.
- **Mots déjà vus mémorisés** d'une soirée à l'autre (réglage + réinitialisation).

## Arborescence

```
sur-le-front/
├── index.html              Tous les écrans (accueil, fiche, jeu, récap, vidéo, réglages, test, éditeur, équipes)
├── manifest.json           Manifeste PWA (standalone, icônes 192/512)
├── sw.js                   Service worker : cache de tous les fichiers (jeu hors ligne)
├── vercel.json             En-têtes HTTP (service worker, manifeste, autorisations capteurs/caméra)
├── css/
│   └── style.css
├── js/
│   ├── config.js           Nom de l'app (APP_NAME), version, seuils des gestes
│   ├── decks.js            Paquets intégrés + paquet « Mélange »
│   ├── stockage.js         localStorage (try/catch) : réglages, paquets perso, historique, équipes
│   ├── audio.js            Sons générés (Web Audio) + déblocage iOS
│   ├── capteurs.js         Autorisation iOS, calcul du tangage, détecteur de gestes, rotation
│   ├── eveil.js            Garder l'écran allumé (Wake Lock + repli vidéo « NoSleep »)
│   ├── jeu.js              Moteur d'une manche (compte à rebours, chrono, gestes, pioche)
│   ├── video.js            Enregistrement caméra avant + surimpressions (canvas + MediaRecorder)
│   └── ui.js               Point d'entrée : navigation, écrans, équipes, éditeur, import/export
├── icons/
│   ├── icon-192.png, icon-512.png, icon-maskable-512.png
│   ├── apple-touch-icon.png (180×180)
│   └── favicon.svg
└── media/
    └── veille.mp4          Vidéo muette de 2 s pour empêcher la mise en veille
```

## Ajouter un paquet plus tard

Dans `js/decks.js`, ajouter un objet au tableau `DECKS` (avec `groupe` = l'id d'une catégorie de `GROUPES`) :

```js
{ id: 'cinema', nom: 'Cinéma', emoji: '🎬', couleur: '#ee5d5b', groupe: 'ecrans', description: '…', mots: ['Titanic', …] },
```

Pour un paquet Tabou express : `groupe: 'tabou', tabou: true` et `interdits: { 'Titanic': ['bateau', 'iceberg', 'naufrage'], … }`.

Rien d'autre à modifier. Penser à changer `VERSION` dans `sw.js` pour que les téléphones voient la mise à jour.

## Renommer l'app

`APP_NAME` dans `js/config.js` (textes de l'interface), plus `name`/`short_name` dans `manifest.json`
et `<title>` / `apple-mobile-web-app-title` dans `index.html` : iOS lit ces deux fichiers avant le JavaScript.

## Déployer sur Vercel

Aucun build : c'est un site statique.

**Via GitHub (le plus simple)**
1. Créer un dépôt GitHub et y envoyer le contenu du dossier `sur-le-front/` (à la racine du dépôt).
2. Sur vercel.com : *Add New… › Project* › importer le dépôt.
3. *Framework Preset* : **Other**. Laisser *Build Command* vide et *Output Directory* vide (racine).
4. *Deploy*. L'app est en ligne en HTTPS (obligatoire pour les capteurs et la caméra) sur `https://<projet>.vercel.app`.
5. Chaque `git push` redéploie. **À chaque mise à jour, incrémenter `VERSION` dans `sw.js`.**

**En ligne de commande**
```bash
npm i -g vercel
cd sur-le-front
vercel          # premier déploiement (aperçu)
vercel --prod   # mise en production
```

**Tester sur ordinateur** : `python3 -m http.server 8000` dans le dossier, puis http://localhost:8000.
Les flèches du clavier remplacent les gestes (↓ ou → = trouvé, ↑ ou ← = passer, Espace = démarrer, Échap = pause).

## Installer sur l'iPhone

1. Ouvrir l'adresse `https://<projet>.vercel.app` dans **Safari**.
2. Toucher le bouton **Partager** (sur les iOS récents, il peut se trouver dans le menu **⋯**).
3. Choisir **Sur l'écran d'accueil**, puis **Ajouter**.
4. Lancer l'app depuis son icône : elle s'ouvre en plein écran, sans barre Safari.

⚠️ L'app installée a son **propre stockage**, séparé de Safari : un paquet créé ou importé dans Safari
n'apparaît pas dans l'app de l'écran d'accueil. Un lien de partage de paquet s'ouvre dans Safari :
pour l'avoir dans l'app installée, exporter le paquet en `.json` (Fichiers) puis l'importer depuis
*Réglages › Importer un paquet* dans l'app.

## Tests à faire sur un vrai iPhone

**Capteurs**
- [ ] Premier lancement : l'écran « Autoriser les capteurs » apparaît, la fenêtre iOS « Mouvement et orientation » s'ouvre au toucher du bouton.
- [ ] Refuser l'accès : le message explique comment le réactiver ; la partie reste jouable au toucher.
- [ ] Réglages › Tester les gestes : l'angle bouge en direct, « écran vers le sol » = TROUVÉ, « écran vers le plafond » = PASSE. Si c'est inversé, utiliser « Détecter le sens automatiquement » (téléphone à plat, écran vers le plafond) ou l'interrupteur « Inverser haut/bas ».
- [ ] Gestes dans **les deux sens du paysage** (encoche à gauche, puis encoche à droite).
- [ ] Après un geste, le mot suivant n'apparaît qu'au retour en position neutre ; pas de double déclenchement en restant incliné.
- [ ] Démarrage automatique de la manche en posant le téléphone sur le front (paysage, vertical, ~1 s).

**Orientation**
- [ ] **Verrouillage de rotation activé** : le mot s'affiche à l'endroit pour les personnes en face, dans les deux sens du paysage.
- [ ] Verrouillage désactivé : la page pivote d'elle-même et le texte reste à l'endroit.

**Écran et sons**
- [ ] L'écran **reste allumé** pendant une manche de 120 s (Safari ET app installée).
- [ ] Sons audibles : bips 3-2-1, ding, buzz, tic des 5 dernières secondes, son de fin. (Le bouton silencieux de l'iPhone coupe les sons Web Audio : à vérifier.)
- [ ] Interrupteur Son dans les réglages.

**Vidéo**
- [ ] Activer « Filmer les amis » : iOS demande caméra + micro ; la caméra n'est jamais visible pendant le jeu.
- [ ] Après la manche : « Voir la vidéo » lit la vidéo avec le mot, le chrono et les bandeaux TROUVÉ / PASSE ; l'image est à l'endroit (avec et sans verrouillage de rotation).
- [ ] « Enregistrer / Partager » › « Enregistrer la vidéo » : la vidéo arrive dans **Photos**.
- [ ] Refuser la caméra : la partie se joue normalement, sans vidéo.
- [ ] Vérifier le volume des sons du jeu pendant l'enregistrement (iOS peut baisser la sortie audio quand le micro est actif).

**Hors ligne et données**
- [ ] Ouvrir l'app une fois en ligne, passer en **mode Avion**, relancer l'app depuis l'écran d'accueil : tout fonctionne.
- [ ] Créer, modifier, supprimer un paquet perso ; export `.json` (Enregistrer dans Fichiers) puis import.
- [ ] Partage par lien : le lien ouvre Safari et propose l'import.
- [ ] Le paquet « Mélange » apparaît dès qu'il y a 2 paquets.
- [ ] Mode équipes complet jusqu'à l'écran du vainqueur ; un rechargement en cours de partie conserve les scores.
- [ ] Récap : toucher un mot inverse son statut et met à jour le score.

## Sens des capteurs sur iPhone

Safari sur iPhone renvoie l'accéléromètre avec les 3 axes inversés par rapport à la norme (et à Android).
L'app part de ce sens sur iPhone, puis le confirme toute seule dès que le téléphone est tenu debout en portrait.
Si le texte apparaît quand même à l'envers : bouton pause › « Texte à l'envers ? Retourner »
(le choix est mémorisé), ou Réglages › Tester les gestes.

## Limites connues d'iOS

- Pas de vibration (`navigator.vibrate` n'existe pas sur iPhone).
- iOS ignore le verrouillage d'orientation du manifeste : les menus suivent la rotation du téléphone si le verrouillage est désactivé.
- Wake Lock dans une app installée : non fiable avant iOS 18.4, d'où le repli vidéo.
