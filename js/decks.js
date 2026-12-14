// Paquets de mots intégrés.
// Pour ajouter un paquet : ajouter un objet à ce tableau, rien d'autre à modifier.
// Format : { id, nom, emoji, couleur, description, mots: [] }
//  - id : identifiant unique, sans espace (sert à mémoriser les mots déjà vus)
//  - couleur : couleur de la carte sur l'accueil (hexadécimal)

export const DECKS = [
  {
    id: 'test',
    nom: 'Paquet test',
    emoji: '🧪',
    couleur: '#7c5cff',
    description: 'Un paquet de 25 mots simples pour tester le jeu : gestes, sons, vidéo et récap.',
    mots: [
      'Chat', 'Pizza', 'Tour Eiffel', 'Guitare', 'Pompier',
      'Parapluie', 'Football', 'Banane', 'Avion', 'Père Noël',
      'Dauphin', 'Brosse à dents', 'Vampire', 'Piano', 'Crocodile',
      'Astronaute', 'Crêpe', 'Girafe', 'Fantôme', 'Téléphone',
      'Pirate', 'Volcan', 'Bonhomme de neige', 'Ski', 'Dentiste',
    ],
  },
];

// Paquet spécial « Mélange » : construit à la volée à partir de tous les paquets.
export const MELANGE_ID = 'melange';

export function construireMelange(paquets) {
  const vus = new Set();
  const mots = [];
  for (const p of paquets) {
    for (const m of p.mots) {
      const cle = m.trim().toLowerCase();
      if (cle && !vus.has(cle)) { vus.add(cle); mots.push(m.trim()); }
    }
  }
  return {
    id: MELANGE_ID,
    nom: 'Mélange',
    emoji: '🎲',
    couleur: '#ff4d8d',
    description: `Des mots piochés dans tous les paquets (${paquets.length} paquets).`,
    mots,
    special: true,
  };
}
