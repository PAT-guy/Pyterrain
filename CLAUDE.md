# PyTerrain

Application web qui apprend Python à un débutant complet. Un seul fichier HTML, publié sur
https://pat-guy.github.io/Pyterrain/ depuis la branche `main`.

Objectif de l'utilisateur : fin février 2027, écrire seul un script qui lit un CSV et trace un
graphique, pour décrocher une alternance.

Ce fichier a été réécrit le 23 décembre 2026 : le `CLAUDE.md` et les tests d'origine sont perdus,
les sources ont été reconstituées à partir de la V0.4.

## Règles

- `index.html` est généré. Modifier `src/`, puis lancer `python3 construire.py`.
- Lancer les tests avant chaque livraison et dire ce qui n'a pas été testé.
- Chaque livraison augmente la version de 0.1 (fichier `VERSION`). La version majeure ne change que sur demande.
- Français sans faute, sans tiret cadratin. Être franc et expliquer simplement.
- Demander où en est l'utilisateur dans les leçons avant d'ajouter du contenu.
- Ne pas changer la clé `pyterrain` du localStorage ni `version: 1` : la progression serait perdue.

## Fichiers

- `src/page.html` : squelette, avec des marqueurs comme `{{STYLE}}`.
- `src/style.css` : mise en page. `src/theme.css` : thème « éditeur de code », chargé après, avec les réglages d'affichage (thème clair, taille, colonnes).
  Toute taille de texte en pixels s'écrit `calc(16px*var(--t))`, sinon le réglage de taille ne l'atteint pas.
- `src/contenu.json` : 16 leçons, exercices, projets, contrôles, défis, mémos, 44 cartes à écrire (`fiches`).
- `src/moteur.py` : exécute le code de l'élève, le contrôle et explique les erreurs.
- `src/worker.js` : charge Pyodide 0.29.4 depuis jsDelivr, à part de la page.
- `src/app.js` : écrans, progression, révision espacée.
- `version.json` : généré. La page en ligne le lit pour proposer de recharger quand une version plus récente est publiée.
- `src/logo.svg` : logo et icône d'onglet.

## S'entraîner (V0.7)

Trois modes sur l'accueil, limités aux leçons terminées : Express (QCM), Cartes à écrire, Remettre en ordre.
Les cartes suivent les intervalles 1, 2, 4, 8, 16 jours sous la clé `fiche/<id>` : ne pas renommer un identifiant.
S'entraîner en avance ne repousse pas une carte, se tromper la ramène au lendemain.
Pas de score, de niveaux ni de nouveaux modes avant le module 5.

## Tests

    python3 tests/test_rapide.py
    npm install --no-save playwright pyodide@0.29.4
    node tests/test_navigateur.js

Le second (environ une minute, ou une partie seule avec `parcours`, `affichage` ou `entrainement`, `maj` en argument) utilise le vrai Pyodide, mais servi en local et non par jsDelivr.
Si Playwright est déjà installé, n'installer que Pyodide, ou indiquer son dossier avec `PYODIDE=`.

## Plan validé le 23 décembre 2026

Priorité : un module 5, « Du fichier au graphique », à construire quand l'utilisateur aura terminé
le module 2, et au plus tard le 15 janvier 2027. D'ici là, seulement des corrections de bugs.

1. Sortir de l'appli : fichier, dossier, chemin ; installer Python et lancer un `.py`.
2. Lire un CSV : `read_csv`, choisir une colonne.
3. Calculer : moyenne, minimum, filtre.
4. Tracer : courbe, titre, axes, enregistrer en image.

Chaque leçon finit par un exercice sur l'ordinateur. Le projet final se fait hors de l'appli et va sur GitHub.
Cinq ou six commandes de `pandas` et `matplotlib`, pas un cours complet.
Technique : charger ces bibliothèques avant le chronomètre de 5 secondes, et savoir afficher une image.
Calendrier : module 5 du 15 janvier au 5 février, puis script personnel jusqu'au 28 février.
Refusé pour l'instant : badges, comptes, synchronisation, nouveau design, exercices en plus sur les modules 1 à 4.

## Reste à faire

- Demandé le 23 décembre 2026, pas commencé : version anglaise complète (leçons, exercices, erreurs, menus).
- Jamais testé : vrai téléphone, Safari, Firefox.
