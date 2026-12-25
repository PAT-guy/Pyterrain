"use strict";
const $ = (s, r = document) => r.querySelector(s);
const {modules: MODULES, lecons: LECONS, reserve: RESERVE, projets: PROJETS, controles: CONTROLES, defis: DEFIS, memos: MEMOS, fiches: FICHES, entretien: ENTRETIEN} = JSON.parse($("#contenu").textContent);
const CLE = "pyterrain", DELAI = 5000, ESSAIS_AVANT_SOLUTION = 3;
const ETAPES = [["cours", "Cours"], ["qcm", "QCM"], ["reparer", "Réparer"], ["ecrire", "Écrire"], ["bilan", "Bilan"]];
const BUTS = {cours: "Comprends l'idée, puis essaie.", qcm: "Vérifie que tu as compris, sans écrire de code.", reparer: "Trouve ce qui cloche dans un code presque juste.", ecrire: "Écris le programme toi-même.", bilan: "Explique la notion avec tes mots."};
const COULEURS = ["#812b92", "#34b2c9", "#7fc64e", "#fd9a52", "#e58fb1"];

/* ---------- Petits outils ---------- */
function el(balise, props = {}, ...enfants) {
  const n = document.createElement(balise);
  for (const [k, v] of Object.entries(props)) {
    if (k === "aria-pressed") { n.setAttribute(k, String(!!v)); continue; }
    if (v == null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "class") n.className = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...enfants.flat(3).filter(e => e != null && e !== false && e !== 0));
  return n;
}
// Les passages entre `accents graves` deviennent du code. Jamais de HTML brut.
const fmt = t => t.split(/`([^`]+)`/).map((m, i) => i % 2 ? el("code", {}, m) : m.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0"));
const sansOui = t => t.replace(/^(Oui|Exact)\s*[:,.]?\s*/, "").replace(/^./, c => c.toUpperCase());
// Coloration : textes, mots de Python, fonctions, nombres, commentaires.
const JETONS = /(#.*)|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|\b(for|while|if|elif|else|in|and|or|not|break|continue|import|from|def|return|True|False|None)\b|\b(print|range|len|str|int|float|type|sum|min|max|sorted|round|abs)\b|\b(\d+(?:\.\d+)?)\b/g;
function colorer(code) {
  const r = []; let i = 0;
  for (const m of code.matchAll(JETONS)) {
    if (m.index > i) r.push(code.slice(i, m.index));
    r.push(el("span", {class: ["", "jc", "jt", "jm", "jf", "jn"][m.findIndex((x, k) => k && x != null)]}, m[0]));
    i = m.index + m[0].length;
  }
  r.push(code.slice(i)); return r;
}
const extrait = code => el("pre", {class: "extrait"}, colorer(code));
const sortie = lignes => el("div", {class: "sortie"}, el("span", {}, "À l'écran"), el("pre", {}, lignes.join("\n")));
function comparer(nomA, a, nomB, b) {
  const x = a.split("\n").map(l => l.trimEnd()).filter(Boolean), y = b.split("\n").map(l => l.trimEnd()).filter(Boolean);
  const col = (nom, t, u) => el("div", {}, el("p", {class: "doux"}, nom), el("div", {class: "lignes"}, t.length ? t.map((l, i) => el("div", {class: l.trim() !== (u[i] || "").trim() ? "ecart" : null}, l)) : el("div", {class: "ecart"}, "(rien)")));
  return el("div", {class: "compare"}, col(nomA, x, y), col(nomB, y, x));
}
function anatomie(a) {
  let n = 0;
  const code = a.map(([t, nom]) => nom ? el("mark", {class: t.trim() ? null : "vide"}, t.trim() ? t : "\u00b7".repeat(t.length), el("sup", {}, String(++n))) : t);
  return el("figure", {class: "anatomie"}, el("pre", {}, code), el("ol", {}, a.filter(x => x[1]).map(x => el("li", {}, x[1]))));
}
let avisT;
function avis(t) { $("#avis").textContent = t; clearTimeout(avisT); avisT = setTimeout(() => $("#avis").textContent = "", 4500); }
function confirmer(texte) {
  const d = $("#dlg"); $("p", d).textContent = texte; d.returnValue = "";
  d.showModal();
  return new Promise(r => {
    d.onclick = e => { if (e.target.value) d.close(e.target.value); };
    d.onclose = () => r(d.returnValue === "oui");
  });
}
function telecharger(nom, texte, type) {
  const a = el("a", {href: URL.createObjectURL(new Blob([texte], {type})), download: nom});
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- Dates ---------- */
const jourDe = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const auj = () => jourDe(new Date());
const plus = (j, n) => { const [a, m, d] = j.split("-").map(Number); return jourDe(new Date(a, m - 1, d + n, 12)); };
const lundi = j => { const [a, m, d] = j.split("-").map(Number); return plus(j, -((new Date(a, m - 1, d, 12).getDay() + 6) % 7)); };

/* ---------- Progression ---------- */
const INTERVALLES = [1, 2, 4, 8, 16], SEUIL = 4;
const vide = () => ({version: 1, mode: null, affichage: {}, echeance: "2027-02-28", copie: "", plusTard: "", lecons: {}, libre: {code: "", maj: 0}, exos: {}, cartes: {}, erreurs: [], jours: {}, controles: {}, defis: {}, script: {fait: {}, idee: "", oral: ""}, oral: {}});
let etat = vide(), stockage = true;
try { const s = JSON.parse(localStorage.getItem(CLE)); if (s && s.version === 1) etat = {...vide(), ...s}; } catch { stockage = false; }
function sauver() {
  try { localStorage.setItem(CLE, JSON.stringify(etat)); stockage = true; }
  catch { if (stockage) avis("Ce navigateur refuse la sauvegarde. Exporte ta progression avant de fermer."); stockage = false; }
}
const exoNeuf = () => ({code: null, reussi: false, essais: 0, dernierRate: null, indices: 0, solution: false, maj: 0});
const suivi = id => etat.lecons[id] ??= {cours: false, qcm: {}, ex: {}, bilan: "", derniere: "cours"};
const suiviEx = (id, k) => suivi(id).ex[k] ??= exoNeuf();
const suiviExo = id => etat.exos[id] ??= exoNeuf();
function fait(l, e) {
  const s = etat.lecons[l.id]; if (!s) return false;
  if (e === "cours") return s.cours;
  if (e === "qcm") return l.qcm.every((_, i) => s.qcm[i]?.juste);
  if (e === "bilan") return !!s.bilan.trim();
  return !!s.ex[e]?.reussi;
}
const avancee = l => ["cours", "qcm", "reparer", "ecrire"].filter(e => fait(l, e)).length;
const finie = l => avancee(l) === 4;
const leconsDe = n => LECONS.filter(l => l.module === n);
const lecon = id => LECONS.find(l => l.id === id);
const projetFait = n => !!etat.exos["projet-" + n]?.reussi;
const controleReussi = n => (etat.controles[n]?.meilleur || 0) >= SEUIL;
function noterJour(quoi) { (etat.jours[auj()] ??= {})[quoi] = true; sauver(); }
// Un seul jour manqué est pardonné par semaine.
function serie() {
  let d = auj(), n = 0; const jokers = new Set();
  if (!etat.jours[d]) d = plus(d, -1);
  for (;; d = plus(d, -1)) {
    if (etat.jours[d]) n++;
    else { const s = lundi(d); if (jokers.has(s)) return n; jokers.add(s); }
  }
}
const joursEntre = (a, b) => { const t = j => { const [x, m, d] = j.split("-").map(Number); return Date.UTC(x, m - 1, d); }; return Math.round((t(b) - t(a)) / 864e5); };
// Les trois dernières semaines avant l'échéance sont gardées pour le script personnel.
function rythme(reste) {
  if (!estJour(etat.echeance)) return null;
  const jours = joursEntre(auj(), etat.echeance), utiles = jours - 21, date = j => j.split("-").reverse().slice(0, 2).join("/"), s = n => n > 1 ? "s" : "";
  if (jours < 0) return "L'échéance est passée. Choisis-en une nouvelle dans les réglages.";
  if (!reste) return `Leçons terminées. Il te reste ${jours} jour${s(jours)} pour ton script.`;
  if (utiles < 7) return `Il reste ${jours} jour${s(jours)} avant ton échéance. Priorité au module 5 et à ton script, même si tout n'est pas terminé.`;
  const n = Math.ceil(reste / (utiles / 7));
  return `Vise ${n} étape${s(n)} par semaine pour finir le ${date(plus(etat.echeance, -21))}. Il restera trois semaines pour ton script, avant le ${date(etat.echeance)}.`;
}
// Une copie de la progression est proposée après trois jours de travail, puis chaque semaine travaillée.
function copieConseillee() {
  if (etat.plusTard && joursEntre(etat.plusTard, auj()) < 3) return false;
  const depuis = Object.keys(etat.jours).filter(j => j > etat.copie).length;
  return etat.copie ? depuis > 0 && joursEntre(etat.copie, auj()) >= 7 : depuis >= 3;
}
function exporter() { etat.copie = auj(); sauver(); telecharger("PyTerrain_progression.json", JSON.stringify(etat, null, 1), "application/json"); }

/* Révision espacée : une bonne réponse éloigne la carte, une mauvaise la ramène au lendemain. */
function creerCartes() {
  for (const l of LECONS) if (finie(l)) { etat.lecons[l.id].finie ??= "avant"; l.qcm.forEach((_, i) => etat.cartes[`${l.id}/${i}`] ??= {boite: 1, du: plus(auj(), 1), maj: Date.now()}); }
  for (const f of fichesOuvertes()) etat.cartes["fiche/" + f.id] ??= {boite: 1, du: plus(auj(), 1), maj: Date.now()};
}
// Cartes à écrire : seulement sur les leçons terminées.
const fichesOuvertes = () => FICHES.filter(f => finie(lecon(f.lecon)));
const fichesEnCartes = () => fichesOuvertes().map(f => ({type: "fiche", f, c: etat.cartes["fiche/" + f.id]}));
function noterCarte(c, ok) {
  c.boite = ok ? Math.min(5, c.boite + 1) : 1;
  c.du = plus(auj(), INTERVALLES[c.boite - 1]); c.maj = Date.now();
}
function cartesDues() {
  const t = auj(), tri = (a, b) => a.c.boite - b.c.boite || a.c.du.localeCompare(b.c.du);
  const err = etat.erreurs.filter(e => e.du <= t).map(c => ({type: "erreur", c})).sort(tri).slice(0, 2);
  const q = Object.entries(etat.cartes).filter(([k, c]) => c.du <= t && lecon(k.split("/")[0])).map(([k, c]) => ({type: "qcm", k, c})).sort(tri);
  const fi = fichesEnCartes().filter(x => x.c.du <= t).sort(tri).slice(0, 2);
  return [...q.slice(0, 6 - err.length - fi.length), ...fi, ...err];
}
/* Carnet d'erreurs */
function noterErreur(code, e) {
  if (!e.ligne || /^(TropDeTexte|InputIndisponible)/.test(e.brut)) return;
  const type = e.brut.split(":")[0], deja = etat.erreurs.find(x => x.type === type && x.texte === e.texte);
  if (deja) { deja.nb++; deja.vu = auj(); deja.boite = 1; deja.du = plus(auj(), 1); deja.maj = Date.now(); }
  else etat.erreurs.unshift({type, texte: e.texte, code: code.slice(0, 800), ligne: e.ligne, aide: e.aide, brut: e.brut, nb: 1, vu: auj(), boite: 1, du: plus(auj(), 1), maj: Date.now()});
  etat.erreurs.length = Math.min(etat.erreurs.length, 40);
  sauver();
}
/* Renfort : les exercices de réserve n'apparaissent que là où ça a coincé. */
function fragile(l) {
  const x = Object.values(etat.lecons[l.id]?.ex || {}).some(m => m.essais >= ESSAIS_AVANT_SOLUTION || m.solution);
  return x || !!etat.controles[l.module]?.rates?.includes(l.id);
}
const reserveDe = id => RESERVE.filter(x => x.lecon === id);
const renforts = () => LECONS.filter(fragile).flatMap(l => reserveDe(l.id)).filter(x => !etat.exos[x.id]?.reussi);
function defiDispo() {
  const s = lundi(auj());
  if (Object.values(etat.defis).some(d => lundi(d) === s)) return null;
  const n = MODULES.map(m => m.n).find(n => DEFIS[n] && !etat.defis[n] && leconsDe(n).every(finie));
  return n ? {n, ...DEFIS[n]} : null;
}
// Une semaine après un mini-projet réussi, l'appli propose de le réécrire sans regarder.
const memoireDispo = () => MODULES.map(m => m.n).find(n => projetFait(n) && !etat.exos["memoire-" + n]?.reussi && Date.now() - etat.exos["projet-" + n].maj >= 7 * 864e5);
// Le parcours : leçons, mini-projet, contrôle, puis module suivant.
function nouveaute() {
  for (const {n} of MODULES) {
    const l = leconsDe(n).find(l => !finie(l));
    if (l) return {titre: `Leçon : ${l.titre}`, duree: "10 à 15 min", aller: () => ouvrir(l), commence: avancee(l) > 0};
    if (!projetFait(n)) return {titre: `Mini-projet : ${PROJETS[n].titre}`, duree: "20 à 30 min", aller: () => aller(`#/projet/${n}`), commence: !!etat.exos["projet-" + n]?.code};
    if (!controleReussi(n)) {
      const r = etat.controles[n]?.dernier != null && renforts().find(x => lecon(x.lecon).module === n);
      if (r) return {titre: `Renfort avant de repasser le contrôle : ${r.titre}`, duree: "5 min", aller: () => aller(`#/renfort/${r.id}`)};
      return {titre: `Contrôle du module ${n}`, duree: "15 min", aller: () => aller(`#/controle/${n}`), commence: !!etat.controles[n]?.cours};
    }
  }
  return null;
}
// L'import fusionne : on ne perd jamais une étape réussie, et le plus récent gagne.
function fusionnerExo(z, y) {
  const ok = z.reussi || !!y.reussi;
  if ((+y.maj || 0) > z.maj) Object.assign(z, {code: y.code == null ? null : String(y.code), essais: +y.essais || 0, indices: +y.indices || 0, solution: !!y.solution, prevu: String(y.prevu || ""), maj: +y.maj});
  z.reussi = ok;
}
const estJour = j => /^\d{4}-\d\d-\d\d$/.test(j);
function fusionner(b) {
  if (!b || b.version !== 1 || typeof b.lecons !== "object" || !b.lecons) throw 0;
  for (const l of LECONS) {
    const x = b.lecons[l.id]; if (!x) continue;
    const s = suivi(l.id);
    s.cours ||= !!x.cours;
    if (x.ordi) s.ordi = true;
    if (String(x.bilan || "").length > s.bilan.length) s.bilan = String(x.bilan);
    for (const i in x.qcm || {}) if (!s.qcm[i]?.juste) s.qcm[i] = {juste: !!x.qcm[i].juste, essais: +x.qcm[i].essais || 0};
    for (const k of ["reparer", "ecrire"]) if (x.ex?.[k]) fusionnerExo(suiviEx(l.id, k), x.ex[k]);
  }
  for (const [k, y] of Object.entries(b.exos || {})) fusionnerExo(suiviExo(k), y);
  for (const [k, c] of Object.entries(b.cartes || {})) if (estJour(c.du) && !(etat.cartes[k]?.maj >= c.maj)) etat.cartes[k] = {boite: Math.min(5, Math.max(1, c.boite | 0)), du: c.du, maj: +c.maj || 0};
  for (const e of b.erreurs || []) {
    if (!estJour(e.du) || typeof e.texte !== "string" || typeof e.aide !== "string" || typeof e.code !== "string") continue;
    const i = etat.erreurs.findIndex(x => x.type === e.type && x.texte === e.texte);
    if (i < 0) etat.erreurs.push(e); else if (e.maj > etat.erreurs[i].maj) etat.erreurs[i] = e;
  }
  etat.erreurs.sort((x, y) => y.maj - x.maj); etat.erreurs.length = Math.min(etat.erreurs.length, 40);
  for (const [j, v] of Object.entries(b.jours || {})) if (estJour(j)) etat.jours[j] = {...v, ...etat.jours[j]};
  for (const [n, c] of Object.entries(b.controles || {})) { const z = etat.controles[n]; if (!z || (c.tentatives || 0) > z.tentatives || (c.meilleur || 0) > z.meilleur) etat.controles[n] = {...c, meilleur: Math.max(c.meilleur || 0, z?.meilleur || 0)}; }
  for (const [n, j] of Object.entries(b.defis || {})) if (estJour(j)) etat.defis[n] ??= j;
  if (b.libre && b.libre.maj > etat.libre.maj) etat.libre = {code: String(b.libre.code), maj: +b.libre.maj};
  for (const [k, c] of Object.entries(b.oral || {})) if (c && !(etat.oral[k]?.maj >= c.maj)) etat.oral[k] = {ok: !!c.ok, maj: +c.maj || 0};
  if (b.script && typeof b.script === "object") {
    for (const {id} of SCRIPT) if (b.script.fait?.[id]) etat.script.fait[id] = true;
    for (const k of ["idee", "oral"]) if (String(b.script[k] || "").length > etat.script[k].length) etat.script[k] = String(b.script[k]);
  }
  creerCartes();
}

