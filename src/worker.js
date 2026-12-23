const BASE = "https://cdn.jsdelivr.net/pyodide/v0.29.4/full/";
let executer, preparer, python;
onmessage = async ({data: m}) => {
  if (m.type === "init") {
    try {
      importScripts(BASE + "pyodide.js");
      const py = python = await loadPyodide({indexURL: BASE});
      py.runPython(m.moteur);
      executer = py.globals.get("executer"); preparer = py.globals.get("preparer_outils");
      postMessage({type: "pret"});
    } catch (e) { postMessage({type: "echec", texte: String(e && e.message || e)}); }
  } else {
    if (m.outils) {
      // pandas et matplotlib sont lourds : chargés à la première demande, avant le chronomètre.
      try { await python.loadPackage(["pandas", "matplotlib"]); preparer(); postMessage({type: "outils"}); }
      catch (e) { return postMessage({type: "fin", res: {sortie: "", controle: null, image: null, erreur: {ligne: null, brut: String(e && e.message || e).slice(-300), aide: "Les outils de données n'ont pas pu se charger. Vérifie ta connexion, puis réessaie."}}}); }
    }
    try {
      const r = executer(m.code, JSON.stringify(m.controles || null), t => postMessage({type: "sortie", texte: t}), JSON.stringify(m.fichiers || null));
      postMessage({type: "fin", res: JSON.parse(r)});
    } catch (e) {
      postMessage({type: "fin", res: {sortie: "", controle: null, erreur: {ligne: null, brut: String(e && e.message || e).slice(-300), aide: "Python s'est arrêté de façon inattendue. Recharge la page si cela se répète."}}});
    }
  }
};
