// Vraie page, vrai Pyodide, vrais clics, en affichage PC et téléphone.
// Préparer : npm install --no-save playwright pyodide@0.29.4     Lancer : node tests/test_navigateur.js
// PYODIDE=dossier permet d'indiquer où se trouvent les fichiers de Pyodide.
const {chromium, devices} = require("playwright"), fs = require("fs"), path = require("path");
const R = path.join(__dirname, ".."), P = process.env.PYODIDE || path.join(R, "node_modules/pyodide"), CAP = path.join(__dirname, "captures");
const TYPES = {".js": "text/javascript", ".wasm": "application/wasm", ".zip": "application/zip", ".json": "application/json"};
const D = JSON.parse(fs.readFileSync(path.join(R, "src/contenu.json"), "utf8")), SITE = "https://pyterrain.test/";
fs.mkdirSync(CAP, {recursive: true});
let echecs = 0;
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
    return r.fulfill({body: fs.readFileSync(path.join(P, n)), contentType: TYPES[path.extname(n)], headers: {"access-control-allow-origin": "*"}});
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
    await versCode(); await clic(/^Exécuter/); await clic("Exécuter sans prédire"); await p.locator(".res pre").first().waitFor(); await pret();
    if (m === "tel") await p.locator(".onglets button").first().click();
    await clic("Passer au QCM");
    for (const [i, q] of l.qcm.entries()) await p.locator("section.q").nth(i).locator(".opt").nth(q.bonne).click();
    if (l.id === "m2-l3") await visuel("qcm");
    await clic("Passer à la réparation"); await p.locator("h2", {hasText: "Répare ce code"}).waitFor(); await reussir(l.reparer);
    await clic("Écrire mon propre code"); await p.locator("h2", {hasText: "À toi d'écrire"}).waitFor(); await reussir(l.ecrire);
    if (l.id === "m2-l3") await visuel("reussi");
    await clic("Terminer la leçon"); await p.locator("h2", {hasText: "Leçon terminée"}).waitFor();
  }
  await visuel("bilan");
  dire(m, "16 leçons terminées", await p.evaluate(() => LECONS.every(finie)));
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
  for (let i = 0; i < 6; i++) { await p.locator(".opt").first().click(); if (!i) await visuel("revision"); await clic(/Suivante|Voir le résultat/); }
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
  for (const theme of ["clair", "sombre"]) for (const taille of ["petit", "normal", "grand"]) {
    await p.evaluate(a => { etat.affichage = a; appliquerAffichage(); }, {theme, taille, colonnes: "normal"});
    const mauvais = [];
    for (const h of ["", "m1-l1/cours", "m1-l1/qcm", "m1-l1/reparer", "m1-l1/bilan", "controle/1", "projet/2", "defi/1", "revision", "carnet", "methode", "libre"]) {
      await p.evaluate(h => { location.hash = "#/" + h; }, h); await p.waitForTimeout(40);
      if (!h) await p.evaluate(() => document.querySelectorAll("details").forEach(d => { d.open = true; }));
      if (m === "tel" && h === "libre") { const x = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".ed textarea")).fontSize)); if (x < 16) mauvais.push("éditeur trop petit"); }
      const aligne = await p.evaluate(() => { const t = document.querySelector(".ed textarea"); return !t || ["fontSize", "lineHeight"].every(k => ["num", "sous"].every(c => getComputedStyle(document.querySelector("." + c))[k] === getComputedStyle(t)[k])); });
      if (!aligne) mauvais.push(h + " éditeur désaligné");
      const r = await p.evaluate(controleVisuel); if (r.length) mauvais.push(h + " : " + r.join(" | "));
      if (["", "m1-l1/cours"].includes(h)) await p.screenshot({path: path.join(CAP, `${m}-${theme}-${taille}-${h ? "cours" : "accueil"}.png`)});
    }
    dire(m, `12 écrans, thème ${theme}, taille ${taille} ${mauvais.join(" ; ")}`, !mauvais.length);
  }
  await c.close();
}
(async () => {
  const b = await chromium.launch();
  const r = await Promise.allSettled([parcours(b, "pc", {viewport: {width: 1280, height: 800}}), parcours(b, "tel", devices["Pixel 7"]), affichage(b, "pc", {viewport: {width: 1280, height: 800}}), affichage(b, "tel", devices["Pixel 7"])]);
  for (const x of r) if (x.status === "rejected") dire("", String(x.reason), false);
  await b.close(); console.log(echecs ? `${echecs} échec(s)` : "Tout passe."); process.exit(echecs ? 1 : 0);
})();