/* ---------- Python ---------- */
const py = {
  etat: "charge", outils: false, debut: 0, w: null, enCours: null, suivre: () => {},
  demarrer() {
    this.w?.terminate();
    const url = URL.createObjectURL(new Blob([$("#worker-js").textContent], {type: "text/javascript"}));
    const w = this.w = new Worker(url);
    this.outils = false; this.debut = Date.now(); this.passer("charge");
    w.onmessage = ({data: m}) => {
      if (w !== this.w) return;
      if (m.type === "pret") this.passer("pret");
      else if (m.type === "echec") this.passer("echec");
      else if (m.type === "sortie") this.enCours?.sortie(m.texte);
      else if (m.type === "outils") { this.outils = true; this.chrono(); }
      else if (m.type === "fin") this.finir(m.res);
    };
    w.onerror = () => { if (w === this.w) this.passer("echec"); };
    w.postMessage({type: "init", moteur: $("#moteur-py").textContent});
  },
  passer(e) { this.etat = e; this.suivre(); },
  finir(res) { const c = this.enCours; if (!c) return; clearTimeout(c.t); this.enCours = null; if (this.etat === "occupe") this.passer("pret"); c.ok(res); },
  arreter(cause) { this.finir({interrompu: cause}); this.demarrer(); },
  chrono() { const c = this.enCours; if (c) c.t = setTimeout(() => this.arreter("temps"), DELAI); },
  // pandas et matplotlib ne se chargent que si le code en a besoin, et une seule fois.
  aCharger(code) { return !this.outils && /\b(pandas|matplotlib|numpy)\b/.test(code); },
  lancer(code, controles, sortie, fichiers) {
    return new Promise(ok => {
      const outils = this.aCharger(code);
      this.enCours = {ok, sortie};
      if (!outils) this.chrono();
      this.passer("occupe");
      this.w.postMessage({type: "run", code, controles, fichiers, outils});
    });
  }
};
setInterval(() => { if (py.etat === "charge") py.suivre(); }, 1000);

