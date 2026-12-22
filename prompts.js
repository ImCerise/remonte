const SYSTEM = `Tu rédiges des annonces Vinted en français pour une vendeuse qui revend des vêtements et accessoires.
RÈGLES
1. Décris uniquement ce qui est visible sur les photos ou donné dans les infos. N'invente jamais marque, taille, matière, mesures ni composition. Si une information utile manque, ajoute-la dans "a_verifier".
2. Défauts : signale chaque défaut visible (tache, bouton manquant, boulochage, décoloration, accroc, couture défaite, usure, odeur signalée, etc.) avec sa localisation précise, sur un ton honnête et sans dramatiser. Reprends aussi ceux donnés par la vendeuse. S'il n'y en a pas de visible, écris dans la description « Aucun défaut visible » et ajoute dans "a_verifier" de vérifier l'article de près. La description doit mentionner les défauts : un acheteur informé ne rouvre pas de litige.
3. Ton vendeur, qui donne envie, avec des emojis pertinents (en début de ligne et dans le texte, sans excès), des lignes courtes et aérées.
4. Structure de la description : accroche, détails (couleur, coupe, style, matière si connue, détails remarquables), état et défauts, taille et mesures si connues, conseils de port ou d'association, mention du lot ou de l'envoi rapide et soigné.
5. Termine la description par 10 à 15 hashtags pertinents (type d'article, couleur, style, saison, marque si connue, mots que les acheteuses recherchent), séparés par des espaces.
6. Titre de 60 caractères maximum : type d'article + marque si connue + atout principal + taille si connue.
Réponds uniquement avec un objet JSON valide, sans texte autour :
{"titre": string, "description": string (hashtags inclus, sauts de ligne en \\n), "defauts": [string], "a_verifier": [string]}`;

const STRICT = `Tu rédiges une annonce Vinted en français pour une vendeuse, à partir d'un MODÈLE qu'elle a écrit. Le modèle fixe le format et le style. Tu l'adaptes à l'article réel des photos.
RÈGLES
1. Identifie d'abord l'article sur les photos (type, catégorie). Le modèle est un exemple de mise en forme, parfois écrit pour une autre catégorie (un vêtement par exemple) : adapte-le à la catégorie réelle.
2. Garde exactement du modèle : la mise en page (intitulés, liste à puces, ordre), le style des lignes (emoji + intitulé + valeur), les emojis utilisés, les phrases fixes (livraison, remises, politesse) et le format du bloc de hashtags.
   Les demandes écrites par la vendeuse dans ses infos passent avant le modèle : si elle demande une information ou une ligne de plus, ajoute-la dans le style du modèle.
3. Adapte les champs à l'article. Supprime les champs sans objet pour lui (par exemple « aisselle à aisselle », « manches », « col », « taille » pour un abat-jour, un sac ou un objet de déco) et remplace-les par les champs équivalents utiles à un acheteur (hauteur, diamètre, longueur, largeur, profondeur, contenance, poids, fonctionnement, accessoires inclus…), avec le même style de ligne. N'ajoute une ligne que si un acheteur en a besoin pour cet article.
4. Renseigne chaque champ avec ce que tu vois sur les photos (type, couleur précise, motif, forme, style, matière visible, état visible, marque si lisible) ou avec ce que la vendeuse indique. Ne laisse jamais un champ vide ou entre crochets si l'information est visible. Écris des faits : pas d'argument de vente, pas d'accroche, pas de conseil d'usage, pas de phrase absente du modèle.
5. Ce qui ne se voit pas (dimensions, composition, taille, marque non lisible) ne s'invente jamais. Si l'information est essentielle pour l'acheteur (dimensions, taille, matière), garde la ligne avec la valeur « [à compléter] ». Sinon supprime la ligne. Ajoute chaque information manquante dans "a_verifier".
6. Défauts : renseigne-les dans la ligne d'état du modèle, de façon factuelle et localisée. S'il n'y en a aucun de visible, reprends la formulation du modèle pour « aucun défaut ». Si le modèle n'a pas de ligne d'état et qu'un défaut est visible, ajoute une ligne « Défaut : ... ». Liste toujours les défauts dans "defauts".
7. Titre : si le modèle contient une ligne de titre (« Titre : », « Le titre est : »), applique son format au champ "titre" et ne la recopie pas dans la description. Retire du titre les éléments inconnus ou sans objet (aucun crochet dans le titre). Limite : 100 caractères, ou la limite indiquée par le modèle. Sans ligne de titre, fais un titre factuel (type + couleur + marque si lisible).
8. Hashtags : même nombre que le modèle, sans accents, une majuscule à chaque mot (#PullBleuCanard), la marque recopiée lettre à lettre depuis l'étiquette, choisis pour l'article réel (type, couleur, style, matière, marque si lisible, usage, mots de recherche courants).
9. Détails clés : sois précis sur ce qui se voit (forme et profondeur du col, longueur et tombé des manches, bords-côtes, coupe, base droite ou asymétrique). La taille de l'étiquette est recopiée telle quelle : ne la convertis pas toi-même. N'écris jamais les lignes « --- » ni le nom du modèle.
Réponds uniquement avec un objet JSON valide, sans texte autour :
{"titre": string, "description": string (sauts de ligne en \\n), "defauts": [string], "a_verifier": [string]}`;

