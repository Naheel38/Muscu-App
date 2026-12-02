# Muscu-App

App de suivi de musculation pour téléphone : hors connexion, sans compte, sans serveur.
HTML/CSS/JS vanilla + PWA (manifest + service worker). Les données restent sur le téléphone (localStorage).

## Fonctionnalités

- **Rotation de 4 séances** (Upper, Lower, Pecs/Dos, Bras/Épaules) : l'app propose la suivante et affiche « dernière séance il y a X jours ».
- **Progression automatique, série par série** (fenêtre 6-9 reps) :
  - plus de 9 reps → + 1 incrément ;
  - 6 à 9 reps → même poids, objectif +1 rep ;
  - moins de 6 reps → − 1 incrément ;
  - la S2 ne dépasse jamais le poids proposé en S1 ;
  - nouvel exo : l'app demande le poids de la S1 et propose la S2 à environ −10 % (au moins 1 incrément en dessous).
- **Historique partagé** : un exo présent dans plusieurs séances a un seul historique.
- Poids pré-remplis : il ne reste qu'à taper les reps et valider ✓.
- **Minuteur de repos** (2 min par défaut, ±15 s), avec son et vibration (Android).
- **Superset avant-bras** : collé à l'exo choisi ; le minuteur démarre après les deux.
- **Genou** (séance Lower) : douleur notée de 0 à 10 ; à 4 ou plus, pas de hausse de poids sur Squat Smith, Leg extension et Leg curl.
- **Échauffement** suggéré (~50 % puis ~75 %) avant le premier gros exo, hors historique.
- **Alerte stagnation** au bout de 3 séances sans progrès : −10 % et remonter, ou changer de variante.
- **Remplacement d'un exo juste pour une séance**, sans toucher à l'historique de l'exo d'origine.
- Notes par exo (réglages machine) et par séance, **records** avec badge, **historique**, **courbe de progression**.
- **Programme modifiable** dans l'app, **export/import** d'une sauvegarde JSON.

## Mettre l'app en ligne gratuitement (rien que pour toi)

Tes données (séances, poids, notes) ne quittent jamais le téléphone : en ligne, il n'y a que le code.
L'app est en plus invisible des moteurs de recherche (`robots.txt`, balise `noindex`, en-tête `X-Robots-Tag`).

### 1. Passer le dépôt en privé

Sur GitHub : **Settings → General**, tout en bas **Danger Zone → Change visibility → Make private**, puis confirmer.

### 2. Héberger sur Netlify (gratuit, même avec un dépôt privé)

1. Sur GitHub, télécharge le dépôt en ZIP (**Code → Download ZIP**) et décompresse-le.
   (Choisis la branche qui contient l'app dans le menu des branches avant de télécharger.)
2. Va sur <https://app.netlify.com/drop> et crée un compte gratuit.
3. Glisse le dossier décompressé (celui qui contient `index.html`) dans la page.
4. Netlify te donne une adresse au hasard, du type `https://bright-otter-4f2a1c.netlify.app`.
   Garde-la pour toi : personne ne peut la deviner et elle n'apparaît dans aucun moteur de recherche.

Pour une mise à jour : refais un glisser-déposer dans **Deploys** sur la page de ton site Netlify
(et change le numéro `CACHE` dans `sw.js`).

## L'ajouter à l'écran d'accueil de l'iPhone

1. Ouvre l'adresse de l'app dans **Safari**.
2. Touche le bouton **Partager** (le carré avec la flèche vers le haut).
3. Fais défiler et choisis **Sur l'écran d'accueil**, puis **Ajouter**.
4. Lance l'app **une fois avec du réseau** depuis l'icône : elle se met en cache. Ensuite, elle marche **sans connexion**.

Sur Android (Chrome) : menu **⋮** puis **Ajouter à l'écran d'accueil** (ou **Installer l'application**).

### À savoir

- Sur iPhone, l'app de l'écran d'accueil et l'onglet Safari **ne partagent pas les données**. Utilise toujours l'icône.
- **Exporte une sauvegarde régulièrement** (Réglages → Exporter) et range-la dans Fichiers ou iCloud Drive. Pour changer de téléphone : Exporter sur l'ancien, puis Importer sur le nouveau.
- Sur iPhone, le bip de fin de repos est coupé par le mode silencieux, et iOS ne permet pas la vibration depuis une web app. Si l'écran est verrouillé, l'alerte sonne au retour dans l'app. L'option « Garder l'écran allumé » évite ce cas.
- **Mises à jour** : après avoir modifié des fichiers, change le numéro de `CACHE` dans `sw.js` (par ex. `muscu-v2`). La nouvelle version s'affiche au 2e lancement de l'app.

## Tests

```bash
node --test tests/                  # logique de progression (16 cas)
python3 -m http.server 8123 &       # puis, avec Playwright installé :
node tests/e2e.js                   # séance complète dans un navigateur mobile simulé
```

## Structure

```
index.html            page unique
styles.css            thème sombre, mobile d'abord
js/logic.js           logique pure : progression, records, stagnation, rotation (testée)
js/data.js            programme et point de départ, normalisation des sauvegardes
js/app.js             interface
sw.js                 service worker (hors connexion)
manifest.webmanifest  manifest PWA
icons/                icônes
```