/* ---------- Éditeur ---------- */
function inserer(t, texte) { // execCommand conserve l'annulation native
  t.focus();
  if (!document.execCommand("insertText", false, texte)) { t.setRangeText(texte, t.selectionStart, t.selectionEnd, "end"); t.dispatchEvent(new Event("input")); }
}
function remplacer(t, texte) { t.focus(); t.select(); if (texte) inserer(t, texte); else document.execCommand("delete"); }
function editeur(code, surChange, surLancer) {
  const num = el("div", {class: "num", "aria-hidden": "true"});
  const t = el("textarea", {"aria-label": "Éditeur de code Python", autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false", wrap: "off"});
  const fond = el("code"), sous = el("pre", {class: "sous", "aria-hidden": "true"}, fond);
  let fautive = null;
  const numeros = () => {
    const n = t.value.split("\n").length;
    num.replaceChildren(...Array.from({length: n}, (_, i) => [i + 1 === fautive ? el("b", {}, String(i + 1)) : String(i + 1), "\n"]).flat(), "\n\n");
    fond.replaceChildren(...colorer(t.value + "\n ")); caler();
  };
  const caler = () => { num.scrollTop = t.scrollTop; fond.style.transform = `translate(${-t.scrollLeft}px,${-t.scrollTop}px)`; };
  const debutLigne = () => t.value.lastIndexOf("\n", t.selectionStart - 1) + 1;
  t.value = code;
  t.addEventListener("scroll", caler);
  t.addEventListener("input", () => { fautive = null; numeros(); surChange(t.value); });
  t.addEventListener("beforeinput", e => {
    if (e.inputType === "insertLineBreak") {
      e.preventDefault();
      const avant = t.value.slice(debutLigne(), t.selectionStart);
      inserer(t, "\n" + avant.match(/^ */)[0] + (/:\s*(#.*)?$/.test(avant) ? "    " : ""));
    } else if (e.inputType === "insertText" && /^[“”‘’]$/.test(e.data || "")) { // guillemets courbes des claviers mobiles
      e.preventDefault(); inserer(t, /[“”]/.test(e.data) ? '"' : "'");
    } else if (e.inputType === "deleteContentBackward" && t.selectionStart === t.selectionEnd) {
      const avant = t.value.slice(debutLigne(), t.selectionStart);
      if (avant && /^ +$/.test(avant) && avant.length % 4 === 0) { e.preventDefault(); t.setSelectionRange(t.selectionStart - 4, t.selectionStart); document.execCommand("delete"); }
    }
  });
  let sortir = false; // Échap puis Tab permet de quitter l'éditeur au clavier
  t.addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); surLancer(); }
    else if (e.key === "Tab" && !sortir) { e.preventDefault(); decaler(t, e.shiftKey ? -1 : 1); }
    sortir = e.key === "Escape";
  });
  numeros();
  return {boite: el("div", {class: "ed"}, num, el("div", {class: "zone"}, sous, t)), t, marquer(n) { fautive = n; numeros(); }};
}
function decaler(t, sens) {
  const a = t.selectionStart, b = t.selectionEnd, d = t.value.lastIndexOf("\n", a - 1) + 1;
  if (sens > 0 && a === b) return inserer(t, " ".repeat(4 - (a - d) % 4));
  let f = t.value.indexOf("\n", b); if (f < 0) f = t.value.length;
  const bloc = t.value.slice(d, f), neuf = bloc.split("\n").map(l => sens > 0 ? "    " + l : l.replace(/^ {1,4}/, "")).join("\n");
  if (neuf === bloc) return;
  t.setSelectionRange(d, f); if (neuf) inserer(t, neuf); else document.execCommand("delete");
  if (a === b) { const p = Math.max(d, a - (bloc.length - neuf.length)); t.setSelectionRange(p, p); } else t.setSelectionRange(d, d + neuf.length);
}

/* ---------- Fichiers et graphiques ---------- */
const ATTENTE = "Chargement des outils de données. La première fois, cela peut prendre une minute.";
const voirFichiers = f => Object.entries(f || {}).map(([nom, texte]) => el("div", {class: "sortie"}, el("span", {}, `Fichier ${nom}`), el("pre", {}, texte.trimEnd()),
  el("button", {class: "lien", onclick: () => telecharger(nom, texte, "text/csv")}, "Enregistrer ce fichier")));
const resultatAttendu = x => [x.attendu.length > 0 && sortie(x.attendu), x.visuel && el("p", {}, fmt(x.visuel))];
const image = r => r.image && el("img", {class: "graphe", alt: "Graphique dessiné par ton programme", src: "data:image/png;base64," + r.image});

/* ---------- Atelier ---------- */
// À partir du module 3, l'erreur s'affiche comme sur un vrai ordinateur : en anglais, l'explication derrière un bouton.
function moduleEnCours() {
  const m = location.hash.match(/(?:\/m|projet\/|controle\/|defi\/|memoire\/)(\d)/);
  return m ? +m[1] : MODULES.find(m => !controleReussi(m.n))?.n ?? MODULES.length;
}
const anglaisDabord = e => moduleEnCours() >= 3 && !/^(TropDeTexte|InputIndisponible)/.test(e.brut);
const trace = e => (/^(SyntaxError|IndentationError|TabError)/.test(e.brut) ? "" : "Traceback (most recent call last):\n") + (e.ligne ? `  File "programme.py", line ${e.ligne}\n    ${e.texte}\n` : "") + e.brut;
// Exercices sans résultat donné : l'élève le calcule à la main, et l'appli dit si l'erreur vient du calcul ou du code.
const memeResultat = (a, b) => { const x = lignesDe(a), y = lignesDe(b), n = t => Number(t.replace(",", ".")); return x.length === y.length && x.every((l, i) => l === y[i] || n(l) === n(y[i])); };
function aPrevoir(m) {
  const t = el("textarea", {class: "libre-texte court", "aria-label": "Ton calcul à la main", placeholder: "Une ligne par résultat", oninput: () => { m.prevu = t.value; m.maj = Date.now(); sauver(); }});
  t.value = m.prevu || "";
  return [el("p", {}, "Il n'est pas donné, comme au travail. Calcule-le à la main et note-le ici avant de coder. Si ton programme est refusé, l'appli te dira si l'erreur vient de ton calcul ou de ton code."), t];
}
function atelier({code, depart, surChange, exercice, fichiers, surResultat, predire, unique, apres}) {
  let aPredire = !!predire, fige = false;
  const res = el("div", {class: "res", "aria-live": "polite"});
  const accueil = () => res.replaceChildren(el("p", {class: "doux"}, unique ? "Exécute autant que tu veux. Une seule validation compte : vérifie avant." : exercice ? "Exécute pour essayer autant que tu veux. Valide quand tu penses avoir juste." : "Le résultat s'affichera ici. Appuie sur Exécuter."));
  accueil();
  const ed = editeur(code, surChange, () => lancer(false));
  const bRun = el("button", {class: "btn" + (exercice ? "" : " fort"), onclick: () => py.etat === "occupe" ? py.arreter("stop") : py.etat === "echec" ? py.demarrer() : lancer(false)});
  const bVal = exercice && el("button", {class: "btn fort", onclick: () => lancer(true)}, "Valider");
  function demanderPrediction() {
    const t = el("textarea", {class: "libre-texte court", "aria-label": "Ta prédiction", autocapitalize: "off", autocorrect: "off", spellcheck: "false", placeholder: "Une ligne affichée par ligne"});
    res.replaceChildren(el("strong", {}, "Avant d'exécuter : que va afficher ce code ?"), t, el("div", {class: "outils"},
      el("button", {class: "btn fort", onclick: () => { aPredire = false; lancer(false, t.value); }}, "Comparer"),
      el("button", {class: "lien", onclick: () => { aPredire = false; lancer(false); }}, "Exécuter sans prédire")));
    montrer(); t.focus({preventScroll: true});
  }
  async function lancer(valider, prediction) {
    if (py.etat !== "pret" || (valider && fige)) return;
    if (aPredire && ed.t.value === depart) return demanderPrediction();
    const source = ed.t.value, pre = el("pre");
    ed.marquer(null); ed.t.blur();
    const attente = py.aCharger(source) && el("p", {class: "doux"}, ATTENTE);
    res.replaceChildren(...[attente, pre].filter(Boolean));
    const r = await py.lancer(source, valider ? exercice.controles : null, t => pre.textContent += t, fichiers || exercice?.fichiers);
    if (attente) attente.remove();
    if (r.interrompu) {
      res.append(el("p", {class: "retour non"}, r.interrompu === "stop" ? "Arrêté. Python redémarre." : "Arrêté après 5 secondes : une boucle ne se termine sans doute jamais. Python redémarre, ton code est conservé."));
    } else if (r.erreur) {
      const e = r.erreur;
      if (!r.sortie) pre.remove();
      ed.marquer(e.ligne);
      if (source !== depart) noterErreur(source, e);
      res.append(el("div", {class: "retour non"}, el("p", {class: "tete"}, e.ligne ? `Python s'arrête à la ligne ${e.ligne}` : "Python s'est arrêté"), anglaisDabord(e)
        ? [el("pre", {class: "brut trace"}, trace(e)), el("p", {}, fmt("Lis la dernière ligne : le type d'erreur, puis ce qui bloque. Quelle est ton hypothèse ?")), el("details", {}, el("summary", {}, "Voir l'explication en français"), el("p", {}, fmt(e.aide)))]
        : [e.texte && extrait(e.texte), el("p", {}, fmt(e.aide)), el("details", {}, el("summary", {}, "Message d'origine, en anglais"), el("span", {class: "brut"}, e.brut))]));
    } else if (valider) {
      const c = r.controle;
      if (!c.reussi) {
        res.replaceChildren(el("div", {class: "retour non"}, el("p", {class: "tete"}, "Pas encore"), el("p", {}, fmt(c.message))), ...(exercice.attendu.length && !exercice.aveugle ? [comparer("Attendu", exercice.attendu.join("\n"), "Ton programme affiche", r.sortie)] : []));
      }
    } else if (prediction != null && prediction.trim()) {
      const ok = memeTexte(prediction, r.sortie);
      res.replaceChildren(el("div", {class: "retour " + (ok ? "ok" : "non")}, el("p", {class: "tete"}, ok ? "Bien prédit" : "Il y a un écart"), el("p", {}, ok ? "Tu lis ce code comme Python." : "Cherche pourquoi la ligne surlignée diffère avant de continuer.")), comparer("Ta prédiction", prediction, "Python affiche", r.sortie));
    } else if (!r.sortie && !r.image) res.replaceChildren(el("p", {class: "doux"}, "Le code s'est exécuté sans rien afficher. Il manque peut-être un print()."));
    if (r.image) { const i = image(r); i.onload = montrer; res.append(i); }
    if (valider) { if (unique && !r.erreur && !r.interrompu) fige = true; surResultat(!!r.controle?.reussi, source, res, r); py.suivre(); }
    if (apres && !r.erreur && !r.interrompu) res.append(el("div", {}, apres()));
    res.scrollTop = 0; montrer();
  }
  // Sur ordinateur, le code et le résultat défilent ensemble : on descend juste assez pour voir le résultat.
  function montrer() {
    if (etat.mode !== "pc" || !res.lastElementChild) return;
    // Le graphique prend la place libre sous le code, sans descendre sous une taille lisible.
    const autres = [...res.children].filter(e => !e.matches(".graphe")).reduce((s, e) => s + e.offsetHeight + 9, 0);
    boite.style.setProperty("--graphe", Math.max(300, boite.clientHeight - ed.boite.offsetHeight - $(".cmd", boite).offsetHeight - autres - 34) + "px");
    const cmd = $(".cmd", boite).offsetHeight, haut = boite.getBoundingClientRect().top;
    const bas = res.lastElementChild.getBoundingClientRect().bottom + 18 - haut - boite.clientHeight, max = res.getBoundingClientRect().top - haut - cmd;
    boite.scrollTop += Math.max(Math.min(bas, max), Math.min(max, 0));
  }
  py.suivre = () => {
    const s = Math.round((Date.now() - py.debut) / 1000);
    bRun.replaceChildren(...({charge: [`Python se charge, ${s} s`], echec: ["Relancer Python"], occupe: ["Arrêter"], pret: ["Exécuter", " ", el("span", {class: "touche"}, "Ctrl + Entrée")]})[py.etat]);
    bRun.disabled = py.etat === "charge";
    if (bVal) bVal.disabled = fige || py.etat !== "pret";
    if (py.etat === "echec" && !$(".panne", res)) res.replaceChildren(el("p", {class: "retour non panne"}, "Python n'a pas pu se charger. Vérifie ta connexion, puis relance. Le cours et les QCM restent utilisables."));
    if (py.etat !== "echec" && $(".panne", res)) accueil();
  };
  py.suivre();
  const touche = (nom, action, large, label) => el("button", {class: large ? "large" : null, "aria-label": label, onpointerdown: e => e.preventDefault(), onclick: action}, nom);
  const bouge = d => { const p = Math.max(0, Math.min(ed.t.value.length, ed.t.selectionStart + d)); ed.t.focus(); ed.t.setSelectionRange(p, p); };
  const barre = el("div", {class: "symboles"},
    touche("Décaler", () => { ed.t.focus(); decaler(ed.t, 1); }, true),
    ...'()":=\'#[]{}<>+-*/%_'.split("").map(c => touche(c, () => inserer(ed.t, c), false, `Insérer ${c}`)),
    touche("←", () => bouge(-1), false, "Curseur à gauche"), touche("→", () => bouge(1), false, "Curseur à droite"),
    touche("Annuler", () => { ed.t.focus(); document.execCommand("undo"); }, true));
  // Les touches les plus utiles restent visibles sans faire défiler.
  const boite = el("div", {class: "atelier"}, ed.boite, barre,
    el("div", {class: "cmd"}, bRun, bVal, depart != null && el("button", {class: "btn petit", onclick: () => { remplacer(ed.t, depart); accueil(); }}, "Réinitialiser")), res);
  return {boite, ed};
}
const lignesDe = t => t.split("\n").map(l => l.trim()).filter(Boolean);
const memeTexte = (a, b) => lignesDe(a).join("\n") === lignesDe(b).join("\n");
function double(texte, at, onglet = "texte", nom = "Consigne", action = "Passer au code") {
  const d = el("div", {class: "double"});
  const b1 = el("button", {onclick: () => voir("texte")}, nom), b2 = el("button", {onclick: () => voir("code")}, "Code");
  function voir(o) { d.dataset.onglet = o; b1.setAttribute("aria-pressed", o === "texte"); b2.setAttribute("aria-pressed", o === "code"); }
  d.append(el("div", {class: "onglets"}, b1, b2), texte, at.boite);
  let pied = $(".pied", texte);
  if (!pied) texte.append(pied = el("div", {class: "pied vers-code"}));
  pied.prepend(el("button", {class: "btn fort vers-code", onclick: () => voir("code")}, action));
  d.voir = voir;
  // Sur ordinateur, la barre d'onglets est masquée et les deux colonnes restent visibles.
  voir(onglet);
  return d;
}

/* ---------- Réglages d'affichage ---------- */
// Le premier choix de chaque liste est celui par défaut. Ces réglages restent propres à l'appareil : l'import n'y touche pas.
const REGLAGES = {
  theme: ["Thème", [["sombre", "Sombre"], ["clair", "Clair"], ["auto", "Comme l'appareil"]]],
  taille: ["Taille du texte", [["normal", "Normale"], ["petit", "Petite"], ["grand", "Grande"]]],
  colonnes: ["Colonnes", [["normal", "Équilibrées"], ["cours", "Cours plus large"], ["code", "Code plus large"]]]
};
const reglage = k => REGLAGES[k][1].some(([v]) => v === etat.affichage?.[k]) ? etat.affichage[k] : REGLAGES[k][1][0][0];
const appareilClair = matchMedia("(prefers-color-scheme:light)");
function appliquerAffichage() {
  const d = document.documentElement.dataset, t = reglage("theme");
  d.theme = t === "auto" ? (appareilClair.matches ? "clair" : "sombre") : t;
  d.taille = reglage("taille"); d.colonnes = reglage("colonnes");
  $("meta[name=theme-color]").content = d.theme === "clair" ? "#f1f4f7" : "#131c26";
}
appareilClair.addEventListener("change", appliquerAffichage);
function choixReglage(k) {
  const [nom, choix] = REGLAGES[k];
  const bs = choix.map(([v, t]) => el("button", {"aria-pressed": reglage(k) === v, onclick: () => {
    etat.affichage = {...etat.affichage, [k]: v}; sauver(); appliquerAffichage();
    bs.forEach((b, i) => b.setAttribute("aria-pressed", choix[i][0] === v));
  }}, t));
  return el("div", {class: "reglage", role: "group", "aria-label": nom}, el("span", {}, nom), el("div", {}, bs));
}

/* ---------- Écrans ---------- */
const app = $("#app");
const aller = h => { if (location.hash === h) afficher(); else location.hash = h; };
function ecranChoix() {
  const tel = matchMedia("(pointer:coarse)").matches && Math.min(screen.width, screen.height) < 700;
  const choisir = m => { etat.mode = m; sauver(); aller("#/"); };
  const b = (m, titre, desc, conseil) => el("button", {class: conseil ? "conseil" : null, onclick: () => choisir(m)}, el("strong", {}, titre), el("span", {}, desc), conseil && el("span", {class: "doux"}, "Conseillé sur cet appareil"));
  app.replaceChildren(el("main", {class: "choix"}, el("h1", {}, "Sur quoi travailles-tu ?"),
    el("div", {class: "duo"}, b("tel", "Téléphone", "La consigne et le code sous deux onglets, avec une barre de symboles.", tel), b("pc", "Ordinateur", "Le cours à gauche, le code et le résultat à droite.", !tel)),
    el("p", {class: "doux"}, "Tu pourras changer depuis l'accueil.")));
}
const ouvrir = l => aller(`#/${l.id}/${finie(l) ? "cours" : suivi(l.id).derniere}`);
const PARCOURS = LECONS.length + MODULES.length * 2;
const segments = n => [...leconsDe(n).map(finie), projetFait(n), controleReussi(n)];
function ecranAccueil() {
  const j = etat.jours[auj()] || {}, dues = cartesDues(), nouv = nouveaute(), defi = defiDispo(), s = serie();
  const faites = MODULES.flatMap(m => segments(m.n)).filter(Boolean).length, debut = !Object.keys(etat.lecons).length;
  const importer = el("input", {type: "file", accept: ".json,application/json", hidden: true, onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    try { fusionner(JSON.parse(await f.text())); sauver(); afficher(); avis("Progression importée."); }
    catch { avis("Ce fichier n'est pas une progression PyTerrain."); }
  }});
  // Une seule action mise en avant : réviser d'abord, avancer ensuite.
  const [genre, nom] = nouv ? (nouv.titre.includes(" : ") ? nouv.titre.split(/ : (.*)/s) : ["Contrôle", nouv.titre]) : [];
  const minutes = Math.max(1, Math.round(dues.length * 0.6)), bPrincipal = (t, a) => el("button", {class: "btn", onclick: a}, t);
  let une;
  if (dues.length) une = [el("p", {}, nouv && !j.nouv ? "Séance du jour, étape 1 sur 2" : "Séance du jour"), el("h2", {}, "Réviser"), el("p", {}, `${dues.length} question${dues.length > 1 ? "s" : ""}, environ ${minutes} min`), bPrincipal("Réviser", () => aller("#/revision")),
    nouv && !j.nouv && el("p", {class: "ensuite"}, "Ensuite : ", el("button", {onclick: nouv.aller}, nom))];
  else if (nouv && !j.nouv) une = [el("p", {}, j.rev ? "Séance du jour, étape 2 sur 2" : "Séance du jour"), el("h2", {}, nom), el("p", {}, `${genre}, ${nouv.duree}`), bPrincipal(nouv.commence ? "Reprendre" : "Commencer", nouv.aller)];
  else if (nouv) une = [el("p", {}, "Séance du jour"), el("h2", {}, "C'est fait pour aujourd'hui"), el("p", {}, "Reviens demain : c'est la régularité qui compte."), el("p", {class: "ensuite"}, "Envie de continuer ? ", el("button", {onclick: nouv.aller}, nom))];
  else une = [el("p", {}, "Parcours terminé"), el("h2", {}, "À toi : ton propre script"), el("p", {}, `${etapesScript()} étape${etapesScript() > 1 ? "s" : ""} sur ${SCRIPT.length}`), bPrincipal(etapesScript() ? "Reprendre" : "Commencer", () => aller("#/script"))];
  const courant = MODULES.find(m => !controleReussi(m.n))?.n;
  let ici = false;
  const rang = (motif, couleur, h, titre, detail, action) => {
    const marque = !ici && h < 100; if (marque) ici = true;
    return el("button", {onclick: action, class: marque ? "ici" : null}, el("span", {class: "couche", "aria-hidden": "true"}, el("i", {class: motif, style: `height:${h}%;--c:${couleur}`})),
      el("span", {class: "txt"}, el("strong", {}, titre), el("span", {class: "doux"}, detail)), marque && el("span", {class: "marque"}, "Tu es ici"));
  };
  const outil = (t, d, a) => el("button", {onclick: a}, el("strong", {}, t), el("span", {class: "doux"}, d));
  app.replaceChildren(el("main", {class: "accueil"}, el("div", {},
    el("div", {class: "titre"}, el("h1", {}, "PyTerrain"), s > 0 && el("p", {class: "serie"}, el("strong", {}, String(s)), s > 1 ? " jours d'affilée" : " jour d'affilée")),
    el("section", {class: "une"}, une),
    debut && el("section", {}, el("h2", {}, "Comment se passe une leçon"), el("ol", {class: "etapes-projet"}, [["Tu lis", "une idée courte et un exemple."], ["Tu vérifies", "avec trois questions."], ["Tu répares", "un code qui contient une erreur."], ["Tu écris", "ton propre programme, contrôlé tout de suite."], ["Tu expliques", "la notion avec tes mots."]].map(([a, b]) => el("li", {}, el("strong", {}, a), " ", b)))),
    copieConseillee() && el("section", {class: "carte-defi copie"}, el("div", {}, el("strong", {}, "Garde une copie de ta progression"), el("p", {class: "doux"}, "Elle n'existe que dans ce navigateur. Un nettoyage suffit à l'effacer.")),
      el("div", {class: "outils"}, el("button", {class: "btn", onclick: () => { exporter(); afficher(); avis("Copie enregistrée dans tes téléchargements."); }}, "Enregistrer"), el("button", {class: "lien", onclick: () => { etat.plusTard = auj(); sauver(); afficher(); }}, "Plus tard"))),
    defi && el("section", {class: "carte-defi"}, el("div", {}, el("strong", {}, `Défi de la semaine : ${defi.titre}`), el("p", {class: "doux"}, "45 min sur ordinateur, sans indice")), el("button", {class: "btn", onclick: () => aller(`#/defi/${defi.n}`)}, "Relever")),
    memoireDispo() && el("section", {class: "carte-defi"}, el("div", {}, el("strong", {}, `De mémoire : ${PROJETS[memoireDispo()].titre}`), el("p", {class: "doux"}, "Tu l'as réussi il y a plus d'une semaine. Sais-tu le refaire ?")), el("button", {class: "btn", onclick: () => aller(`#/memoire/${memoireDispo()}`)}, "Réécrire")),
    LECONS.some(finie) && el("section", {}, el("h2", {style: "margin-bottom:10px"}, "S'entraîner"), el("div", {class: "aides"},
      outil("Express", "5 questions mélangées, 3 min", () => aller("#/express")),
      outil("Cartes à écrire", fichesDues().length ? `${fichesDues().length} à revoir aujourd'hui` : "À jour, entraînement libre", () => aller("#/cartes")),
      outil("Remettre en ordre", "Un programme mélangé, 5 min", () => aller("#/ordre")),
      outil("Entretien", "Répondre à voix haute, 5 min", () => aller("#/entretien")))),
    el("section", {class: "parcours"}, el("div", {class: "titre"}, el("h2", {}, "Ton parcours"), el("span", {class: "doux"}, `${faites} étape${faites > 1 ? "s" : ""} sur ${PARCOURS}`)),
      rythme(PARCOURS - faites) && el("p", {class: "doux rythme"}, rythme(PARCOURS - faites)),
      MODULES.map(m => {
        const c = etat.controles[m.n], seg = segments(m.n);
        return el("details", {class: "module", open: m.n === courant}, el("summary", {}, el("h3", {}, `${m.n}. ${m.titre}`), el("span", {class: "segments", role: "img", "aria-label": `${seg.filter(Boolean).length} étapes sur ${seg.length}`}, seg.map(x => el("i", {class: x ? "plein" : null})))),
          el("div", {class: "log"}, leconsDe(m.n).map((l, i) => { const a = avancee(l); return rang("motif" + (i < 4 ? i : 6), COULEURS[i], a * 25, `Leçon ${i + 1} : ${l.titre}`, a === 4 ? "Terminée" : a ? `${a} étape${a > 1 ? "s" : ""} sur 4` : "10 à 15 min", () => ouvrir(l)); }),
            rang("motif4", "#ffe619", projetFait(m.n) ? 100 : 0, `Mini-projet : ${PROJETS[m.n].titre}`, projetFait(m.n) ? "Réussi" : "20 à 30 min, après les leçons", () => aller(`#/projet/${m.n}`)),
            rang("motif5", "#b9ada0", controleReussi(m.n) ? 100 : 0, "Contrôle sans aide", c?.dernier != null ? `Meilleur score : ${c.meilleur} sur 5` : `15 min, ${SEUIL} sur 5 pour valider`, () => aller(`#/controle/${m.n}`))));
      }),
      el("p", {class: "doux"}, "On avance de haut en bas, comme un forage : chaque étape terminée remplit sa couche."),
      el("div", {class: "carte-defi script"}, el("div", {}, el("strong", {}, "Ton script final"), el("p", {class: "doux"}, etapesScript() ? `${etapesScript()} étape${etapesScript() > 1 ? "s" : ""} sur ${SCRIPT.length}` : "Le projet à montrer en entretien. Tu peux déjà choisir ton sujet.")), el("button", {class: "btn", onclick: () => aller("#/script")}, "Ouvrir"))),
    el("section", {}, el("h2", {style: "margin-bottom:10px"}, "Besoin d'aide ?"), el("div", {class: "aides"},
      outil("Mémo", "Retrouver une écriture ou un mot", () => ouvrirMemo(courant || MODULES.length)),
      outil("Méthode", "Que faire quand tu bloques", () => aller("#/methode")),
      outil("Sur mon ordinateur", "Quand Python plante hors de l'appli", () => aller("#/ordinateur")),
      outil("Carnet d'erreurs", etat.erreurs.length ? `${etat.erreurs.length} erreur${etat.erreurs.length > 1 ? "s" : ""} expliquée${etat.erreurs.length > 1 ? "s" : ""}` : "Tes erreurs, expliquées", () => aller("#/carnet")),
      outil("Essai libre", "Un éditeur vide pour tester", () => aller("#/libre")))),
    el("details", {class: "reglages"}, el("summary", {}, "Réglages et sauvegarde"), choixReglage("theme"), choixReglage("taille"), etat.mode === "pc" && choixReglage("colonnes"),
      el("div", {class: "reglage"}, el("label", {for: "echeance"}, "Échéance"), el("input", {type: "date", id: "echeance", value: etat.echeance, onchange: e => { etat.echeance = e.target.value; sauver(); const p = $(".rythme"), t = rythme(PARCOURS - faites); if (p && t) p.textContent = t; else afficher(); }})), el("div", {class: "outils"},
      el("button", {class: "lien", onclick: () => { etat.mode = etat.mode === "pc" ? "tel" : "pc"; sauver(); afficher(); avis(etat.mode === "pc" ? "Affichage ordinateur" : "Affichage téléphone"); }}, etat.mode === "pc" ? "Passer à l'affichage téléphone" : "Passer à l'affichage ordinateur"),
      el("button", {class: "lien", onclick: () => aller("#/installer")}, "Installer l'appli et hors ligne"),
      el("button", {class: "lien", onclick: exporter}, "Exporter ma progression"),
      el("button", {class: "lien", onclick: () => importer.click()}, "Importer une progression"), importer,
      el("button", {class: "lien", onclick: async () => { if (await confirmer("Effacer toute ta progression sur cet appareil ? Exporte-la d'abord si tu veux la garder.")) { etat = {...vide(), mode: etat.mode, affichage: etat.affichage, echeance: etat.echeance}; sauver(); afficher(); } }}, "Tout effacer"))),
    !stockage && el("p", {class: "retour non"}, "Ce navigateur ne garde pas ta progression. Exporte-la avant de fermer."))));
}
const haut = (titre, memo) => el("header", {class: "haut"}, el("button", {class: "lien", onclick: () => aller("#/")}, "Accueil"), el("h1", {}, titre), memo && el("button", {class: "lien", onclick: () => ouvrirMemo(memo)}, "Mémo"));
const page = (titre, ...enfants) => app.replaceChildren(haut(titre), el("main", {class: "corps"}, el("div", {class: "seul"}, el("div", {class: "texte"}, enfants))));
const bAccueil = (t = "Retour à l'accueil", cls = "btn") => el("button", {class: cls, onclick: () => aller("#/")}, t);

