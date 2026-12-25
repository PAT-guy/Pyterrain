// Vraie page, vrai Pyodide, vrais clics, en affichage PC et téléphone.
// Préparer : npm install --no-save playwright pyodide@0.29.4     Lancer : node tests/test_navigateur.js
// PYODIDE=dossier permet d'indiquer où se trouvent les fichiers de Pyodide.
const {chromium, devices} = require("playwright"), fs = require("fs"), path = require("path"), http = require("http");
const R = path.join(__dirname, ".."), P = process.env.PYODIDE || path.join(R, "node_modules/pyodide"), CAP = path.join(__dirname, "captures");
const TYPES = {".js": "text/javascript", ".wasm": "application/wasm", ".zip": "application/zip", ".json": "application/json"};
const D = JSON.parse(fs.readFileSync(path.join(R, "src/contenu.json"), "utf8")), SITE = "https://pyterrain.test/";
fs.mkdirSync(CAP, {recursive: true});
let echecs = 0;
// Le premier chargement de pandas prend 6 s au calme, 40 s si toutes les parties tournent à la fois.
const OUTILS = {timeout: 60000};
const dire = (m, nom, ok) => { if (!ok) echecs++; console.log(ok ? "ok    " : "ÉCHEC ", m, nom); };

// Textes trop peu contrastés (moins de 4,5) et débordements en largeur.
const controleVisuel = () => {
  const lum = c => { const v = c.map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
  const lire = s => { const a = s.match(/[\d.]+/g).map(Number); return s.startsWith("color(") ? a.map((x, i) => i < 3 ? x * 255 : x) : a; };
  const mauvais = [];
  for (const e of document.querySelectorAll("#app *, dialog[open] *")) {
    if (![...e.childNodes].some(x => x.nodeType === 3 && x.data.trim()) || !e.getClientRects().length || e.closest(":disabled") || e.tagName === "TEXTAREA") continue;
    const pile = []; let fond = [19, 28, 38];
    for (let a = e; a; a = a.parentElement) { const q = lire(getComputedStyle(a).backgroundColor), o = q[3] ?? 1; if (o) pile.push([q, o]); if (o === 1) break; }
    for (const [q, o] of pile.reverse()) fond = fond.map((x, i) => x * (1 - o) + q[i] * o);
    const x = lum(lire(getComputedStyle(e).color)), y = lum(fond), k = (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
    if (k < 4.5) mauvais.push(k.toFixed(1) + " " + e.textContent.slice(0, 30));
  }
  if (document.documentElement.scrollWidth > innerWidth) mauvais.push("déborde");
  return mauvais;
};

async function parcours(b, m, options) {
  const c = await b.newContext({...options, acceptDownloads: true}); let panne = false;
  await c.route("https://cdn.jsdelivr.net/**", r => {
    if (panne) return r.abort();
    const n = r.request().url().split("/full/")[1];
    return r.fulfill({body: fs.readFileSync(path.join(P, n)), contentType: TYPES[path.extname(n)] || "application/octet-stream", headers: {"access-control-allow-origin": "*"}});
  });
  await c.route(SITE + "**", r => r.fulfill({body: fs.readFileSync(path.join(R, "index.html")), contentType: "text/html; charset=utf-8"}));
  const p = await c.newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", e => dire(m, "erreur JavaScript : " + e.message, false));
  const clic = n => p.getByRole("button", {name: n}).filter({visible: true}).first().click();
  const va = h => p.evaluate(h => { location.hash = h; }, "#/" + h);
  const pret = () => p.waitForFunction(() => py.etat === "pret");
  const versCode = async () => { if (m === "tel") await p.locator(".onglets button", {hasText: "Code"}).click(); };
  const ecrire = s => p.locator(".ed textarea").fill(s);
  const visuel = async nom => { const r = await p.evaluate(controleVisuel); dire(m, "visuel " + nom + " " + r.join(" | "), !r.length); await p.screenshot({path: path.join(CAP, `${m}-${nom}.png`)}); };
  const reussir = async x => { await versCode(); await ecrire(x.solution); await pret(); await clic("Valider"); await p.locator(".res .retour.ok").waitFor(); };

  await p.goto(SITE); await visuel("choix"); await clic(m === "pc" ? /^Ordinateur/ : /^Téléphone/); await visuel("accueil");
  for (const l of D.lecons) {
    await va(l.id + "/cours"); await p.locator("h1", {hasText: l.titre}).waitFor(); await pret();
    if (l.id === "m2-l3") await visuel("cours");
    await versCode(); await clic(/^Exécuter/); if (!l.visuel) await clic("Exécuter sans prédire"); await p.locator(l.visuel ? ".res .graphe" : ".res pre").first().waitFor({timeout: 40000}); await pret();
    if (m === "tel") await p.locator(".onglets button").first().click();
    await clic("Passer au QCM");
    for (const [i, q] of l.qcm.entries()) await p.locator("section.q").nth(i).locator(".opt").nth(q.bonne).click();
    if (l.id === "m2-l3") await visuel("qcm");
    await clic("Passer à la réparation"); await p.locator("h2", {hasText: "Répare ce code"}).waitFor(); await reussir(l.reparer);
    await clic("Écrire mon propre code"); await p.locator("h2", {hasText: "À toi d'écrire"}).waitFor(); await reussir(l.ecrire);
    if (l.id === "m2-l3") await visuel("reussi");
    await clic("Terminer la leçon"); await p.locator("h2", {hasText: "Leçon terminée"}).waitFor();
    if (l.id === "m5-l1") await visuel("ordinateur");
  }
  await visuel("bilan");
  dire(m, `${D.lecons.length} leçons terminées`, await p.evaluate(() => LECONS.every(finie)));
  for (const n in D.projets) {
    await va("projet/" + n); await p.locator("h2", {hasText: D.projets[n].titre}).waitFor(); await reussir(D.projets[n]);
    await va("defi/" + n); await p.locator("h2", {hasText: D.defis[n].titre}).waitFor(); await reussir(D.defis[n]);
    await va("controle/" + n); await clic("Commencer");
    for (const [t, a] of await p.evaluate(n => etat.controles[n].cours.q, n)) {
      const x = D.controles[n][t][a];
      if (t === "predire") { await p.locator("textarea.libre-texte").fill(x.attendu.join("\n")); await clic("Valider ma réponse"); } else await reussir(x);
      await clic(/Question suivante|Voir mon score/);
    }
    dire(m, `module ${n} : projet, défi, contrôle 5 sur 5`, await p.locator("h2", {hasText: "5 sur 5"}).count() === 1);
  }
  await clic("Continuer"); await visuel("accueil-fini");
  await va("m1-l1/cours"); await clic("Mémo"); await visuel("memo"); await clic("Fermer");
  await va("libre"); await p.locator(".ed textarea").fill(""); await p.locator(".ed textarea").click();
  await p.keyboard.type("for i in range(2):"); await p.keyboard.press("Enter"); await p.keyboard.type("print(i)"); await pret(); await p.keyboard.press("Control+Enter");
  await p.locator(".res pre", {hasText: "1"}).waitFor(); dire(m, "frappe et indentation automatique", await p.locator(".res pre").textContent() === "0\n1\n");
  await ecrire("t = [1]\nt = t.append(2)\nprint(t[0])"); await clic(/^Exécuter/); await p.locator(".retour.non", {hasText: "None"}).waitFor(); await visuel("erreur");
  await ecrire("while True:\n    x = 1"); await clic(/^Exécuter/); await clic("Arrêter"); await p.locator(".res", {hasText: "Arrêté. Python redémarre"}).waitFor(); await pret();
  await clic(/^Exécuter/); await p.locator(".res", {hasText: "Arrêté après 5 secondes"}).waitFor(); await pret(); dire(m, "boucle infinie : bouton et arrêt automatique", true);
  await p.reload(); await pret(); dire(m, "progression gardée", await p.evaluate(() => LECONS.every(finie)));
  await va("carnet"); await p.locator("h1", {hasText: "Carnet"}).waitFor(); await visuel("carnet"); await va("methode"); await p.locator("h1", {hasText: "Méthode"}).waitFor(); await visuel("methode");
  await va(""); await p.locator("summary", {hasText: "Réglages"}).click();
  const [f] = await Promise.all([p.waitForEvent("download"), clic("Exporter ma progression")]), ici = path.join(CAP, m + "-progression.json"); await f.saveAs(ici);
  await clic("Tout effacer"); await clic("Confirmer"); await p.waitForFunction(() => !LECONS.some(finie));
  await p.locator("input[type=file]").setInputFiles(ici); await p.waitForFunction(() => LECONS.every(finie)); dire(m, "export, effacement, import", true);
  await p.evaluate(() => { for (const k in etat.cartes) etat.cartes[k].du = auj(); sauver(); }); await va("revision");
  for (let i = 0; i < 6; i++) { if (await p.locator(".opt").count()) await p.locator(".opt").first().click(); else await clic("Je ne sais pas"); if (!i) await visuel("revision"); await clic(/Suivante|Voir le résultat/); }
  dire(m, "révision de 6 cartes", await p.locator("h2", {hasText: "sur 6"}).count() === 1);
  panne = true; await va("libre"); await p.reload(); await p.locator(".panne").waitFor(); panne = false; await clic("Relancer Python"); await pret(); dire(m, "panne réseau puis relance", true);
  await c.close();
}

// Réglages d'affichage : de vrais clics, puis chaque écran dans les deux thèmes et les trois tailles.
async function affichage(b, m, options) {
  const c = await b.newContext({...options, colorScheme: "light"}); await c.route("https://cdn.jsdelivr.net/**", r => r.abort());
  await c.route(SITE + "**", r => r.fulfill({body: fs.readFileSync(path.join(R, "index.html")), contentType: "text/html; charset=utf-8"}));
  const p = await c.newPage(); p.setDefaultTimeout(10000); p.on("pageerror", e => dire(m, "erreur JavaScript : " + e.message, false));
  const clic = n => p.getByRole("button", {name: n, exact: true}).click(), donnees = k => p.evaluate(k => document.documentElement.dataset[k], k);
  await p.goto(SITE);
  // Une sauvegarde d'avant les réglages doit rester lisible.
  await p.evaluate(m => { const v = {...vide(), mode: m}; delete v.affichage; v.lecons = {"m1-l1": {cours: true, qcm: {0: {juste: true, essais: 1}}, ex: {}, bilan: "x", derniere: "qcm"}}; v.erreurs = [{type: "NameError", texte: "print(a)", code: "print(a)", ligne: 1, aide: "Aide", brut: "NameError", nb: 1, vu: auj(), boite: 1, du: auj(), maj: 1}]; localStorage.setItem("pyterrain", JSON.stringify(v)); }, m);
  await p.reload(); dire(m, "ancienne sauvegarde : thème sombre, leçon gardée", await donnees("theme") === "sombre" && await p.evaluate(() => etat.lecons["m1-l1"].cours));
  await p.locator("summary", {hasText: "Réglages"}).click();
  await clic("Comme l'appareil"); dire(m, "thème de l'appareil", await donnees("theme") === "clair");
  await p.emulateMedia({colorScheme: "dark"}); await p.waitForFunction(() => document.documentElement.dataset.theme === "sombre"); dire(m, "suit l'appareil en direct", true);
  await clic("Clair"); await clic("Grande"); await p.reload();
  dire(m, "réglages gardés après rechargement", await donnees("theme") === "clair" && await donnees("taille") === "grand");
  dire(m, "taille du texte", await p.evaluate(() => getComputedStyle(document.body).fontSize) === "20.4px");
  if (m === "pc") {
    const largeur = {};
    for (const [v, n] of [["cours", "Cours plus large"], ["normal", "Équilibrées"], ["code", "Code plus large"]]) {
      await p.evaluate(() => { location.hash = "#/"; }); await p.locator("summary", {hasText: "Réglages"}).click(); await clic(n);
      await p.evaluate(() => { location.hash = "#/m1-l2/cours"; }); await p.locator(".double .texte").waitFor(); largeur[v] = (await p.locator(".double .texte").boundingBox()).width;
    }
    dire(m, "colonnes " + JSON.stringify(largeur), largeur.cours > largeur.normal && largeur.normal > largeur.code);
  } else dire(m, "colonnes masquées sur téléphone", await p.getByRole("button", {name: "Code plus large"}).count() === 0);
  await p.evaluate(() => { const l = lecon("m1-l1"), s = suivi("m1-l1"); s.cours = true; l.qcm.forEach((_, i) => { s.qcm[i] = {juste: true, essais: 1}; }); for (const k of ["reparer", "ecrire"]) suiviEx("m1-l1", k).reussi = true; suiviExo("projet-1").reussi = true; creerCartes(); });
  for (const theme of ["clair", "sombre"]) for (const taille of ["petit", "normal", "grand"]) {
    await p.evaluate(a => { etat.affichage = a; appliquerAffichage(); }, {theme, taille, colonnes: "normal"});
    const mauvais = [];
    for (const h of ["", "m1-l1/cours", "m1-l1/qcm", "m1-l1/reparer", "m1-l1/bilan", "m5-l1/bilan", "m5-l2/cours", "m5-l4/ecrire", "projet/5", "controle/1", "projet/2", "defi/1", "revision", "express", "cartes", "ordre", "carnet", "methode", "ordinateur", "script", "entretien", "memoire/1", "installer", "libre"]) {
      await p.evaluate(h => { location.hash = "#/" + h; }, h); await p.waitForTimeout(40);
      if (!h) await p.evaluate(() => document.querySelectorAll("details").forEach(d => { d.open = true; }));
      if (m === "tel" && h === "libre") { const x = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".ed textarea")).fontSize)); if (x < 16) mauvais.push("éditeur trop petit"); }
      const aligne = await p.evaluate(() => { const t = document.querySelector(".ed textarea"); return !t || ["fontSize", "lineHeight"].every(k => ["num", "sous"].every(c => getComputedStyle(document.querySelector("." + c))[k] === getComputedStyle(t)[k])); });
      if (!aligne) mauvais.push(h + " éditeur désaligné");
      const r = await p.evaluate(controleVisuel); if (r.length) mauvais.push(h + " : " + r.join(" | "));
      if (["", "m1-l1/cours"].includes(h)) await p.screenshot({path: path.join(CAP, `${m}-${theme}-${taille}-${h ? "cours" : "accueil"}.png`)});
    }
    dire(m, `24 écrans, thème ${theme}, taille ${taille} ${mauvais.join(" ; ")}`, !mauvais.length);
  }
  await c.close();
}

