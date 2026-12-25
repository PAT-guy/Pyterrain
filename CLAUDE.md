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
  Sur ordinateur, deux zones défilent au plus : le cours, et l'atelier entier (code, boutons, résultat). Ne pas remettre de défilement dans `.ed` ou `.res`.
- `src/contenu.json` : 21 leçons, exercices, projets, contrôles, défis, mémos, 59 cartes à écrire (`fiches`).
- `src/moteur.py` : exécute le code de l'élève, le contrôle et explique les erreurs.
- `src/worker.js` : charge Pyodide 0.29.4 depuis jsDelivr, à part de la page. `pandas` et `matplotlib` ne sont chargés que si le code les utilise, avant le chronomètre de 5 secondes.
- `src/app.js` : écrans, progression, révision espacée.
- `version.json` : généré. La page en ligne le lit pour proposer de recharger quand une version plus récente est publiée.
- `src/sw.js` : mode hors ligne, copié à la racine par `construire.py`. La page vient du réseau d'abord (la copie sert en secours), les fichiers de Python de la copie d'abord. Ne pas inverser : l'utilisateur resterait bloqué sur une vieille version.
- `manifest.webmanifest` et `icones/` : appli installable. Les PNG viennent de `src/logo.svg`, à refaire si le logo change.
- `src/logo.svg` : logo et icône d'onglet.

## S'entraîner (V0.7)

Trois modes sur l'accueil, limités aux leçons terminées : Express (QCM), Cartes à écrire, Remettre en ordre.
Les cartes suivent les intervalles 1, 2, 4, 8, 16 jours sous la clé `fiche/<id>` : ne pas renommer un identifiant.
S'entraîner en avance ne repousse pas une carte, se tromper la ramène au lendemain.
Quatrième mode depuis la V0.13 : Entretien. Pas de score ni d'autre mode pour l'instant.

## Tests

    python3 -m pip install pandas matplotlib
    python3 tests/test_rapide.py
    npm install --no-save playwright pyodide@0.29.4
    node tests/test_navigateur.js

Le second (environ une minute, ou une partie seule avec `parcours`, `affichage` ou `entrainement`, `donnees`, `ergonomie`, `accueil`, `autonomie`, `oral`, `horsligne`, `maj` en argument) utilise le vrai Pyodide, mais servi en local et non par jsDelivr.
Les parties `parcours`, `entrainement`, `donnees`, `autonomie` et `horsligne` ont besoin des fichiers `.whl` de `pandas`, `matplotlib` et leurs dépendances dans le dossier de Pyodide : les prendre dans `pyodide-0.29.4.tar.bz2`, publié sur le GitHub de Pyodide (400 Mo).
Si Playwright est déjà installé, n'installer que Pyodide, ou indiquer son dossier avec `PYODIDE=`.

## Plan validé le 23 décembre 2026

Priorité : le module 5, « Du fichier au graphique ». Construit en avance dans la V0.9, à la demande de l'utilisateur.

1. Sortir de l'appli : fichier, dossier, chemin ; installer Python et lancer un `.py`.
2. Lire un CSV : `read_csv`, choisir une colonne.
3. Calculer : moyenne, minimum, filtre.
4. Tracer : courbe, titre, axes, enregistrer en image.

Chaque leçon finit par un exercice sur l'ordinateur. Le projet final se fait hors de l'appli et va sur GitHub.
Cinq ou six commandes de `pandas` et `matplotlib`, pas un cours complet.
Technique : un exercice peut avoir `fichiers` (nom et contenu) et `visuel` (graphique attendu, décrit). Contrôles disponibles : `g` (graphique), `cree(nom)`, `rejouer_fichier(nom, contenu)`, `regraphe(nom, contenu)`.
Calendrier : module 5 du 15 janvier au 5 février, puis script personnel jusqu'au 28 février.
Refusé pour l'instant : badges, comptes, synchronisation, nouveau design, exercices en plus sur les modules 1 à 4.

## Améliorations retenues par le council le 24 décembre 2026

Lot 1, fait dans la V0.11 : rappel de copie, échéance et rythme, « S'entraîner » remonté, QCM lisible, f-strings, page de dépannage.
Lot 2, fait dans la V0.12 : projet final guidé (`#/script`, tableau `SCRIPT`, état dans `etat.script`), Python installé au bilan de `m1-l4`,
leçon `m5-l5` « Nettoyer un fichier » placée avant `m5-l4` (l'ordre du tableau compte, pas l'identifiant), erreur en anglais d'abord à partir du module 3,
exercices sans résultat donné (`aveugle: true`, calcul à la main gardé dans `prevu`). Le script final n'affiche jamais de code : garder ce principe.
Lot 3, fait dans la V0.13 : mini-projet à réécrire de mémoire une semaine après (`#/memoire/<n>`, `etat.exos["memoire-<n>"]`), mode « Entretien » (`#/entretien`,
questions orales des leçons finies et `entretien` dans `contenu.json`, réponses dans `etat.oral`), appli installable et hors ligne, test de l'appareil (`#/installer`).
Reste du lot 3 : lancer ce test sur un vrai téléphone, Safari et Firefox. Seul l'utilisateur peut le faire, il envoie le rapport.
L'échéance est dans `etat.echeance` (28 février 2027 par défaut). Les trois dernières semaines sont réservées au script.

## Reste à faire

- Suite proposée après février, pas validée : fonctions, dictionnaires et données sales, puis SQL comme deuxième langage.
- Demandé le 23 décembre 2026, pas commencé : version anglaise complète (leçons, exercices, erreurs, menus).
- Jamais testé : vrai téléphone, Safari, Firefox.