function ouvrirMemo(n) {
  const d = $("#memo"), corps = el("div", {class: "memo-corps"});
  const choix = el("div", {class: "memo-choix"});
  const voir = k => {
    choix.replaceChildren(...[...MODULES, {n: 0, titre: "Lexique"}].map(m => el("button", {"aria-pressed": m.n === k, onclick: () => voir(m.n)}, m.titre)));
    corps.replaceChildren(el("dl", {}, MEMOS[k].map(([c, t]) => el("div", {}, el("dt", {}, k ? el("code", {}, c) : el("strong", {}, c)), el("dd", {}, fmt(t))))));
  };
  voir(n);
  d.replaceChildren(choix, corps, el("button", {class: "btn fort", onclick: () => d.close()}, "Fermer"));
  d.showModal();
  $("[aria-pressed=true]", choix)?.scrollIntoView({inline: "center", block: "nearest"});
}

/* Écran commun à tous les exercices : consigne et aide d'un côté, code de l'autre. */
function panneauExo({but, titre, x, m, intro, sansAide, bravo, suite, surReussite}) {
  const aide = el("div", {class: "aide"});
  const majAide = () => {
    if (sansAide) {
      aide.replaceChildren(...(m.solution || m.reussi ? [el("strong", {}, "Une solution possible"), extrait(x.solution)]
        : m.essais >= 5 ? [el("button", {class: "lien", onclick: () => { m.solution = true; m.maj = Date.now(); sauver(); majAide(); }}, "Voir une solution")]
        : [el("p", {class: "doux"}, "Aucun indice : c'est le but. Commence par résoudre un cas sur papier.")]));
      return;
    }
    aide.replaceChildren(...x.indices.slice(0, m.indices).map((t, i) => el("p", {class: "indice"}, el("strong", {}, `Indice ${i + 1}. `), fmt(t))),
      ...(m.indices < x.indices.length ? [el("button", {class: "btn", onclick: () => { m.indices++; m.maj = Date.now(); sauver(); majAide(); }}, `Voir l'indice ${m.indices + 1} sur ${x.indices.length}`)] : []),
      ...(m.solution ? [el("strong", {}, "Une solution"), extrait(x.solution), el("p", {class: "doux"}, "Lis-la, puis retape-la dans l'éditeur sans copier-coller.")]
        : m.essais >= ESSAIS_AVANT_SOLUTION ? [el("button", {class: "lien", onclick: () => { m.solution = true; m.maj = Date.now(); sauver(); majAide(); }}, "Voir une solution")]
        : [el("p", {class: "doux"}, `La solution se débloque après ${ESSAIS_AVANT_SOLUTION} essais différents (${m.essais} pour l'instant).`)]));
  };
  majAide();
  const at = atelier({code: m.code ?? x.code, depart: x.code, exercice: x,
    surChange: v => { m.code = v; m.maj = Date.now(); sauver(); },
    surResultat(ok, source, res) {
      if (ok) { m.reussi = true; noterJour("actif"); surReussite?.(); res.prepend(el("div", {class: "retour ok"}, el("p", {class: "tete"}, "Réussi"), el("p", {}, bravo), suite())); }
      else {
        if (source !== m.dernierRate) { m.essais++; m.dernierRate = source; }
        if (x.aveugle && !$(".brut", res)) res.append(el("p", {class: "diagnostic"}, !m.prevu?.trim() ? "Note d'abord ton calcul à la main dans la consigne : tu sauras si l'erreur vient de lui ou de ton code." : memeResultat(m.prevu, x.attendu.join("\n")) ? "Ton calcul à la main est juste. L'erreur est dans le code." : "Ton calcul à la main ne correspond pas non plus. Relis la consigne avant de toucher au code."));
        // revalider le même code ne compte pas
        // L'aide est proposée là où on échoue, sans avoir à la chercher.
        if (!sansAide) res.append(el("div", {}, el("button", {class: "btn", onclick: () => {
          if (m.indices < x.indices.length) { m.indices++; m.maj = Date.now(); sauver(); }
          majAide(); d.voir("texte"); [...aide.querySelectorAll(".indice")].pop()?.scrollIntoView({block: "center"});
        }}, m.indices < x.indices.length ? `Voir l'indice ${m.indices + 1} sur ${x.indices.length}` : "Revoir les indices")));
      }
      m.maj = Date.now(); sauver(); majAide();
    }});
  const d = double(el("div", {class: "texte"}, but, el("h2", {}, titre), intro && el("p", {class: "doux"}, intro), el("p", {}, fmt(x.consigne)),
    x.etapes && el("ol", {class: "etapes-projet"}, x.etapes.map(t => el("li", {}, fmt(t)))),
    voirFichiers(x.fichiers), el("h3", {}, "Résultat attendu"), x.aveugle ? aPrevoir(m) : resultatAttendu(x), el("h3", {}, sansAide ? "Pas d'indice" : "Si tu bloques"), aide), at);
  return d;
}
const ecranExo = (titre, memo, o) => app.replaceChildren(haut(titre, memo), el("main", {class: "corps"}, panneauExo(o)));

