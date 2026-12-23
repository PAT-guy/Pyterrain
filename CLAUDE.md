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
- `src/style.css` : mise en page. `src/theme.css` : thème « éditeur de code », chargé après.
- `src/contenu.json` : 16 leçons, exercices, projets, contrôles, défis, mémos.
- `src/moteur.py` : exécute le code de l'élève, le contrôle et explique les erreurs.
- `src/worker.js` : charge Pyodide 0.29.4 depuis jsDelivr, à part de la page.
- `src/app.js` : écrans, progression, révision espacée.
- `src/logo.svg` : logo et icône d'onglet.

## Tests

    python3 tests/test_rapide.py
    npm install --no-save playwright pyodide@0.29.4
    node tests/test_navigateur.js

Le second (environ une minute) utilise le vrai Pyodide, mais servi en local et non par jsDelivr.
Si Playwright est déjà installé, n'installer que Pyodide, ou indiquer son dossier avec `PYODIDE=`.

## Reste à faire

- Module sur les fichiers CSV et les graphiques : l'appli n'en parle pas encore.
- Le message de réussite des mini-projets parle d'un programme « de mars », alors que l'objectif est fin février.
- Jamais testé : vrai téléphone, Safari, Firefox.