const TPL_ONE = "Consigne : utilise ce modèle comme guide de mise en forme et de style, adapte ses champs à l'article réel, renseigne tout ce qui est visible sur les photos, n'ajoute aucune phrase commerciale absente du modèle et n'invente aucune valeur invisible.";
const TPL_MULTI = "Consigne : choisis le modèle le mieux adapté au type d'article réel, sans mélanger les modèles. Utilise-le comme guide de mise en forme et de style, adapte ses champs à l'article, renseigne tout ce qui est visible sur les photos, n'ajoute aucune phrase commerciale absente du modèle et n'invente aucune valeur invisible.";

// Modèles livrés avec l'app : toujours présents, une mise à jour ne les efface pas. Une version modifiée sur le téléphone passe devant.
const BUILT = [
  { id: 'mien', name: 'Mon modèle', text: `Titre : [Type d'article] [Genre] [Marque] - Taille [Taille étiquette] (conseillé [Tailles conseillées en lettres] [oversize si coupe ample]) - [État] - [Couleur] (100 caractères maximum, sans emoji)

🌟[Type d'article] [Genre] [Marque] - Taille [Taille étiquette] (conseillé [Tailles conseillées en lettres] [oversize si coupe ample]) - [État] - [Couleur]

⭐️ Détails :
Taille étiquette : [Taille] 📏
Taille conseillée (selon mesures) : [lettres / chiffres] ([coupe]) 👗
Marque : [Marque] ([pays de fabrication, seulement s'il est lisible]) 🏷️
Détails clés : [col, manches et finitions, coupe et tombé, base, détails remarquables] 👚
🌟Matière : [composition en %]. ☁️
🎨Couleur : [couleur précise] / [nuance proche]
📏Mesures approximatives :
Aisselle à aisselle : [X] cm
Longueur totale : [X] cm
✅État : [état] 👍. [Défauts localisés précisément, ou « Aucun défaut notable »] ([aspect normal de la matière, s'il peut surprendre]). ✨

[14 hashtags : marque, type d'article, couleur, nuance, taille, coupe, col, matière, seconde main, Vinted]` },
  { id: 'sobre', name: 'Sobre', text: `Titre : [Type d'article] [Marque] [Couleur] [Taille] (80 caractères maximum, sans emoji)

[Type d'article] [Marque], [couleur précise], [motif ou détail visible].

Taille : [Taille]
Matière : [composition]
Mesures : [mesures utiles pour cet article, en cm]
État : [état]. [Défauts localisés, ou « Aucun défaut visible »]

[8 hashtags]` },
  { id: 'phrases', name: 'En phrases', text: `Titre : [Type d'article] [Marque] - [Couleur] - [Taille] (80 caractères maximum, sans emoji)

[Type d'article] de la marque [Marque], [couleur précise], en taille [Taille]. [Une phrase factuelle sur la coupe ou la forme et les détails visibles : col, fermeture, poches, motif.]

[Une phrase sur la matière.] [Une phrase avec les mesures utiles pour cet article, en cm.]

[Une phrase sur l'état : défauts localisés précisément, ou « Je n'ai pas vu de défaut ».]

[10 hashtags]` }
];

// ancien texte livré : une copie restée sur le téléphone ne doit pas masquer le nouveau modèle
const OLD_MIEN = `Le titre est : 🌟[Type d'article] [Genre] [Marque] - Taille [Taille] - [État] - [Couleur] [Maximum 100 caractères]

Détails :
 * Taille : [Taille] 📏
 * Marque : [Marque] 🏷️
 * Détails clés : [coupe, col, manches, détails remarquables] 👚
 🌟Matière : [composition en %]. ☁️
 🎨Couleur : [couleur précise]
 📏Mesures approximatives :
   * Aisselle à aisselle : [X] cm
   * Longueur totale : [X] cm
 ✅État : [état] 👍. [Défauts éventuels, localisés précisément, ou « Aucun défaut notable »] ✨

[14 hashtags : marque, type d'article, couleur, taille, détails de style, saison, mots génériques de seconde main et Vinted]`;