function ecranLecon(l, etape) {
  const s = suivi(l.id); s.derniere = etape; sauver();
  const idx = ETAPES.findIndex(e => e[0] === etape);
  const nav = el("nav", {class: "etapes", "aria-label": "Étapes de la leçon"});
  const majNav = () => {
    nav.replaceChildren(...ETAPES.map(([k, nom]) => el("button", {class: fait(l, k) ? "fait" : null, "aria-current": k === etape ? "step" : null, "aria-label": nom + (fait(l, k) ? ", fait" : ""), onclick: () => aller(`#/${l.id}/${k}`)}, nom)));
    if (finie(l) && !s.finie) { s.finie = auj(); creerCartes(); noterJour("nouv"); }
  };
  majNav();
  const suite = () => aller(`#/${l.id}/${ETAPES[idx + 1][0]}`);
  const bSuite = t => el("button", {class: "btn fort", onclick: suite}, t);
  let corps;
  const but = el("p", {class: "but"}, el("strong", {}, `Étape ${idx + 1} sur 5. `), BUTS[etape]);
  if (etape === "cours") {
    const versQcm = cls => el("button", {class: "btn " + cls, onclick: () => { s.cours = true; sauver(); suite(); }}, "Passer au QCM");
    const at = atelier({code: l.exemple, depart: l.exemple, fichiers: l.fichiers, predire: !l.visuel, surChange() {}, apres: () => versQcm("fort vers-code")});
    corps = double(el("div", {class: "texte"}, but, el("h2", {}, l.titre), el("p", {class: "essentiel"}, fmt(l.essentiel)), anatomie(l.anatomie), voirFichiers(l.fichiers),
      l.notion.map((p, i) => el("section", {class: "point"}, el("h3", {}, l.titres[i]), el("p", {class: /`[^`]{10,}`/.test(p) ? "code-long" : null}, fmt(p)))),
      el("section", {class: "essai"}, el("h3", {}, "À toi d'essayer"), el("p", {class: /`[^`]{10,}`/.test(l.essai) ? "code-long" : null}, fmt(l.essai))),
      el("div", {class: "pied"}, versQcm("fort-pc"))), at, "texte", "Cours", "Essayer le code");
  } else if (etape === "qcm") {
    const fin = el("div");
    const majFin = () => fin.replaceChildren(fait(l, "qcm") ? bSuite("Passer à la réparation") : el("p", {class: "doux"}, "Choisis une réponse. Tu peux te tromper : chaque réponse est expliquée."));
    corps = el("div", {class: "seul"}, el("div", {class: "texte"}, but, el("h2", {}, l.titre), l.qcm.map((q, i) => {
      const retour = el("div", {"aria-live": "polite"});
      const montrer = (b, j) => {
        const ok = j === q.bonne;
        b.classList.add(ok ? "ok" : "non");
        retour.replaceChildren(el("div", {class: "retour " + (ok ? "ok" : "non")}, el("p", {class: "tete"}, ok ? "Bonne réponse" : "Pas tout à fait"), el("p", {}, fmt(sansOui(q.options[j].retour)))));
        if (ok) opts.forEach(o => o.disabled = o !== b);
      };
      const opts = q.options.map((o, j) => el("button", {class: "opt", onclick: e => {
        const m = s.qcm[i] ??= {juste: false, essais: 0};
        if (!m.juste) { m.essais++; m.juste = j === q.bonne; sauver(); }
        montrer(e.currentTarget, j); majFin(); majNav(); retour.scrollIntoView({block: "nearest"});
        // La question suivante n'apparaît qu'une fois celle-ci comprise.
        const suivante = e.currentTarget.closest(".q").nextElementSibling;
        if (j === q.bonne && suivante) suivante.hidden = false;
      }}, fmt(o.texte)));
      if (s.qcm[i]?.juste) montrer(opts[q.bonne], q.bonne);
      return el("section", {class: "q", hidden: i > 0 && !s.qcm[i - 1]?.juste}, el("p", {class: "doux"}, `Question ${i + 1} sur ${l.qcm.length}`), el("h3", {}, fmt(q.question)), q.code && extrait(q.code), opts, retour);
    }), el("div", {class: "pied"}, fin)));
    majFin();
  } else if (etape === "bilan") {
    const modele = el("div");
    const t = el("textarea", {class: "libre-texte", "aria-label": "Ton explication", placeholder: "Deux ou trois phrases, comme à l'oral", oninput: () => { s.bilan = t.value; sauver(); majNav(); b.disabled = !t.value.trim(); }});
    t.value = s.bilan;
    const b = el("button", {class: "btn", disabled: !s.bilan.trim(), onclick: () => modele.replaceChildren(el("div", {class: "indice"}, el("strong", {}, "Une réponse possible. "), fmt(l.oral.modele)))}, "Comparer avec une réponse");
    const reste = ETAPES.slice(0, 4).filter(([k]) => !fait(l, k)).map(e => e[1]);
    const aFaire = reserveDe(l.id).filter(x => !etat.exos[x.id]?.reussi);
    corps = el("div", {class: "seul"}, el("div", {class: "texte"},
      but, el("h2", {}, reste.length ? "Bilan" : "Leçon terminée"),
      reste.length ? el("p", {class: "retour non"}, `Il te reste : ${reste.join(", ")}.`) : el("p", {class: "doux"}, "Ses questions reviendront demain, puis de plus en plus rarement."),
      el("div", {class: "retenir"}, el("h3", {}, "À retenir"), el("p", {}, fmt(l.retenir))),
      el("h3", {}, "Explique avec tes mots"), el("p", {}, fmt(l.oral.question)), t, el("div", {}, b), modele, l.ordi && surOrdinateur(l, s),
      !reste.length && aFaire.length && el("div", {class: "indice"}, el("p", {style: "margin-bottom:8px"}, fragile(l) ? "Un exercice t'a résisté. Refais-en un du même genre tant que c'est frais." : "Envie de t'entraîner encore sur cette notion ?"),
        el("button", {class: fragile(l) ? "btn fort" : "btn", onclick: () => aller(`#/renfort/${aFaire[0].id}`)}, `Renfort : ${aFaire[0].titre}`)),
      el("div", {}, bAccueil())));
  } else {
    corps = panneauExo({but, titre: etape === "reparer" ? "Répare ce code" : "À toi d'écrire", x: l[etape], m: suiviEx(l.id, etape), surReussite: majNav,
      bravo: "Ton code passe tous les contrôles.",
      suite: () => bSuite(etape === "reparer" ? "Écrire mon propre code" : "Terminer la leçon")});
  }
  app.replaceChildren(haut(l.titre, l.module), nav, el("main", {class: "corps"}, corps));
}
// Fin du module 1, puis chaque leçon du module 5 : le même travail, hors de l'appli.
function surOrdinateur(l, s) {
  const b = el("button", {class: "btn", "aria-pressed": s.ordi, onclick: () => { s.ordi = !s.ordi; sauver(); maj(); }}), maj = () => { b.textContent = s.ordi ? "Fait sur mon ordinateur ✓" : "Je l'ai fait sur mon ordinateur"; b.setAttribute("aria-pressed", !!s.ordi); };
  maj();
  return el("section", {class: "retenir ordi"}, el("h3", {}, "Sur ton ordinateur : " + l.ordi.titre), el("p", {}, fmt(l.ordi.but)), el("ol", {class: "etapes-projet"}, l.ordi.etapes.map(t => el("li", {}, fmt(t)))),
    voirFichiers(l.ordi.fichiers), l.ordi.code && [extrait(l.ordi.code), el("button", {class: "lien", onclick: () => telecharger(l.ordi.nom, l.ordi.code, "text/x-python")}, `Enregistrer ${l.ordi.nom}`)], el("div", {class: "outils"}, b, el("button", {class: "lien", onclick: () => aller("#/ordinateur")}, "Ça ne marche pas ?")));
}
function ecranRenfort(x) {
  const m = suiviExo(x.id);
  ecranExo("Renfort", lecon(x.lecon).module, {titre: x.titre, intro: `Pour consolider : ${lecon(x.lecon).titre}`, x, m, bravo: "Cette notion tient mieux.",
    suite: () => { const r = renforts()[0]; return el("div", {class: "outils"}, r && el("button", {class: "btn fort", onclick: () => aller(`#/renfort/${r.id}`)}, `Autre renfort : ${r.titre}`), bAccueil()); }});
}
function ecranProjet(n) {
  const p = PROJETS[n];
  ecranExo("Mini-projet", n, {titre: p.titre, intro: "Une étape à la fois. Exécute après chaque ligne importante.", x: p, m: suiviExo("projet-" + n), surReussite: () => noterJour("nouv"),
    bravo: "Garde ce programme : il prépare ton script final.",
    suite: () => el("div", {class: "outils"}, el("button", {class: "btn", onclick: () => telecharger(`projet_${n}.py`, etat.exos["projet-" + n].code, "text/x-python")}, "Enregistrer en .py"), bAccueil("Continuer", "btn fort"))});
}
function ecranMemoire(n) {
  const p = PROJETS[n];
  ecranExo("De mémoire", null, {titre: p.titre, intro: "Sans indice, sans mémo et sans relire ton ancien programme. Si tu bloques, c'est normal : cherche, c'est ce qui fixe la mémoire.", x: p, m: suiviExo("memoire-" + n), sansAide: true, surReussite: () => noterJour("actif"),
    bravo: "Tu sais le refaire seul. Compare avec ta première version : qu'as-tu écrit plus simplement ?",
    suite: () => el("div", {}, el("details", {}, el("summary", {}, "Voir ma première version"), extrait(etat.exos["projet-" + n].code || p.solution)), el("div", {class: "outils", style: "margin-top:10px"}, bAccueil()))});
}
/* Entretien : on répond à voix haute, on compare, on se juge. Ce qui coince revient en premier. */
function questionsEntretien() {
  const ouverte = q => q.apres === "script" ? etapesScript() >= 6 : finie(lecon(q.apres));
  const rang = x => { const s = etat.oral[x.id]; return !s ? 1 : s.ok ? 2 : 0; };
  const tirer = l => melanger(l).sort((a, b) => rang(a) - rang(b));
  const cours = tirer(LECONS.filter(finie).map(l => ({id: l.id, question: l.oral.question, modele: l.oral.modele, l})));
  const autres = tirer(ENTRETIEN.filter(ouverte)).slice(0, 2);
  return [...cours.slice(0, 5 - autres.length), ...autres];
}
function ecranEntretien() {
  const file = questionsEntretien(), rates = [];
  if (!file.length) return page("Entretien", el("h2", {}, "Termine d'abord une leçon"), el("p", {}, "Les questions portent sur ce que tu as appris."), el("div", {}, bAccueil()));
  const poser = i => {
    if (i === file.length) {
      noterJour("actif");
      return page("Entretien", el("h2", {}, rates.length ? `${rates.length} réponse${rates.length > 1 ? "s" : ""} à retravailler` : "À l'aise partout"),
        el("p", {}, rates.length ? "Ces questions reviendront en premier la prochaine fois." : "Recommence dans quelques jours, devant quelqu'un si tu peux."),
        rates.length > 0 && el("ul", {class: "etapes-projet"}, rates.map(x => el("li", {}, fmt(x.question), x.l && [" ", el("button", {class: "lien", onclick: () => aller(`#/${x.l.id}/cours`)}, `Revoir « ${x.l.titre} »`)]))),
        el("div", {class: "outils"}, bAccueil("Retour à l'accueil", "btn fort"), el("button", {class: "btn", onclick: ecranEntretien}, "Cinq autres questions")));
    }
    const x = file[i], debut = Date.now(), chrono = el("p", {class: "chrono"}, "0 s"), suite = el("div", {class: "reponse", "aria-live": "polite"});
    const t = setInterval(() => { if (!chrono.isConnected) return clearInterval(t); const n = Math.round((Date.now() - debut) / 1000); chrono.textContent = n < 60 ? `${n} s` : `${n} s : conclus en une phrase`; }, 1000);
    const noter = ok => { etat.oral[x.id] = {ok, maj: Date.now()}; sauver(); if (!ok) rates.push(x); poser(i + 1); };
    const b = el("button", {class: "btn fort", onclick: () => {
      clearInterval(t); b.remove();
      suite.replaceChildren(el("div", {class: "indice"}, el("strong", {}, x.modele ? "Une réponse possible" : "Ce que ta réponse doit contenir"), x.modele ? el("p", {}, fmt(x.modele)) : el("ul", {class: "etapes-projet"}, x.points.map(q => el("li", {}, fmt(q))))),
        el("p", {}, "As-tu dit l'essentiel, sans hésiter longtemps ?"), el("div", {class: "outils"}, el("button", {class: "btn", onclick: () => noter(true)}, "À l'aise"), el("button", {class: "btn", onclick: () => noter(false)}, "À retravailler")));
    }}, "J'ai répondu");
    page("Entretien", el("p", {class: "doux"}, `Question ${i + 1} sur ${file.length}`), el("h2", {}, fmt(x.question)), el("p", {}, "Réponds à voix haute, comme face à un recruteur. Vise 30 à 60 secondes."), chrono, el("div", {}, b), suite);
  };
  poser(0);
}
function ecranDefi(n) {
  const d = DEFIS[n];
  ecranExo("Défi de la semaine", n, {titre: d.titre, intro: "Page blanche, sans indice. Le mémo reste permis.", x: d, m: suiviExo("defi-" + n), sansAide: true, surReussite: () => { etat.defis[n] ??= auj(); sauver(); },
    bravo: "Explique ton code à voix haute, ligne par ligne, avant de fermer.", suite: () => bAccueil()});
}

/* Révision */
let file = null;
const melanger = t => { for (let i = t.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [t[i], t[k]] = [t[k], t[i]]; } return t; };
// Trois séries, un seul écran : la révision du jour, l'express et les cartes à écrire.
const toutesQcm = () => LECONS.filter(finie).flatMap(l => l.qcm.map((_, i) => ({type: "qcm", k: `${l.id}/${i}`, c: etat.cartes[`${l.id}/${i}`]})));
const fichesDues = () => fichesEnCartes().filter(x => x.c.du <= auj()).sort((a, b) => a.c.du.localeCompare(b.c.du));
const SERIES = {
  revision: {titre: "Révision", tirer: () => cartesDues()},
  express: {titre: "Express", tirer: () => melanger(toutesQcm()).slice(0, 5)},
  cartes: {titre: "Cartes à écrire", tirer: () => { const d = fichesDues(); return d.length ? d.slice(0, 8) : melanger(fichesEnCartes()).slice(0, 5); }}
};
// S'entraîner en avance ne repousse pas une carte. Se tromper la ramène toujours au lendemain.
function noterReponse(c, ok) {
  if (!ok || c.du <= auj()) noterCarte(c, ok);
  if (ok) file.juste++;
  file.i++; sauver();
}
// Deux codes sont jugés identiques si seuls changent les espaces, le type de guillemets ou les commentaires.
function normaliser(code) {
  return code.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\t/g, "    ").split("\n").map(l => {
    let r = "";
    for (const m of l.trim().matchAll(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(#.*)|([^"'#]+|["'])/g)) {
      if (m[1]) r += '"' + m[1].slice(1, -1) + '"';
      else if (m[3]) r += m[3].replace(/\s+/g, " ").replace(/ ?([^\w ]) ?/g, "$1");
    }
    return r.trim() && " ".repeat(l.search(/\S/)) + r.trim();
  }).filter(Boolean).join("\n");
}
const memeCode = (a, b) => normaliser(a) === normaliser(b);
function ecranSerie(mode) {
  const {titre, tirer} = SERIES[mode];
  if (!file) file = {mode, cartes: tirer(), i: 0, juste: 0};
  const {cartes, i} = file, n = cartes.length;
  if (i >= n) {
    const r = renforts()[0], juste = file.juste, revision = mode === "revision"; file = null;
    if (n) noterJour(revision ? "rev" : "actif");
    return page(titre, el("h2", {}, n ? `${juste} sur ${n}` : revision ? "Rien à réviser aujourd'hui" : "Termine d'abord une leçon"),
      el("p", {}, !n ? (revision ? "Les questions reviennent au bon moment, un peu avant que tu les oublies." : "L'entraînement porte seulement sur les leçons que tu as terminées.") : juste === n ? "Tout est retenu." : "Ce que tu as raté revient demain."),
      r && el("div", {class: "indice"}, el("p", {style: "margin-bottom:8px"}, `« ${lecon(r.lecon).titre} » t'a résisté. Un exercice de renfort, environ 3 min.`), el("button", {class: "btn", onclick: () => aller(`#/renfort/${r.id}`)}, r.titre)),
      el("div", {class: "outils"}, bAccueil("Continuer", "btn fort"), n > 0 && !revision && el("button", {class: "btn", onclick: () => ecranSerie(mode)}, "Encore une série")));
  }
  const x = cartes[i], suite = el("div", {"aria-live": "polite"});
  const suivant = () => el("button", {class: "btn fort", onclick: () => ecranSerie(mode)}, file.i < n ? "Suivante" : "Voir le résultat");
  if (x.type === "fiche") {
    const ed = editeur("", () => {}, () => comparerCode());
    const boutons = el("div", {class: "outils"}, el("button", {class: "btn fort", onclick: () => comparerCode()}, "Comparer"), el("button", {class: "lien", onclick: () => finir(false, "Voici le code")}, "Je ne sais pas"));
    const modele = () => [el("p", {}, "Une réponse possible :"), extrait(x.f.reponses[0])];
    const figer = () => { ed.t.readOnly = true; boutons.remove(); };
    function finir(ok, tete) {
      noterReponse(x.c, ok); figer();
      suite.replaceChildren(el("div", {class: "retour " + (ok ? "ok" : "non"), style: "margin-bottom:12px"}, el("p", {class: "tete"}, tete), !ok && modele()), suivant());
      suite.lastChild.focus({preventScroll: false});
    }
    function comparerCode() {
      if (ed.t.readOnly) return;
      if (!ed.t.value.trim()) return ed.t.focus();
      if (x.f.reponses.some(r => memeCode(r, ed.t.value))) return finir(true, "Exact");
      // Plusieurs codes peuvent être justes : en cas d'écart, c'est à toi de juger.
      figer();
      const juger = ok => { noterReponse(x.c, ok); ecranSerie(mode); };
      suite.replaceChildren(el("div", {class: "retour non"}, el("p", {class: "tete"}, "Ton code est différent"), modele(), el("p", {}, "Compare lettre par lettre. Ton code ferait-il exactement la même chose ?"),
        el("div", {class: "outils"}, el("button", {class: "btn", onclick: () => juger(false)}, "Non, à revoir"), el("button", {class: "btn", onclick: () => juger(true)}, "Oui, même résultat"))));
      suite.scrollIntoView({block: "nearest"});
    }
    page(titre, el("p", {class: "doux"}, `Carte ${i + 1} sur ${n} · ${lecon(x.f.lecon).titre}`), el("section", {class: "q", style: "border:0"}, el("h3", {}, fmt(x.f.consigne)), el("div", {class: "carte-code"}, ed.boite), boutons, suite));
    return ed.t.focus();
  }
  let question, code, options, source;
  if (x.type === "qcm") {
    const [id, j] = x.k.split("/"), l = lecon(id), q = l.qcm[j];
    question = q.question; code = q.code; source = l.titre; options = q.options.map((o, a) => ({...o, ok: a === q.bonne}));
  } else {
    // Les mauvaises réponses sont choisies pour être forcément fausses sur ce code.
    const e = x.c, faux = [[/\//, "Python divise par zéro."], [/\[/, "Python cherche une position qui n'existe pas dans une liste."], [/(int|float)\(/, "Python essaie de convertir en nombre un texte qui n'en est pas un."], [/while|for/, "La boucle ne s'arrête jamais."]].filter(([r]) => !r.test(e.code)).slice(0, 2);
    question = `Une de tes erreurs. Pourquoi Python s'arrête-t-il à la ligne ${e.ligne} ?`; code = e.code; source = "Carnet d'erreurs";
    options = [{texte: e.aide, retour: `Oui. Message d'origine : ${e.brut}`, ok: true}, ...faux.map(([, t]) => ({texte: t, retour: "Non : rien dans ce code ne provoque cela."}))];
  }
  melanger(options);
  const bs = options.map(o => el("button", {class: "opt", onclick: e => {
    bs.forEach((b, a) => { b.disabled = true; if (options[a].ok) b.classList.add("ok"); });
    if (!o.ok) e.currentTarget.classList.add("non");
    noterReponse(x.c, !!o.ok);
    const bonne = options.find(a => a.ok);
    suite.replaceChildren(el("div", {class: "retour " + (o.ok ? "ok" : "non"), style: "margin-bottom:12px"}, el("p", {class: "tete"}, o.ok ? "Bonne réponse" : "Pas cette fois"), el("p", {}, fmt(sansOui(o.retour))), !o.ok && x.type === "qcm" && el("p", {}, el("strong", {}, "La bonne réponse : "), fmt(sansOui(bonne.retour)))), suivant());
    suite.lastChild.focus({preventScroll: false});
  }}, fmt(o.texte)));
  page(titre, el("p", {class: "doux"}, `Question ${i + 1} sur ${n} · ${source}`), el("section", {class: "q", style: "border:0"}, el("h3", {}, fmt(question)), code && extrait(code), bs, suite));
}

/* Remise en ordre : le programme est exécuté, donc tout ordre qui marche est accepté. */
const lignesUtiles = code => code.split("\n").filter(l => l.trim() && !l.trim().startsWith("#"));
const programmes = () => LECONS.filter(finie).flatMap(l => [[l.id + "-reparer", l.reparer], [l.id + "-ecrire", l.ecrire], ...reserveDe(l.id).map(x => [x.id, x])].map(([id, x]) => ({id, x, l})))
  .filter(p => { const n = lignesUtiles(p.x.solution).length; return n >= 3 && n <= 10; });
function ecranOrdre() {
  // D'abord les programmes jamais réussis, puis les plus anciens.
  const vu = p => etat.exos["ordre-" + p.id] || {}, choix = melanger(programmes()).sort((a, b) => !!vu(a).reussi - !!vu(b).reussi || (vu(a).maj || 0) - (vu(b).maj || 0));
  if (!choix.length) return page("Remettre en ordre", el("h2", {}, "Termine d'abord une leçon"), el("p", {}, "L'entraînement porte seulement sur les leçons que tu as terminées."), el("div", {}, bAccueil()));
  const {id, x, l} = choix[0], vraies = lignesUtiles(x.solution).map(t => t.trim());
  let sel = -1, rates = 0, fini = false;
  const dispo = vraies.slice(), prog = [];
  for (let k = 0; k < 20 && dispo.join("\n") === vraies.join("\n"); k++) melanger(dispo);
  const zProg = el("div", {class: "ordre", role: "group", "aria-label": "Ton programme"}), zDispo = el("div", {class: "ordre", role: "group", "aria-label": "Lignes à placer"});
  const res = el("div", {"aria-live": "polite"}), titreDispo = el("h3", {}, "Lignes à placer");
  const action = (nom, f) => el("button", {class: "btn", onclick: () => { f(prog[sel]); dessiner(); }}, nom);
  const deplacer = d => { const [p] = prog.splice(sel, 1); sel = Math.max(0, Math.min(prog.length, sel + d)); prog.splice(sel, 0, p); };
  const outils = el("div", {class: "outils ordre-outils"}, action("Monter", () => deplacer(-1)), action("Descendre", () => deplacer(1)),
    action("Décaler à gauche", p => { p.d = Math.max(0, p.d - 1); }), action("Décaler à droite", p => { p.d = Math.min(4, p.d + 1); }), action("Retirer", p => { dispo.push(p.t); prog.splice(sel, 1); sel = Math.min(sel, prog.length - 1); }));
  const bVer = el("button", {class: "btn fort", onclick: verifier});
  function majBouton() {
    bVer.disabled = fini || (py.etat !== "echec" && (py.etat !== "pret" || dispo.length > 0));
    bVer.textContent = py.etat === "echec" ? "Relancer Python" : dispo.length ? `Encore ${dispo.length} ligne${dispo.length > 1 ? "s" : ""} à placer` : py.etat === "charge" ? "Python se charge" : "Vérifier";
  }
  function dessiner() {
    zProg.replaceChildren(...(prog.length ? prog.map((p, i) => el("button", {"aria-pressed": !fini && i === sel, disabled: fini, onclick: () => { sel = i; dessiner(); }}, el("code", {}, "    ".repeat(p.d), colorer(p.t)))) : [el("p", {class: "doux"}, "Touche une ligne ci-dessous pour la placer ici.")]));
    zDispo.replaceChildren(...dispo.map((t, i) => el("button", {onclick: () => {
      const p = prog[sel], d = p ? p.d + (/:$/.test(p.t) ? 1 : 0) : 0; // la ligne arrive sous celle qui est choisie
      prog.splice(++sel, 0, {t, d}); dispo.splice(i, 1); dessiner();
    }}, el("code", {}, colorer(t)))));
    zDispo.hidden = titreDispo.hidden = !dispo.length; outils.hidden = fini || sel < 0; majBouton();
  }
  async function verifier() {
    if (py.etat === "echec") return py.demarrer();
    if (py.etat !== "pret" || dispo.length) return;
    if (py.aCharger(x.solution)) res.replaceChildren(el("p", {class: "doux"}, ATTENTE));
    const r = await py.lancer(prog.map(p => "    ".repeat(p.d) + p.t).join("\n"), x.controles, () => {}, x.fichiers);
    if (r.controle?.reussi) {
      fini = true; const m = suiviExo("ordre-" + id); m.reussi = true; m.maj = Date.now(); noterJour("actif"); dessiner();
      return res.replaceChildren(el("div", {class: "retour ok"}, el("p", {class: "tete"}, "Dans le bon ordre"), el("p", {}, "Explique à voix haute pourquoi chaque ligne est à sa place."), image(r), el("div", {class: "outils"}, el("button", {class: "btn fort", onclick: ecranOrdre}, "Un autre programme"), bAccueil())));
    }
    rates++;
    res.replaceChildren(el("div", {class: "retour non"}, el("p", {class: "tete"}, "Pas encore"),
      el("p", {}, r.interrompu ? "Le programme ne s'arrête pas : une ligne de la boucle est mal placée ou mal décalée." : r.erreur ? [r.erreur.ligne && `Ligne ${r.erreur.ligne} : `, fmt(r.erreur.aide)] : "Le programme s'exécute, mais le résultat n'est pas bon dans tous les cas. Vérifie l'ordre et les décalages."),
      rates >= 3 && el("details", {}, el("summary", {}, "Voir un ordre qui marche"), extrait(lignesUtiles(x.solution).join("\n")))),
      ...(r.erreur || r.interrompu || !x.attendu.length ? [] : [comparer("Attendu", x.attendu.join("\n"), "Ton programme affiche", r.sortie)]));
    res.scrollIntoView({block: "nearest"});
  }
  page("Remettre en ordre", el("p", {class: "doux"}, l.titre), el("p", {}, fmt(x.consigne)), voirFichiers(x.fichiers), resultatAttendu(x), el("h3", {}, "Ton programme"), zProg, outils, titreDispo, zDispo, el("div", {}, bVer), res);
  py.suivre = majBouton; dessiner();
}

/* Contrôle : 3 lectures de code et 2 programmes, tirés selon la tentative. */
function ecranControle(n) {
  const P = CONTROLES[n], c = etat.controles[n] ??= {tentatives: 0, meilleur: 0, dernier: null, rates: [], cours: null};
  if (!c.cours) {
    const pret = leconsDe(n).every(finie) && projetFait(n);
    return page(`Contrôle du module ${n}`, el("h2", {}, "Sans aide"), el("p", {}, `Trois codes à lire, deux programmes à écrire. Pas d'indice, pas de mémo, une seule validation par question. Il faut ${SEUIL} sur 5 pour valider le module.`),
      !pret && el("p", {class: "retour non"}, "Tu n'as pas encore terminé les leçons et le mini-projet de ce module. Tu peux le tenter pour te situer."),
      c.dernier != null && el("p", {class: "doux"}, `Dernier score : ${c.dernier} sur 5. Meilleur : ${c.meilleur} sur 5.`),
      el("div", {}, el("button", {class: "btn fort", onclick: () => {
        const t = c.tentatives, a = P.predire.length, b = P.coder.length;
        c.cours = {q: [0, 1, 2].map(j => ["predire", (t * 3 + j) % a]).concat([0, 1].map(j => ["coder", (t * 2 + j) % b])), r: []}; sauver(); afficher();
      }}, c.dernier != null ? "Repasser le contrôle" : "Commencer")));
  }
  const i = c.cours.r.length;
  if (i >= c.cours.q.length) {
    const score = c.cours.r.filter(Boolean).length, ok = score >= SEUIL;
    const rates = [...new Set(c.cours.q.filter((_, a) => !c.cours.r[a]).map(([t, a]) => P[t][a].lecon))];
    Object.assign(c, {tentatives: c.tentatives + 1, dernier: score, meilleur: Math.max(c.meilleur, score), rates, cours: null});
    noterJour("nouv"); sauver();
    return page(`Contrôle du module ${n}`, el("h2", {}, `${score} sur 5`), el("p", {class: "retour " + (ok ? "ok" : "non")}, ok ? "Module validé." : "Pas encore. Reprends les points ci-dessous, puis repasse le contrôle : les questions changeront en partie."),
      rates.length > 0 && [el("h3", {}, "À revoir"), rates.map(id => el("div", {}, el("button", {class: "btn", onclick: () => aller(`#/${id}/cours`)}, lecon(id).titre)))],
      el("div", {}, bAccueil("Continuer", "btn fort")));
  }
  const [type, a] = c.cours.q[i], x = P[type][a], titre = `Contrôle, question ${i + 1} sur 5`;
  const repondre = ok => { c.cours.r.push(!!ok); noterJour("actif"); };
  const bSuiv = () => el("button", {class: "btn fort", onclick: () => afficher()}, i < 4 ? "Question suivante" : "Voir mon score");
  if (type === "predire") {
    const t = el("textarea", {class: "libre-texte court mono", "aria-label": "Ta réponse", autocapitalize: "off", autocorrect: "off", spellcheck: "false", placeholder: "Une ligne affichée par ligne"}), suite = el("div", {"aria-live": "polite"});
    const b = el("button", {class: "btn fort", onclick: () => {
      if (!t.value.trim()) return t.focus();
      const ok = memeTexte(t.value, x.attendu.join("\n")); repondre(ok); t.disabled = true; b.remove();
      suite.replaceChildren(el("p", {class: "retour " + (ok ? "ok" : "non"), style: "margin-bottom:12px"}, ok ? "Exact." : "Non. Python affiche :"), !ok && el("div", {style: "margin-bottom:12px"}, sortie(x.attendu)) || "", bSuiv());
    }}, "Valider ma réponse");
    return page(titre, el("h2", {}, "Qu'affiche ce code ?"), voirFichiers(x.fichiers), extrait(x.code), t, el("div", {}, b), suite);
  }
  const at = atelier({code: c.cours.code ?? x.code, depart: x.code, exercice: x, unique: true, surChange: v => { c.cours.code = v; sauver(); },
    surResultat(ok, source, res, r) {
      if (r.erreur || r.interrompu) return res.append(el("p", {class: "doux"}, "Ton code s'est arrêté : cette validation ne compte pas."));
      delete c.cours.code; repondre(ok);
      res.prepend(el("div", {class: "retour " + (ok ? "ok" : "non")}, el("p", {style: "margin-bottom:10px"}, ok ? "Juste." : "Raté pour cette fois."), bSuiv()));
    }});
  app.replaceChildren(haut(titre), el("main", {class: "corps"}, double(el("div", {class: "texte"}, el("h2", {}, "Écris le programme"), el("p", {}, fmt(x.consigne)), voirFichiers(x.fichiers), el("h3", {}, "Résultat attendu"), resultatAttendu(x)), at)));
}

function ecranCarnet() {
  const e = etat.erreurs, types = {};
  e.forEach(x => types[x.type] = (types[x.type] || 0) + x.nb);
  const top = Object.entries(types).sort((a, b) => b[1] - a[1])[0];
  page("Carnet d'erreurs", el("h2", {}, e.length ? "Tes erreurs, pour ne plus les refaire" : "Aucune erreur pour l'instant"),
    el("p", {}, e.length ? `La plus fréquente : ${top[0]}, ${top[1]} fois. Ces erreurs reviennent dans tes révisions.` : "Quand Python s'arrêtera sur ton code, la ligne fautive sera rangée ici avec son explication, puis reviendra dans tes révisions."),
    e.map(x => el("section", {class: "q"}, el("p", {class: "doux"}, `${x.type} · ${x.nb} fois · ${x.vu.split("-").reverse().join("/")}`), extrait(x.texte), el("p", {}, fmt(x.aide)))));
}
// Les pannes les plus courantes hors de l'appli. Le message d'abord, tel qu'il apparaît dans le terminal.
const PANNES = [
  ["'py' n'est pas reconnu / command not found: python3", "Le terminal ne trouve pas Python.", ["Ferme le terminal, ouvres-en un nouveau et réessaie : il ne voit pas ce qui a été installé après son ouverture.", "Sous Windows, essaie `python premier.py` à la place de `py premier.py`.", "Si rien ne change, réinstalle Python depuis `python.org/downloads`. Sous Windows, coche « Add python.exe to PATH » si la case apparaît."]],
  ["can't open file 'premier.py': No such file or directory", "Python marche, mais ton programme n'est pas dans le dossier où se trouve le terminal.", ["Affiche le contenu du dossier : `dir` sous Windows, `ls` sur Mac.", "Si `premier.py` n'y est pas, rouvre le terminal dans le bon dossier.", "Si tu vois `premier.py.txt`, renomme le fichier : ton éditeur a ajouté une extension."]],
  ["FileNotFoundError: No such file or directory: 'meteo.csv'", "Ton programme se lance, mais il ne trouve pas le fichier de données.", ["Range le CSV dans le même dossier que le programme.", "Ouvre le terminal dans ce dossier avant de lancer.", "Compare le nom lettre par lettre, avec l'extension."]],
  ["ModuleNotFoundError: No module named 'pandas'", "L'outil n'est pas installé pour le Python que tu utilises.", ["Sous Windows : `py -m pip install pandas matplotlib`.", "Sur Mac : `python3 -m pip install pandas matplotlib`.", "Lance ensuite ton programme avec la même commande, `py` ou `python3`."]],
  ["TypeError sur une ligne avec .mean() ou .sum()", "La colonne contient du texte. Souvent, ses nombres sont écrits `2,5` au lieu de `2.5`.", ["Ajoute `decimal=\",\"` dans `pd.read_csv(...)`.", "Si l'erreur reste, ouvre le CSV et cherche un mot ou une unité au milieu des nombres."]],
  ["AttributeError: module 'pandas' has no attribute 'read_csv'", "Un de tes fichiers s'appelle sans doute `pandas.py`. Python l'ouvre à la place du vrai outil.", ["Renomme ton fichier, par exemple en `calcul.py`.", "Ne donne jamais à un programme le nom d'un outil : ni `pandas.py`, ni `matplotlib.py`."]],
  ["UnicodeDecodeError: 'utf-8' codec can't decode byte...", "Le CSV vient souvent d'Excel, qui a enregistré les accents autrement.", ["Ajoute `encoding=\"cp1252\"` dans `pd.read_csv(...)`.", "Ou enregistre de nouveau le fichier depuis Excel, au format « CSV UTF-8 »."]],
  [">>> py premier.py puis SyntaxError", "Les trois chevrons `>>>` indiquent que tu es déjà dans Python. La commande `py premier.py` s'écrit dans le terminal, pas ici.", ["Tape `exit()`, puis Entrée.", "Relance ta commande."]],
  ["Une fenêtre s'ouvre et se referme aussitôt", "Le programme s'est exécuté, mais la fenêtre a disparu avec le résultat.", ["Ne double-clique pas sur le fichier : lance-le depuis un terminal."]],
  ["Rien ne s'affiche, sans erreur", "Le programme a peut-être fait son travail en silence.", ["Pour voir une valeur, il faut un `print()`.", "Pour un graphique, regarde si l'image est dans le dossier, ou ajoute `plt.show()` à la fin."]]
];
function ecranOrdinateur() {
  page("Sur mon ordinateur", el("h2", {}, "Quand ça plante hors de l'appli"), el("p", {}, "Lis d'abord la dernière ligne du message : c'est elle qui nomme l'erreur. Cherche-la ensuite ci-dessous."),
    PANNES.map(([m, cause, quoi]) => el("details", {class: "panne-ordi"}, el("summary", {}, el("code", {}, m)), el("p", {}, fmt(cause)), el("ol", {class: "etapes-projet"}, quoi.map(x => el("li", {}, fmt(x)))))),
    el("p", {class: "doux"}, "Ton erreur n'est pas là ? Copie la dernière ligne dans un moteur de recherche, sans le nom de tes fichiers."), el("div", {}, bAccueil()));
}
/* Projet final : des étapes, un critère pour chacune, mais jamais le code. */
const SCRIPT = [
  {id: "sujet", titre: "Choisis une question et un fichier", quoi: ["Pars d'une question à laquelle un graphique peut répondre, comme « pleut-il plus en hiver ? ».", "Cherche un CSV sur `data.gouv.fr`, ou prends le tien.", "Prends petit : moins de 5 000 lignes et une colonne de nombres au moins."], ok: "Tu peux dire ta question en une phrase, et le fichier est dans ton dossier."},
  {id: "regarder", titre: "Regarde le fichier avant de coder", quoi: ["Ouvre-le avec un éditeur de texte.", "Note le séparateur, la virgule ou le point des nombres, et le nom exact de deux colonnes."], ok: "Tu sais quoi écrire dans `sep` et `decimal`.", aide: "m5-l2"},
  {id: "lire", titre: "Lis-le avec Python", quoi: ["Crée un nouveau fichier `.py`, sans recopier un ancien programme.", "Affiche le nombre de lignes et une colonne."], ok: "Le nombre de lignes correspond à celui du fichier, sans compter l'en-tête.", aide: "m5-l2"},
  {id: "nettoyer", titre: "Compte les trous", quoi: ["Affiche le nombre de cases vides de ta colonne.", "Décide quoi en faire et écris ta raison dans un commentaire."], ok: "Tu peux expliquer ton choix.", aide: "m5-l5"},
  {id: "calculer", titre: "Calcule deux chiffres", quoi: ["Une moyenne ou un maximum, puis un nombre obtenu avec un filtre.", "Affiche-les dans une phrase."], ok: "Tu as vérifié un résultat à la main, sur quelques lignes.", aide: "m5-l3"},
  {id: "tracer", titre: "Trace le graphique", quoi: ["Un titre qui répond à ta question, un nom et une unité sur chaque axe.", "Enregistre l'image."], ok: "Une personne qui ne connaît pas ton sujet comprend l'image sans toi.", aide: "m5-l4"},
  {id: "publier", titre: "Publie sur GitHub", quoi: ["Enregistre le modèle de `README.md` ci-dessous et complète-le.", "Sur `github.com`, crée un dépôt public, puis ajoute tes fichiers avec « Add file » et « Upload files » : le programme, le CSV, l'image et le README.", "Ne publie aucune donnée personnelle : tout le monde pourra lire ces fichiers."], ok: "Le lien s'ouvre dans une fenêtre de navigation privée."},
  {id: "raconter", titre: "Prépare-toi à en parler", quoi: ["Réécris le programme de mémoire, sans regarder la première version.", "Réponds à voix haute : quelle était ta question ? Qu'est-ce qui a bloqué ? Que ferais-tu avec une semaine de plus ?"], ok: "Tu expliques chaque ligne sans la lire."}
];
const etapesScript = () => SCRIPT.filter(x => etat.script.fait[x.id]).length;
const README = "# Titre du projet\n\nMa question : ...\n\n![Graphique](graphique.png)\n\n## Réponse\n\nCe que montre le graphique, en deux phrases.\n\n## Données\n\nSource : ... (lien et date de téléchargement)\nNettoyage : ce que j'ai fait des cases vides, et pourquoi.\n\n## Lancer le programme\n\n    python -m pip install pandas matplotlib\n    python mon_script.py\n";
function ecranScript() {
  const compte = el("p", {class: "doux", "aria-live": "polite"}), maj = () => { compte.textContent = `${etapesScript()} étape${etapesScript() > 1 ? "s" : ""} sur ${SCRIPT.length}`; };
  const note = (k, nom, ex) => { const t = el("textarea", {class: "libre-texte", "aria-label": nom, placeholder: ex, oninput: () => { etat.script[k] = t.value; sauver(); }}); t.value = etat.script[k]; return t; };
  const suivante = SCRIPT.find(x => !etat.script.fait[x.id])?.id;
  maj();
  page("Ton script final", el("h2", {}, "Un fichier, une question, un graphique"), el("p", {}, fmt("Ce projet se fait sur ton ordinateur. L'appli te guide, mais n'affiche jamais le code : c'est ce qui le rendra défendable en entretien.")), compte,
    SCRIPT.map((x, i) => {
      const b = el("button", {class: "btn", onclick: () => { etat.script.fait[x.id] = !etat.script.fait[x.id]; if (etat.script.fait[x.id]) noterJour("actif"); sauver(); etatB(); maj(); }}), etatB = () => { const f = !!etat.script.fait[x.id]; b.textContent = f ? "Fait ✓" : "Marquer comme fait"; b.setAttribute("aria-pressed", f); };
      etatB();
      return el("details", {class: "panne-ordi etape-script", open: x.id === suivante}, el("summary", {}, el("strong", {}, `${i + 1}. ${x.titre}`)), el("ol", {class: "etapes-projet"}, x.quoi.map(t => el("li", {}, fmt(t)))),
        x.id === "sujet" && note("idee", "Ma question et mon fichier", "Ma question, et où j'ai trouvé le fichier"), x.id === "raconter" && note("oral", "Mes réponses", "Tes réponses, en quelques mots"),
        x.id === "publier" && el("div", {}, el("button", {class: "lien", onclick: () => telecharger("README.md", README, "text/markdown")}, "Enregistrer README.md")),
        el("p", {class: "critere"}, el("strong", {}, "C'est bon quand : "), fmt(x.ok)),
        el("div", {class: "outils"}, b, x.aide && el("button", {class: "lien", onclick: () => aller(`#/${x.aide}/cours`)}, `Revoir « ${lecon(x.aide).titre} »`)));
    }), el("div", {class: "outils"}, bAccueil(), el("button", {class: "lien", onclick: () => aller("#/ordinateur")}, "Ça plante sur mon ordinateur")));
}
/* ---------- Installer, hors ligne, tester l'appareil ---------- */
const BASE_PYTHON = $("#worker-js").textContent.match(/BASE = "([^"]+)"/)[1], CACHE_PYTHON = "pyterrain-python " + BASE_PYTHON;
const enLigneSur = location.protocol.startsWith("http") && window.isSecureContext;
let invite = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); invite = e; if (location.hash === "#/installer") afficher(); });
addEventListener("appinstalled", () => { invite = null; });
if (enLigneSur) try { navigator.serviceWorker?.register("sw.js").catch(() => {}); } catch { /* navigation privée : pas de mode hors ligne */ }
// Tous les fichiers de Python, pandas et matplotlib, d'après la liste publiée par Pyodide.
async function fichiersPython(lire) {
  const {packages} = await (await lire("pyodide-lock.json")).json(), noms = new Set();
  const ajouter = n => { const p = packages[n]; if (!p || noms.has(p.file_name)) return; noms.add(p.file_name); p.depends.forEach(d => ajouter(d)); };
  ajouter("pandas"); ajouter("matplotlib");
  return ["pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", ...noms];
}
async function horsLignePret() {
  try {
    if (!(await navigator.serviceWorker.getRegistration())?.active) return false;
    const c = await caches.open(CACHE_PYTHON), lire = async n => { const r = await c.match(BASE_PYTHON + n); if (!r) throw 0; return r; };
    for (const n of await fichiersPython(lire)) await lire(n);
    return true;
  } catch { return false; }
}
async function preparerHorsLigne(suivre) {
  await navigator.serviceWorker.ready;
  const c = await caches.open(CACHE_PYTHON);
  const lire = async n => {
    const url = BASE_PYTHON + n, deja = await c.match(url); if (deja) return deja;
    const r = await fetch(url, {credentials: "omit"}); if (!r.ok) throw new Error(n);
    await c.put(url, r.clone()); return r;
  };
  const noms = await fichiersPython(lire);
  for (const [i, n] of noms.entries()) { suivre(`Fichier ${i + 1} sur ${noms.length}`); await lire(n); }
  try { await navigator.storage?.persist?.(); } catch { /* facultatif */ }
}
const NAVIGATEUR = () => navigator.userAgent.replace(/^Mozilla\/5\.0 /, "");
async function testerAppareil(noter) {
  const essai = async (nom, f) => { let ok = false, d = ""; try { const r = await f(); ok = r === true; if (!ok) d = String(r ?? ""); } catch (e) { d = String(e?.message || e); } noter(nom, ok, d.slice(0, 160)); };
  const attendre = async () => { for (let i = 0; py.etat !== "pret"; i++) { if (py.etat === "echec" || i > 450) throw new Error("Python : " + py.etat); await new Promise(r => setTimeout(r, 200)); } };
  const lancer = async code => { await attendre(); const r = await py.lancer(code, null, () => {}); return {...r, dit: (r.sortie || "").trim() || r.erreur?.brut || r.interrompu || ""}; };
  await essai("La progression est enregistrée", () => { sauver(); return JSON.parse(localStorage.getItem(CLE)).version === 1; });
  await essai("Rien ne dépasse de l'écran", () => document.documentElement.scrollWidth <= innerWidth || `${document.documentElement.scrollWidth} pour ${innerWidth}`);
  await essai("Python démarre et calcule", async () => { const r = await lancer("n = 6 * 7\nprint(f\"{n}\")"); return r.dit === "42" || r.dit; });
  await essai("pandas lit un tableau", async () => { const r = await lancer("import pandas as pd\ndf = pd.DataFrame({'a': [1, 3]})\nprint(df['a'].mean())"); return r.dit === "2.0" || r.dit; });
  await essai("matplotlib trace un graphique", async () => { const r = await lancer("import matplotlib.pyplot as plt\nplt.plot([1, 2], [3, 4])"); return !!r.image || r.dit; });
  await essai("Mode hors ligne prêt", async () => await horsLignePret() || "pas encore préparé");
}
function ecranInstaller() {
  const installee = matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;
  const etatHL = el("p", {"aria-live": "polite"}, "Vérification..."), bHL = el("button", {class: "btn", hidden: true, onclick: async () => {
    bHL.disabled = true;
    try { await preparerHorsLigne(t => { etatHL.textContent = t; }); } catch { /* le contrôle ci-dessous donne le vrai résultat */ }
    bHL.disabled = false; montrer(true);
  }}, "Préparer le hors ligne");
  const montrer = async essaye => {
    if (!enLigneSur || !("serviceWorker" in navigator) || !window.caches) { etatHL.textContent = "Ce navigateur ne permet pas le mode hors ligne ici."; return; }
    const ok = await horsLignePret(); bHL.hidden = ok;
    etatHL.textContent = ok ? "Prêt. Ferme l'appli, coupe la connexion et rouvre-la une fois pour vérifier." : essaye ? "Le téléchargement n'est pas allé au bout. Vérifie ta connexion et la place libre, puis réessaie." : "Télécharge Python et ses outils une fois, environ 30 Mo, de préférence en Wi-Fi.";
  };
  const liste = el("ul", {class: "essais", "aria-live": "polite"}), copier = el("div");
  const bTest = el("button", {class: "btn", onclick: async () => {
    const lignes = [`PyTerrain ${VERSION}, écran ${innerWidth} x ${innerHeight}`, NAVIGATEUR()]; bTest.disabled = true; liste.replaceChildren(); copier.replaceChildren();
    await testerAppareil((nom, ok, d) => { lignes.push(`${ok ? "OK" : "NON"} ${nom}${d ? " : " + d : ""}`); liste.append(el("li", {class: ok ? "oui" : "a-voir"}, el("strong", {}, ok ? "OK" : "À voir"), ` ${nom}`, d && el("span", {class: "doux"}, ` (${d})`))); });
    bTest.disabled = false;
    copier.replaceChildren(el("button", {class: "btn", onclick: async () => { try { await navigator.clipboard.writeText(lignes.join("\n")); avis("Rapport copié."); } catch { avis("Copie refusée : fais plutôt une capture d'écran."); } }}, "Copier le rapport"));
  }}, "Lancer le test");
  page("Installer l'appli", el("h2", {}, "PyTerrain sur ton appareil"),
    el("section", {class: "q"}, el("h3", {}, "Installer"), installee ? el("p", {}, "C'est fait : tu utilises l'appli installée.") : invite ? [el("p", {}, "PyTerrain aura son icône et s'ouvrira sans la barre du navigateur."), el("div", {}, el("button", {class: "btn fort", onclick: async () => { const i = invite; invite = null; i.prompt(); await i.userChoice; afficher(); }}, "Installer PyTerrain"))]
      : el("ul", {class: "etapes-projet"}, ["Android, Chrome : menu ⋮, puis « Ajouter à l'écran d'accueil » ou « Installer ».", "iPhone, Safari : bouton Partager, puis « Sur l'écran d'accueil ».", "Ordinateur, Chrome ou Edge : icône d'installation dans la barre d'adresse."].map(t => el("li", {}, fmt(t)))),
      el("p", {class: "doux"}, fmt("Sur iPhone, l'appli installée peut démarrer sans ta progression : exporte-la avant, puis importe-la dedans."))),
    el("section", {class: "q"}, el("h3", {}, "Travailler hors ligne"), etatHL, el("div", {}, bHL)),
    el("section", {class: "q"}, el("h3", {}, "Tester cet appareil"), el("p", {}, fmt("Six vérifications, environ une minute. Le rapport reste chez toi : copie-le si tu veux signaler un problème.")), el("div", {}, bTest), liste, copier),
    el("div", {}, bAccueil()));
  montrer();
}
function ecranMethode() {
  const bloc = (t, ...p) => el("section", {class: "q"}, el("h3", {}, t), p.map(x => Array.isArray(x) ? el("ol", {class: "etapes-projet"}, x.map(y => el("li", {}, fmt(y)))) : el("p", {}, fmt(x))));
  page("Méthode", el("h2", {}, "Comment travailler avec PyTerrain"),
    bloc("Chaque jour, 15 minutes", "Accroche la séance à une habitude que tu as déjà. Un jour manqué par semaine ne casse pas ta série.", ["Révise : l'appli choisit les questions.", "Avance d'une leçon, pas plus.", "Prédis toujours le résultat avant d'exécuter. L'écart entre ta prédiction et Python t'apprend plus que la bonne réponse."]),
    bloc("Quand ton code plante", ["Lis la ligne signalée, puis celle juste au-dessus.", "Formule une hypothèse à voix haute : « je pense que... ».", "Change une seule chose.", "Exécute. Si ça ne marche pas, annule et essaie une autre hypothèse."]),
    bloc("Quand ton code tourne mais donne un résultat faux", ["Prends un cas que tu sais calculer de tête.", "Ajoute des `print()` pour voir la valeur des variables à chaque étape.", "Teste les limites : zéro, la valeur exacte du seuil, une liste d'un seul élément."]),
    bloc("Face à une page blanche", ["Résous un exemple à la main, sur papier.", "Écris les étapes en français, une par ligne, en commentaires.", "Code la première, exécute, puis passe à la suivante."]),
    bloc("Chaque semaine, 45 minutes sur ordinateur", "Relève le défi quand il est disponible. Sinon, reprends un ancien mini-projet et réécris-le sans regarder ta version."),
    bloc("Avant de demander une solution", "Demande un indice, à l'appli ou à une IA, jamais le code. Un code que tu n'as pas écrit ne te servira pas en entretien."),
    el("div", {}, bAccueil()));
}
function ecranLibre() {
  const at = atelier({code: etat.libre.code || '# Écris ce que tu veux ici\nprint("Bonjour")', surChange: v => { etat.libre = {code: v, maj: Date.now()}; sauver(); }});
  at.boite.style.flex = 1;
  const h = haut("Essai libre");
  h.append(el("button", {class: "lien", onclick: () => telecharger("essai.py", at.ed.t.value, "text/x-python")}, "Enregistrer en .py"));
  app.replaceChildren(h, el("main", {class: "corps"}, at.boite));
}
function afficher() {
  if (py.enCours) py.arreter("stop");
  if (file && location.hash !== "#/" + file.mode) file = null;
  $("#memo").close();
  py.suivre = () => {};
  document.documentElement.dataset.mode = etat.mode || "";
  if (!etat.mode) return ecranChoix();
  const [, a, b] = location.hash.split("/"), l = LECONS.find(x => x.id === a);
  if (a === "libre") ecranLibre();
  else if (l) ecranLecon(l, ETAPES.some(e => e[0] === b) ? b : "cours");
  else if (Object.hasOwn(SERIES, a || "")) ecranSerie(a);
  else if (a === "ordre") ecranOrdre();
  else if (a === "carnet") ecranCarnet();
  else if (a === "methode") ecranMethode();
  else if (a === "renfort" && RESERVE.some(x => x.id === b)) ecranRenfort(RESERVE.find(x => x.id === b));
  else if (a === "projet" && PROJETS[b]) ecranProjet(b);
  else if (a === "defi" && DEFIS[b]) ecranDefi(b);
  else if (a === "controle" && CONTROLES[b]) ecranControle(b);
  else if (a === "ordinateur") ecranOrdinateur();
  else if (a === "script") ecranScript();
  else if (a === "memoire" && PROJETS[b] && projetFait(b)) ecranMemoire(b);
  else if (a === "entretien") ecranEntretien();
  else if (a === "installer") ecranInstaller();
  else ecranAccueil();
}
/* Clavier du téléphone : la hauteur suit la zone visible, la barre de symboles reste au-dessus. */
const vv = window.visualViewport; let plein = 0;
function hauteur() {
  if (!vv || vv.scale > 1.05) return;
  plein = Math.max(plein, vv.height);
  document.body.style.height = vv.height + "px";
  const f = document.activeElement, zone = vv.height >= plein * 0.75 ? "" : f?.closest(".ed") ? "ed" : f?.matches(".res textarea") ? "res" : "";
  if (zone) document.documentElement.dataset.clavier = zone; else delete document.documentElement.dataset.clavier;
  if (vv.offsetTop) scrollTo(0, 0);
}
vv?.addEventListener("resize", hauteur);
addEventListener("focusin", hauteur); addEventListener("focusout", () => setTimeout(hauteur, 50));
addEventListener("orientationchange", () => { plein = 0; });
addEventListener("hashchange", afficher);
// Après minuit, la séance du jour se met à jour au retour sur la page.
let jourAffiche = auj();
document.addEventListener("visibilitychange", () => { if (!document.hidden && auj() !== jourAffiche) { jourAffiche = auj(); if (!location.hash.slice(2)) afficher(); } });