// S'entraîner : express, cartes à écrire et remise en ordre, avec de vrais clics.
async function entrainement(b, m, options) {
  const c = await b.newContext(options);
  await c.route("https://cdn.jsdelivr.net/**", r => { const n = r.request().url().split("/full/")[1]; return r.fulfill({body: fs.readFileSync(path.join(P, n)), contentType: TYPES[path.extname(n)] || "application/octet-stream", headers: {"access-control-allow-origin": "*"}}); });
  await c.route(SITE + "**", r => r.fulfill({body: fs.readFileSync(path.join(R, "index.html")), contentType: "text/html; charset=utf-8"}));
  const p = await c.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", e => dire(m, "erreur JavaScript : " + e.message, false));
  const clic = n => p.getByRole("button", {name: n}).filter({visible: true}).first().click(), va = h => p.evaluate(h => { location.hash = "#/" + h; }, h);
  const visuel = async nom => { const r = await p.evaluate(controleVisuel); dire(m, "visuel " + nom + " " + r.join(" | "), !r.length); await p.screenshot({path: path.join(CAP, `${m}-${nom}.png`), fullPage: true}); };
  const finir = ids => p.evaluate(ids => { for (const id of ids) { const l = lecon(id), s = suivi(id); s.cours = true; l.qcm.forEach((_, i) => { s.qcm[i] = {juste: true, essais: 1}; }); for (const k of ["reparer", "ecrire"]) suiviEx(id, k).reussi = true; } creerCartes(); sauver(); }, ids);
  await p.goto(SITE); await p.evaluate(m => { etat.mode = m; sauver(); afficher(); }, m);
  dire(m, "rien à entraîner sans leçon terminée", await p.getByText("Cartes à écrire").count() === 0);
  for (const h of ["express", "cartes", "ordre"]) { await va(h); await p.locator("h2", {hasText: "Termine d'abord une leçon"}).waitFor(); }
  const egal = await p.evaluate(() => [["print('a')", 'print( "a" )'], ["x=3", "x  =  3 # ok"], ["if n>1 :\n    print(n)", "if n > 1:\n    print(n)\n\n"], ["print(“a”)", 'print("a")'], ["print(t[ : 2 ])", "print(t[:2])"]].every(([a, b]) => memeCode(a, b))
    && ![["print('A')", 'print("a")'], ["print('a b')", "print('ab')"], ["if n > 1:\nprint(n)", "if n > 1:\n    print(n)"], ["notok", "not ok"], ["print('#')", "print('')"]].some(([a, b]) => memeCode(a, b)));
  dire(m, "comparaison de codes", egal);
  await finir(["m1-l1"]); await va("");
  await p.getByText("Cartes à écrire").waitFor(); await visuel("entrainement-accueil");
  // En avance : une bonne réponse ne repousse rien.
  await clic(/^Cartes à écrire/); await p.getByText("Carte 1 sur 3").waitFor(); const avant = await p.evaluate(() => JSON.stringify(etat.cartes)); await visuel("carte");
  const nb = await p.evaluate(() => file.cartes.length);
  for (let i = 0; i < nb; i++) {
    const [r, attendu] = await p.evaluate(() => [file.cartes[file.i].f.reponses[0], file.i]); await p.locator(".ed textarea").fill(r.replaceAll('"', "'"));
    await clic("Comparer"); await p.locator(".tete", {hasText: "Exact"}).waitFor(); await clic(/Suivante|Voir le résultat/); if (attendu !== i) dire(m, "ordre des cartes", false);
  }
  await p.locator("h2", {hasText: `${nb} sur ${nb}`}).waitFor(); dire(m, `${nb} cartes justes, calendrier inchangé`, avant === await p.evaluate(() => JSON.stringify(etat.cartes)));
  // Cartes dues : juste, différent mais équivalent, différent et faux, je ne sais pas.
  await finir(["m1-l2", "m1-l3"]); await p.evaluate(() => { for (const k in etat.cartes) if (k.startsWith("fiche/")) Object.assign(etat.cartes[k], {du: auj(), boite: 2}); sauver(); });
  await va(""); await clic(/9 à revoir/); await p.getByText("Carte 1 sur 8").waitFor(); const cles = await p.evaluate(() => file.cartes.map(x => "fiche/" + x.f.id));
  await p.locator(".ed textarea").fill(await p.evaluate(() => file.cartes[0].f.reponses[0])); await clic("Comparer"); await clic("Suivante");
  await p.locator(".ed textarea").fill("autre = 1"); await clic("Comparer"); await visuel("carte-ecart"); await clic("Oui, même résultat");
  await p.getByText("Carte 3 sur 8").waitFor(); await p.locator(".ed textarea").fill("autre = 1"); await clic("Comparer"); await clic("Non, à revoir");
  await p.getByText("Carte 4 sur 8").waitFor(); await clic("Je ne sais pas"); await clic("Suivante");
  const suite = await p.evaluate(cles => cles.slice(0, 4).map(k => [etat.cartes[k].boite, etat.cartes[k].du === plus(auj(), INTERVALLES[etat.cartes[k].boite - 1])]), cles);
  dire(m, "espacement des cartes " + JSON.stringify(suite), JSON.stringify(suite) === "[[3,true],[3,true],[1,true],[1,true]]");
  // La révision du jour en contient deux au plus.
  await p.evaluate(() => { for (const k in etat.cartes) etat.cartes[k].du = auj(); sauver(); }); await va("revision"); await p.locator("h1", {hasText: "Révision"}).waitFor();
  const types = await p.evaluate(() => file.cartes.map(x => x.type)); dire(m, "révision du jour mélangée", types.length === 6 && types.filter(x => x === "fiche").length === 2);
  for (const t of types) { if (t === "qcm") await p.locator(".opt").first().click(); else await clic("Je ne sais pas"); await clic(/Suivante|Voir le résultat/); }
  await p.locator("h2", {hasText: "sur 6"}).waitFor();
  // Express : seulement les leçons terminées, et une nouvelle série ensuite.
  await va("express"); await p.locator("h1", {hasText: "Express"}).waitFor(); dire(m, "express limité aux leçons terminées", await p.evaluate(() => file.cartes.length === 5 && file.cartes.every(x => finie(lecon(x.k.split("/")[0])))));
  for (let i = 0; i < 5; i++) { await p.locator(".opt").first().click(); await clic(/Suivante|Voir le résultat/); }
  await clic("Encore une série"); await p.getByText("Question 1 sur 5").waitFor();
  // Remise en ordre : toutes les leçons, sept programmes, dont un raté.
  await finir(D.lecons.map(l => l.id)); await p.waitForFunction(() => py.etat === "pret"); await va("ordre");
  const faits = new Set();
  for (let k = 0; k < 7; k++) {
    await p.locator("h1", {hasText: "Remettre en ordre"}).waitFor();
    const consigne = await p.locator(".texte > p").nth(1).innerText();
    const x = [...D.lecons.flatMap(l => [l.reparer, l.ecrire]), ...D.reserve].find(x => x.consigne.replace(/[`\s\u00a0]/g, "") === consigne.replace(/[\s\u00a0]/g, ""));
    if (!x) { dire(m, "consigne introuvable : " + consigne, false); break; }
    faits.add(consigne); const lignes = x.solution.split("\n").filter(l => l.trim() && !l.trim().startsWith("#"));
    const poser = async t => { const zone = p.getByRole("group", {name: "Lignes à placer"}).getByRole("button"), i = (await zone.allTextContents()).indexOf(t.trim()); await zone.nth(i).click(); };
    const decaler = async t => { const zone = p.getByRole("group", {name: "Ton programme"}).locator("[aria-pressed=true]"); for (let g = 0; g < 9; g++) { const y = await zone.textContent(), e = y.length - y.trimStart().length, v = t.length - t.trimStart().length; if (e === v) break; await clic(e < v ? "Décaler à droite" : "Décaler à gauche"); } };
    for (const [i, t] of lignes.entries()) { await poser(t); await decaler(t); if (!k && i === 1) await visuel("ordre"); }
    if (!k) { // une ligne déplacée puis remise, une ligne retirée puis reposée
      await clic("Monter"); await clic("Vérifier"); await p.locator(".retour").last().waitFor(OUTILS);
      if (await p.locator(".retour.non").count()) { await visuel("ordre-rate"); await clic("Descendre"); await clic("Retirer"); await poser(lignes.at(-1)); await decaler(lignes.at(-1)); await clic("Vérifier"); }
    } else await clic("Vérifier");
    await p.locator(".retour.ok").waitFor(OUTILS); if (k === 1) await visuel("ordre-reussi"); await clic("Un autre programme");
  }
  dire(m, `${faits.size} programmes remis en ordre, tous différents`, faits.size === 7);
  await c.close();
}

// Module 5 : fichiers, pandas, graphiques, et ce qui se passe quand cela tourne mal.
async function donnees(b, m, options) {
  const c = await b.newContext({...options, acceptDownloads: true}); let panne = true, lent = 0;
  await c.route("https://cdn.jsdelivr.net/**", async r => { const n = r.request().url().split("/full/")[1]; if (n.endsWith(".whl") && panne) return r.abort(); if (n.startsWith("pandas") && lent) await new Promise(ok => setTimeout(ok, lent)); return r.fulfill({body: fs.readFileSync(path.join(P, n)), contentType: TYPES[path.extname(n)] || "application/octet-stream", headers: {"access-control-allow-origin": "*"}}); });
  await c.route(SITE + "**", r => r.fulfill({body: fs.readFileSync(path.join(R, "index.html")), contentType: "text/html; charset=utf-8"}));
  const p = await c.newPage(); p.setDefaultTimeout(30000); p.on("pageerror", e => dire(m, "erreur JavaScript : " + e.message, false));
  const clic = n => p.getByRole("button", {name: n}).filter({visible: true}).first().click(), pret = () => p.waitForFunction(() => py.etat === "pret");
  const visuel = async nom => { const r = await p.evaluate(controleVisuel); dire(m, "visuel " + nom + " " + r.join(" | "), !r.length); await p.screenshot({path: path.join(CAP, `${m}-${nom}.png`)}); };
  const code = async s => { if (m === "tel") await p.locator(".onglets button", {hasText: "Code"}).click(); await p.locator(".ed textarea").fill(s); await pret(); };
  await p.goto(SITE); await p.evaluate(m => { etat.mode = m; sauver(); location.hash = "#/m5-l4/ecrire"; }, m); await p.locator("h2", {hasText: "À toi d'écrire"}).waitFor();
  const x = D.lecons.at(-1).ecrire, ok = p.locator(".res .retour.ok"), non = p.locator(".res .retour.non");
  await code(x.solution); await clic("Valider"); await p.locator(".res", {hasText: "n'ont pas pu se charger"}).waitFor(); dire(m, "outils bloqués : message clair", true);
  // Un chargement plus long que les 5 secondes du chronomètre ne doit pas être interrompu.
  panne = false; lent = 6500; await pret(); await clic("Valider"); await p.locator(".res", {hasText: "Chargement des outils"}).waitFor(); await ok.waitFor(); lent = 0;
  dire(m, "chargement lent non interrompu, graphique affiché", await p.locator(".graphe").evaluate(i => i.complete && i.naturalWidth > 300)); await p.locator(".graphe").scrollIntoViewIfNeeded(); await visuel("graphique");
  const t = Date.now(); await code(x.solution + "\n"); await clic("Valider"); await ok.waitFor(); await pret(); dire(m, `validation suivante en ${Date.now() - t} ms`, Date.now() - t < 4000);
  await code(x.solution.replace(/plt.title.*\n/, "")); await clic("Valider"); await non.waitFor(); dire(m, "titre manquant signalé, image montrée", (await non.textContent()).includes("titre") && await p.locator(".graphe").count() === 1); await visuel("graphique-refuse");
  await code("import pandas as pd\nwhile True:\n    x = 1"); await clic(/^Exécuter/); await p.locator(".res", {hasText: "Arrêté après 5 secondes"}).waitFor(); await pret();
  await code(x.solution); await clic("Valider"); await ok.waitFor(); dire(m, "boucle infinie, puis outils rechargés", true);
  await p.evaluate(() => { location.hash = "#/m5-l2/bilan"; }); await p.locator(".ordi").waitFor();
  for (const [i, nom] of ["meteo.csv", "tableau.py"].entries()) { const [f] = await Promise.all([p.waitForEvent("download"), clic(i ? "Enregistrer tableau.py" : "Enregistrer ce fichier")]); const o = D.lecons[17].ordi; dire(m, "téléchargement " + nom, f.suggestedFilename() === nom && fs.readFileSync(await f.path(), "utf8") === (i ? o.code : o.fichiers[nom])); }
  await clic("Je l'ai fait sur mon ordinateur"); await p.reload(); await p.getByRole("button", {name: /Fait sur mon ordinateur/}).waitFor(); dire(m, "étape sur l'ordinateur gardée", true);
  await c.close();
}

// Ordinateur : deux zones qui défilent au plus, graphique entier, boutons toujours visibles.
async function ergonomie(b, m) {
  if (m === "tel") return;
  for (const [l, h] of [[1920, 900], [1366, 650]]) {
    const c = await b.newContext({viewport: {width: l, height: h}}), n = `${l}x${h}`;
    await c.route("https://cdn.jsdelivr.net/**", r => { const f = r.request().url().split("/full/")[1]; return r.fulfill({body: fs.readFileSync(path.join(P, f)), contentType: TYPES[path.extname(f)] || "application/octet-stream", headers: {"access-control-allow-origin": "*"}}); });
    await c.route(SITE + "**", r => r.fulfill({body: fs.readFileSync(path.join(R, "index.html")), contentType: "text/html; charset=utf-8"}));
    const p = await c.newPage(); p.setDefaultTimeout(30000); p.on("pageerror", e => dire(n, "erreur JavaScript : " + e.message, false));
    const pret = () => p.waitForFunction(() => py.etat === "pret"), entier = s => p.locator(s).last().evaluate(e => { const r = e.getBoundingClientRect(), a = document.querySelector(".atelier").getBoundingClientRect(), k = document.querySelector(".cmd").getBoundingClientRect(); return r.height > 0 && r.top >= k.bottom - 1 && r.bottom <= a.bottom + 1; });
    const boutons = () => p.locator(".cmd").evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; });
    await p.goto(SITE); await p.evaluate(() => { etat.mode = "pc"; sauver(); location.hash = "#/m5-l4/cours"; }); await pret(); await p.locator(".cmd .btn").first().click(); await p.locator(".graphe").waitFor(); await p.waitForTimeout(150);
    const zones = await p.evaluate(() => [...document.querySelectorAll("#app *")].filter(e => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.className || e.tagName));
    dire(n, "zones qui défilent : " + zones.join(", "), zones.length <= 2 && zones.every(z => ["texte", "atelier"].includes(z)));
    dire(n, "graphique entier et boutons visibles", await entier(".graphe") && await boutons()); await p.screenshot({path: path.join(CAP, `ergo-${n}.png`)});
    if (h === 900) dire(n, "code et graphique visibles ensemble, sans défiler", await p.locator(".atelier").evaluate(e => e.scrollHeight <= e.clientHeight + 1));
    await p.evaluate(() => { location.hash = "#/m5-l4/ecrire"; }); await p.locator("h2", {hasText: "À toi d'écrire"}).waitFor(); await p.locator(".ed textarea").fill(D.lecons.at(-1).ecrire.solution.replace(/plt.title.*\n/, "")); await pret(); await p.locator(".cmd .btn").nth(1).click(); await p.locator(".retour.non").waitFor(); await p.waitForTimeout(150);
    dire(n, "message d'erreur visible en premier", await p.locator(".retour.non").evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= document.querySelector(".cmd").getBoundingClientRect().bottom - 1 && r.bottom <= innerHeight; })); await p.screenshot({path: path.join(CAP, `ergo-refus-${n}.png`)});
    // Un programme de 50 lignes : tout s'affiche, le curseur reste visible en écrivant, les boutons aussi.
    await p.evaluate(() => { location.hash = "#/libre"; }); await p.locator("h1", {hasText: "Essai libre"}).waitFor(); await p.locator(".ed textarea").fill(Array.from({length: 50}, (_, i) => "x = " + i).join("\n")); await p.keyboard.press("Control+End"); await p.keyboard.type("\nprint(x)");
    const fin = await p.evaluate(() => { const t = document.querySelector(".ed textarea"), r = t.getBoundingClientRect(), y = r.top + 12 + 51 * parseFloat(getComputedStyle(t).lineHeight), k = document.querySelector(".cmd").getBoundingClientRect(); return {entier: t.scrollHeight <= t.clientHeight + 1, ligne: y - 20 > 60 && y <= k.top + 1}; });
    dire(n, "programme long " + JSON.stringify(fin), fin.entier && fin.ligne && await boutons());
    await pret(); await p.keyboard.press("Control+Enter"); await p.locator(".res pre", {hasText: "49"}).waitFor(); await pret(); dire(n, "résultat visible après un programme long", await entier(".res pre") && await boutons());
    await c.close();
  }
}

// V0.11 : échéance, copie de la progression, ordre de l'accueil, QCM lisible, page de dépannage.
async function accueil(b, m, options) {
  const c = await b.newContext({...options, acceptDownloads: true}); await c.route("https://cdn.jsdelivr.net/**", r => r.abort());
  await c.route(SITE + "**", r => r.fulfill({body: fs.readFileSync(path.join(R, "index.html")), contentType: "text/html; charset=utf-8"}));
  const p = await c.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", e => dire(m, "erreur JavaScript : " + e.message, false));
  await p.clock.setFixedTime(new Date("2026-12-24T12:00:00"));
  const clic = n => p.getByRole("button", {name: n, exact: true}).filter({visible: true}).first().click(), rythme = () => p.locator(".rythme").textContent(), copie = () => p.locator(".copie").count();
  const visuel = async nom => { const r = await p.evaluate(controleVisuel); dire(m, "visuel " + nom + " " + r.join(" | "), !r.length); await p.screenshot({path: path.join(CAP, `${m}-${nom}.png`)}); };
  // Une sauvegarde de la V0.10, sans échéance ni copie.
  await p.goto(SITE); await p.evaluate(m => { const v = {...vide(), mode: m}; for (const k of ["echeance", "copie", "plusTard"]) delete v[k]; v.jours = {"2026-12-22": {nouv: true}, "2026-12-23": {nouv: true}}; localStorage.setItem("pyterrain", JSON.stringify(v)); }, m); await p.reload();
  dire(m, "rythme : " + await rythme(), (await rythme()).startsWith("Vise 5 étapes par semaine pour finir le 07/02.") && await copie() === 0);
  await p.evaluate(() => { const l = lecon("m1-l1"), s = suivi("m1-l1"); s.cours = true; l.qcm.forEach((_, i) => { s.qcm[i] = {juste: true, essais: 1}; }); for (const k of ["reparer", "ecrire"]) suiviEx("m1-l1", k).reussi = true; creerCartes(); noterJour("nouv"); afficher(); });
  dire(m, "S'entraîner avant le parcours", await p.evaluate(() => { const h = [...document.querySelectorAll("h2")].map(x => x.textContent); return h.indexOf("S'entraîner") > 0 && h.indexOf("S'entraîner") < h.indexOf("Ton parcours"); }));
  dire(m, "copie proposée après trois jours", await copie() === 1); dire(m, "texte du rappel assez large", (await p.locator(".copie > div").first().boundingBox()).width >= 260); await visuel("accueil-copie");
  await clic("Plus tard"); const cache = await copie() === 0; await p.clock.setFixedTime(new Date("2026-12-27T12:00:00")); await p.reload(); dire(m, "« Plus tard » attend trois jours", cache && await copie() === 1);
  const [f] = await Promise.all([p.waitForEvent("download"), clic("Enregistrer")]); const j = JSON.parse(fs.readFileSync(await f.path(), "utf8"));
  dire(m, "copie complète, puis plus de rappel", j.lecons["m1-l1"].cours && j.copie === "2026-12-27" && await copie() === 0);
  await p.clock.setFixedTime(new Date("2027-01-04T12:00:00")); await p.reload(); const rien = await copie() === 0; await p.evaluate(() => { noterJour("nouv"); afficher(); }); dire(m, "rappel une semaine après, seulement si tu as travaillé", rien && await copie() === 1);
  await p.locator("summary", {hasText: "Réglages"}).click(); await p.locator("#echeance").fill("2027-01-20"); dire(m, "échéance proche : " + await rythme(), (await rythme()).startsWith("Il reste 16 jours"));
  await p.reload(); dire(m, "échéance gardée", (await rythme()).startsWith("Il reste 16 jours")); await p.locator("summary", {hasText: "Réglages"}).click(); await visuel("reglages-echeance");
  await p.locator("#echeance").fill(""); dire(m, "sans échéance, rien ne s'affiche", await p.locator(".rythme").count() === 0);
  // QCM : l'explication ne doit jamais finir sous le bouton du bas.
  await p.evaluate(() => { location.hash = "#/m1-l4/qcm"; }); await p.locator("section.q").first().waitFor(); const caches = [];
  for (const [i, q] of D.lecons[3].qcm.entries()) { await p.locator("section.q").nth(i).locator(".opt").nth(q.bonne).click(); const v = await p.locator("section.q").nth(i).locator(".retour").evaluate(e => e.getBoundingClientRect().bottom <= document.querySelector(".pied").getBoundingClientRect().top + 1); if (!v) caches.push(i + 1); }
  dire(m, "explications du QCM visibles " + caches.join(), !caches.length); dire(m, "réponses non choisies lisibles", await p.evaluate(() => [...document.querySelectorAll(".opt:disabled")].every(e => getComputedStyle(e).opacity === "1"))); await visuel("qcm-lisible");
  await p.evaluate(() => { location.hash = "#/m5-l1/bilan"; }); await clic("Ça ne marche pas ?"); await p.locator("h1", {hasText: "Sur mon ordinateur"}).waitFor(); await p.locator(".panne-ordi summary").nth(3).click(); dire(m, "page de dépannage", await p.getByText("py -m pip install pandas matplotlib").isVisible()); await visuel("depannage");
  await c.close();
}

// V0.12 : erreurs en anglais, exercices sans résultat donné, fichier à nettoyer, installation de Python, script final.
async function autonomie(b, m, options) {
  const c = await b.newContext({...options, acceptDownloads: true});
  await c.route("https://cdn.jsdelivr.net/**", r => { const n = r.request().url().split("/full/")[1]; return r.fulfill({body: fs.readFileSync(path.join(P, n)), contentType: TYPES[path.extname(n)] || "application/octet-stream", headers: {"access-control-allow-origin": "*"}}); });
  await c.route(SITE + "**", r => r.fulfill({body: fs.readFileSync(path.join(R, "index.html")), contentType: "text/html; charset=utf-8"}));
  const p = await c.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", e => dire(m, "erreur JavaScript : " + e.message, false));
  const clic = n => p.getByRole("button", {name: n, exact: true}).filter({visible: true}).first().click(), pret = () => p.waitForFunction(() => py.etat === "pret", null, OUTILS), va = h => p.evaluate(h => { location.hash = "#/" + h; }, h);
  const visuel = async nom => { const r = await p.evaluate(controleVisuel); dire(m, "visuel " + nom + " " + r.join(" | "), !r.length); await p.screenshot({path: path.join(CAP, `${m}-${nom}.png`)}); };
  const onglet = async n => { if (m === "tel") await p.locator(".onglets button").nth(n).click(); };
  const essayer = async (code, bouton) => { await onglet(1); await p.locator(".ed textarea").fill(code); await pret(); await clic(bouton); await p.locator(".res .retour").first().waitFor(OUTILS); await pret(); };
  const L = id => D.lecons.find(l => l.id === id), prevoir = async t => { await onglet(0); await p.getByLabel("Ton calcul à la main").fill(t); };
  // Une sauvegarde de la V0.11, sans script.
  await p.goto(SITE); await p.evaluate(m => { const v = {...vide(), mode: m}; delete v.script; v.lecons = {"m1-l1": {cours: true, qcm: {}, ex: {}, bilan: "", derniere: "qcm"}}; localStorage.setItem("pyterrain", JSON.stringify(v)); }, m); await p.reload();
  dire(m, "31 étapes, ancienne progression gardée", await p.getByText("0 étape sur 31").count() === 1 && await p.evaluate(() => etat.lecons["m1-l1"].cours)); await p.locator(".script").scrollIntoViewIfNeeded(); await visuel("accueil-script");
  await va("m1-l2/ecrire"); await p.locator(".ed").waitFor({state: "attached"}); await essayer("print(a)", "Valider"); dire(m, "module 1 : erreur expliquée en français", await p.locator(".res .trace").count() === 0 && await p.locator(".res", {hasText: "Python ne connaît pas"}).count() === 1);
  await va("m3-l3/ecrire"); await p.getByLabel("Ton calcul à la main").waitFor({state: "attached"}); await essayer("print(a)", "Valider");
  const trace = await p.locator(".res .trace").textContent(), aide = p.locator(".res .retour details p"), cache = !await aide.isVisible(); await visuel("erreur-anglais"); await p.locator(".res summary").click();
  dire(m, "module 3 : erreur en anglais, explication derrière un bouton", trace.includes('File "programme.py", line 1') && trace.endsWith("NameError: name 'a' is not defined") && cache && await aide.isVisible());
  await va("m5-l5/ecrire"); await p.locator("h2", {hasText: "À toi d'écrire"}).waitFor(); await p.locator(".texte", {hasText: "article;poids"}).waitFor({state: "attached"});
  const faux = "print(1)\nprint(3)", diag = () => p.locator(".diagnostic").textContent();
  await visuel("sans-resultat"); await essayer(faux, "Valider"); dire(m, "résultat non dévoilé, calcul demandé", (await diag()).startsWith("Note d'abord") && !await p.locator(".res").getByText("Attendu").count());
  await prevoir("1\n3"); await essayer(faux, "Valider"); dire(m, "calcul à la main faux", (await diag()).includes("ne correspond pas non plus"));
  await prevoir("1\n2,0"); await essayer(faux, "Valider"); dire(m, "calcul à la main juste", (await diag()).includes("L'erreur est dans le code")); await visuel("diagnostic");
  await p.reload(); await p.locator(".ed").waitFor({state: "attached"}); dire(m, "calcul gardé après rechargement", await p.getByLabel("Ton calcul à la main").inputValue() === "1\n2,0");
  await essayer(L("m5-l5").ecrire.solution, "Valider"); dire(m, "bonne réponse acceptée", await p.locator(".res .retour.ok").count() === 1);
  await va("m5-l5/reparer"); await p.locator("h2", {hasText: "Répare ce code"}).waitFor(); await essayer(L("m5-l5").reparer.code, "Valider"); await p.locator(".res summary").click(); dire(m, "colonne lue comme du texte : l'aide cite decimal", (await p.locator(".res .retour details").textContent()).includes("decimal")); await visuel("erreur-decimal");
  await va("m1-l4/bilan"); const [f] = await Promise.all([p.waitForEvent("download"), clic("Enregistrer premier.py")]); dire(m, "Python à installer dès le module 1", fs.readFileSync(await f.path(), "utf8") === L("m1-l4").ordi.code); await p.locator(".ordi").scrollIntoViewIfNeeded(); await visuel("installer");
  // Script final : cocher, noter, télécharger, exporter puis importer.
  await va("script"); await p.locator("h1", {hasText: "Ton script final"}).waitFor(); await visuel("script"); await p.getByLabel("Ma question et mon fichier").fill("Pleut-il plus en hiver ?"); await clic("Marquer comme fait");
  const une = await p.getByText("1 étape sur 8").count() === 1; await p.reload(); await p.locator(".etape-script").first().waitFor();
  dire(m, "étape cochée et gardée, la suivante s'ouvre", une && await p.locator(".etape-script").nth(1).getAttribute("open") !== null && await p.getByLabel("Ma question et mon fichier").inputValue() === "Pleut-il plus en hiver ?");
  await p.locator(".etape-script summary").nth(6).click(); const [g] = await Promise.all([p.waitForEvent("download"), clic("Enregistrer README.md")]); dire(m, "modèle de README", fs.readFileSync(await g.path(), "utf8").startsWith("# Titre du projet"));
  dire(m, "import : script et calculs gardés", await p.evaluate(() => { const b = JSON.parse(JSON.stringify(etat)); etat = {...vide(), mode: b.mode}; fusionner(b); return etat.script.fait.sujet && etat.script.idee.startsWith("Pleut") && etat.lecons["m5-l5"].ex.ecrire.prevu === "1\n2,0"; }));
  dire(m, "une progression effacée repart de zéro", await p.evaluate(() => !vide().script.fait.sujet));
  await c.close();
}

// V0.13 : réécrire un projet de mémoire, mode Entretien.
async function oral(b, m, options) {
  const c = await b.newContext(options);
  await c.route("https://cdn.jsdelivr.net/**", r => { const n = r.request().url().split("/full/")[1]; return r.fulfill({body: fs.readFileSync(path.join(P, n)), contentType: TYPES[path.extname(n)] || "application/octet-stream", headers: {"access-control-allow-origin": "*"}}); });
  await c.route(SITE + "**", r => r.fulfill({body: fs.readFileSync(path.join(R, "index.html")), contentType: "text/html; charset=utf-8"}));
  const p = await c.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", e => dire(m, "erreur JavaScript : " + e.message, false));
  const clic = n => p.getByRole("button", {name: n, exact: true}).filter({visible: true}).first().click(), va = h => p.evaluate(h => { location.hash = "#/" + h; }, h);
  const visuel = async nom => { const r = await p.evaluate(controleVisuel); dire(m, "visuel " + nom + " " + r.join(" | "), !r.length); await p.screenshot({path: path.join(CAP, `${m}-${nom}.png`)}); };
  const finir = ids => p.evaluate(ids => { for (const id of ids) { const l = lecon(id), s = suivi(id); s.cours = true; l.qcm.forEach((_, i) => { s.qcm[i] = {juste: true, essais: 1}; }); for (const k of ["reparer", "ecrire"]) suiviEx(id, k).reussi = true; } creerCartes(); sauver(); afficher(); }, ids);
  await p.goto(SITE); await p.evaluate(m => { const v = {...vide(), mode: m}; delete v.oral; localStorage.setItem("pyterrain", JSON.stringify(v)); }, m); await p.reload();
  await va("entretien"); dire(m, "entretien sans leçon : invitation à commencer", await p.getByText("Termine d'abord une leçon").count() === 1); await va("");
  await finir(["m1-l1", "m1-l2", "m1-l3", "m1-l4"]);
  await clic(/^Entretien/); await visuel("entretien"); const vues = [], repondre = async t => { vues.push(await p.locator("h2").textContent()); await clic("J'ai répondu"); if (vues.length === 1) await visuel("entretien-reponse"); await clic(t); };
  await repondre("À retravailler"); for (let i = 0; i < 4; i++) await repondre("À l'aise");
  dire(m, "cinq questions différentes, une à retravailler", new Set(vues).size === 5 && await p.locator("h2", {hasText: "1 réponse à retravailler"}).count() === 1 && await p.getByRole("button", {name: /^Revoir/}).count() === 1); await visuel("entretien-fin");
  await p.reload(); await va(""); await va("entretien"); const d = await p.evaluate(() => questionsEntretien().map(x => x.id)), rate = await p.evaluate(() => Object.keys(etat.oral).find(k => !etat.oral[k].ok));
  dire(m, "la question ratée revient en premier", d[0] === rate);
  dire(m, "questions sur le projet seulement quand le script avance", await p.evaluate(() => { const a = () => Array.from({length: 40}, questionsEntretien).flat().some(x => ["projet", "bloque", "suite"].includes(x.id)); const avant = a(); SCRIPT.slice(0, 6).forEach(x => { etat.script.fait[x.id] = true; }); return !avant && a(); }));
  // De mémoire : une semaine après, page de départ, sans indice, puis comparaison.
  const X = D.projets[1], offre = () => p.getByText(/^De mémoire :/).count();
  await va("memoire/1"); await p.locator(".accueil").waitFor(); dire(m, "réécriture fermée tant que le projet n'est pas réussi", true); await va("");
  await p.evaluate(code => { Object.assign(suiviExo("projet-1"), {code, reussi: true, maj: Date.now() - 6 * 864e5}); afficher(); }, X.solution + "\n# première version"); const tot = await offre() === 0;
  await p.evaluate(() => { etat.exos["projet-1"].maj -= 864e5 * 2; sauver(); afficher(); }); dire(m, "proposée après une semaine, pas avant", tot && await offre() === 1); await visuel("accueil-memoire");
  await clic("Réécrire"); await p.locator("h1", {hasText: "De mémoire"}).waitFor(); await p.locator(".ed textarea").waitFor({state: "attached"});
  dire(m, "code de départ, ni mémo ni indice", await p.locator(".ed textarea").inputValue() === X.code && await p.getByRole("button", {name: "Mémo"}).count() === 0 && await p.getByText(/Voir l'indice/).count() === 0);
  if (m === "tel") await p.locator(".onglets button").nth(1).click(); await p.locator(".ed textarea").fill(X.solution); await p.waitForFunction(() => py.etat === "pret", null, OUTILS); await clic("Valider"); await p.locator(".res .retour.ok").waitFor(OUTILS);
  await p.locator(".res summary").click(); dire(m, "première version à comparer", (await p.locator(".res details").textContent()).includes("première version")); await visuel("memoire");
  dire(m, "projet d'origine intact", (await p.evaluate(() => etat.exos["projet-1"].code)).endsWith("première version")); await clic("Retour à l'accueil"); await p.locator(".accueil").waitFor(); dire(m, "plus proposée une fois réussie", await offre() === 0);
  dire(m, "import : réponses d'entretien gardées", await p.evaluate(() => { const b = JSON.parse(JSON.stringify(etat)); etat = {...vide(), mode: b.mode}; fusionner(b); return Object.keys(etat.oral).length === 5 && etat.exos["memoire-1"].reussi; }));
  await c.close();
}

// V0.13 : hors ligne. Deux vrais serveurs, le site et Python, coupés en cours de test.
async function horsligne(b, m, options) {
  const page = fs.readFileSync(path.join(R, "index.html"), "utf8"), sw = fs.readFileSync(path.join(R, "sw.js"), "utf8"), CDN = "https://cdn.jsdelivr.net/pyodide/v0.29.4/full/";
  let enLigne = page, cassee = "", vus = [];
  const ouvrir = f => new Promise(ok => { const s = http.createServer(f); s.listen(0, "localhost", () => ok(s)); }), url = s => `http://localhost:${s.address().port}/`;
  const python = await ouvrir((q, r) => { const n = path.basename(q.url), f = path.join(P, n); vus.push(n); if (n === cassee || !fs.existsSync(f)) { r.writeHead(404, {"access-control-allow-origin": "*"}); return r.end(); } r.writeHead(200, {"content-type": TYPES[path.extname(n)] || "application/octet-stream", "access-control-allow-origin": "*"}); fs.createReadStream(f).pipe(r); });
  const local = t => t.replaceAll(CDN, url(python)), V = page.match(/name="version" content="([^"]+)"/)[1];
  const site = await ouvrir((q, r) => { const n = q.url.split("?")[0].slice(1); const [corps, type] = !n ? [local(enLigne), "text/html; charset=utf-8"] : n === "sw.js" ? [local(sw), "text/javascript"] : n === "version.json" ? [`{"version":"${V}"}`, "application/json"] : fs.existsSync(path.join(R, n)) ? [fs.readFileSync(path.join(R, n)), n.endsWith("png") ? "image/png" : "application/manifest+json"] : [null]; r.writeHead(corps ? 200 : 404, {"content-type": type || "text/plain", "cache-control": "no-store"}); r.end(corps || ""); });
  const c = await b.newContext(options), p = await c.newPage(); p.setDefaultTimeout(30000); p.on("pageerror", e => dire(m, "erreur JavaScript : " + e.message, false));
  const clic = n => p.getByRole("button", {name: n, exact: true}).filter({visible: true}).first().click();
  const visuel = async nom => { const r = await p.evaluate(controleVisuel); dire(m, "visuel " + nom + " " + r.join(" | "), !r.length); await p.screenshot({path: path.join(CAP, `${m}-${nom}.png`)}); };
  const S = url(site);
  await p.goto(S); await p.evaluate(m => { etat.mode = m; sauver(); location.hash = "#/installer"; }, m); await p.getByText("environ 30 Mo").waitFor();
  const icones = await p.evaluate(async () => { const x = await (await fetch("manifest.webmanifest")).json(); return Promise.all(x.icons.map(async i => { const g = new Image(); g.src = i.src; await g.decode(); return `${g.naturalWidth}x${g.naturalHeight}` === i.sizes; })); }); dire(m, "manifeste et icônes", icones.length === 3 && icones.every(Boolean));
  await visuel("installer-appli");
  cassee = fs.readdirSync(P).find(n => n.startsWith("pytz")); await clic("Préparer le hors ligne"); await p.getByText("n'est pas allé au bout").waitFor(OUTILS); dire(m, "téléchargement incomplet signalé", !await p.evaluate(() => horsLignePret()));
  cassee = ""; await clic("Préparer le hors ligne"); await p.getByText("Prêt. Ferme l'appli").waitFor(OUTILS); dire(m, "hors ligne prêt après un second essai", true);
  // En ligne, une nouvelle version passe avant la copie.
  enLigne = page.replace("<title>PyTerrain</title>", "<title>PyTerrain nouvelle</title>"); await p.reload(); dire(m, "en ligne : la nouvelle page passe avant la copie", await p.title() === "PyTerrain nouvelle" && await p.evaluate(() => !!navigator.serviceWorker.controller));
  await p.waitForFunction(() => py.etat === "pret", null, OUTILS); vus = [];
  for (const s of [site, python]) { s.closeAllConnections(); await new Promise(ok => s.close(ok)); }
  await p.reload(); dire(m, "réseau coupé : la page s'ouvre", await p.title() === "PyTerrain nouvelle"); await p.waitForFunction(() => py.etat === "pret", null, OUTILS);
  await p.evaluate(() => { location.hash = "#/installer"; }); await p.getByText("Prêt. Ferme l'appli").waitFor(); await clic("Lancer le test"); await p.getByRole("button", {name: "Copier le rapport"}).waitFor({timeout: 90000});
  const rapport = await p.locator(".essais li").allTextContents(); dire(m, "réseau coupé : Python, pandas et graphique marchent " + rapport.filter(x => !x.startsWith("OK")).join(" | "), rapport.length === 6 && rapport.every(x => x.startsWith("OK"))); await visuel("appareil");
  await c.close();
}

// Nouvelle version : le bandeau apparaît, se ferme, et recharge vraiment la nouvelle page.
async function maj(b, m, options) {
  const c = await b.newContext(options), page = fs.readFileSync(path.join(R, "index.html"), "utf8"), V = page.match(/name="version" content="([^"]+)"/)[1];
  let enLigne = V, corps = null; await c.route("https://cdn.jsdelivr.net/**", r => r.abort());
  await c.route(SITE + "**", r => r.request().url().includes("version.json") ? (corps === null ? r.fulfill({json: {version: enLigne}}) : r.fulfill({status: 404, body: corps})) : r.fulfill({body: page.replace(`name="version" content="${V}"`, `name="version" content="${enLigne}"`), contentType: "text/html; charset=utf-8"}));
  const p = await c.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", e => dire(m, "erreur JavaScript : " + e.message, false));
  const relire = () => p.evaluate(() => { majVue = 0; return chercherMaj(); }), visible = () => p.locator("#maj").isVisible(), clic = n => p.getByRole("button", {name: n, exact: true}).click();
  await p.goto(SITE); await p.evaluate(m => { etat.mode = m; etat.libre = {code: "print(42)", maj: 1}; sauver(); location.hash = "#/libre"; }, m); await p.locator(".ed").waitFor();
  await relire(); const rien = !await visible();
  enLigne = "0.1"; await relire(); const ancienne = !await visible();
  corps = "<html>"; await relire(); const panne = !await visible(); corps = null;
  dire(m, "pas de bandeau : même version, version plus ancienne, réponse illisible", rien && ancienne && panne);
  const [x, y] = V.split("."); enLigne = `${x}.${+y + 10}`; await relire(); await p.locator("#maj").waitFor();
  const r = await p.evaluate(controleVisuel); await p.screenshot({path: path.join(CAP, m + "-maj.png")});
  const bas = await p.evaluate(() => document.querySelector("#app").getBoundingClientRect().bottom <= innerHeight + 1); dire(m, "bandeau visible sans rien cacher " + r.join(" | "), !r.length && bas);
  await clic("Plus tard"); await relire(); dire(m, "« Plus tard » ne redemande pas", !await visible());
  enLigne = `${x}.${+y + 11}`; await relire(); await Promise.all([p.waitForEvent("load"), clic("Recharger")]); await p.locator(".ed textarea").waitFor();
  dire(m, "rechargement : nouvelle version, code gardé", await p.evaluate(() => VERSION) === enLigne && await p.locator(".ed textarea").inputValue() === "print(42)" && !await visible());
  await c.close();
}
(async () => {
  const b = await chromium.launch();
  // node tests/test_navigateur.js entrainement : une seule partie, pour aller plus vite.
  const parties = Object.entries({parcours, affichage, entrainement, donnees, ergonomie, accueil, autonomie, oral, horsligne, maj}).filter(([n]) => !process.argv[2] || n === process.argv[2]).map(x => x[1]);
  const r = await Promise.allSettled(parties.flatMap(f => [f(b, "pc", {viewport: {width: 1280, height: 800}}), f(b, "tel", devices["Pixel 7"])]));
  for (const x of r) if (x.status === "rejected") dire("", String(x.reason), false);
  await b.close(); console.log(echecs ? `${echecs} échec(s)` : "Tout passe."); process.exit(echecs ? 1 : 0);
})();