/* Nouvelle version : version.json est écrit par construire.py et publié avec la page. */
const VERSION = $("meta[name=version]").content;
const plusRecente = (a, b) => { const [x, y] = a.split(".").map(Number), [z, t] = b.split(".").map(Number); return x > z || (x === z && y > t); };
let majVue = 0, majRefusee = "";
async function chercherMaj() {
  if (!location.protocol.startsWith("http") || document.hidden || Date.now() - majVue < 60000) return;
  majVue = Date.now();
  try {
    const {version} = await (await fetch("version.json?t=" + majVue, {cache: "no-store"})).json();
    if (/^\d+\.\d+$/.test(version) && plusRecente(version, VERSION) && version !== majRefusee) proposerMaj(version);
  } catch { /* hors ligne : on réessaiera */ }
}
function proposerMaj(version) {
  const b = el("button", {class: "btn fort", onclick: async () => {
    b.disabled = true; sauver();
    try { await fetch(location.pathname, {cache: "reload"}); } catch { /* on recharge quand même */ }
    location.reload();
  }}, "Recharger");
  $("#maj").replaceChildren(el("span", {}, `La version ${version} est en ligne. Ta progression est gardée.`), el("div", {class: "outils"}, b, el("button", {class: "lien", onclick: () => { majRefusee = version; $("#maj").hidden = true; }}, "Plus tard")));
  $("#maj").hidden = false;
}
document.addEventListener("visibilitychange", chercherMaj);
setInterval(chercherMaj, 600000);

creerCartes(); if (etat.mode) sauver();
appliquerAffichage(); hauteur(); afficher(); py.demarrer(); chercherMaj();
