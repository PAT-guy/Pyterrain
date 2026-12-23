const BASE = "https://cdn.jsdelivr.net/pyodide/v0.29.4/full/";
let executer;
onmessage = async ({data: m}) => {
  if (m.type === "init") {
    try {
      importScripts(BASE + "pyodide.js");
      const py = await loadPyodide({indexURL: BASE});
      py.runPython(m.moteur);
      executer = py.globals.get("executer");
      postMessage({type: "pret"});
    } catch (e) { postMessage({type: "echec", texte: String(e && e.message || e)}); }
  } else {
    try {
      const r = executer(m.code, JSON.stringify(m.controles || null), t => postMessage({type: "sortie", texte: t}));
      postMessage({type: "fin", res: JSON.parse(r)});
    } catch (e) {
      postMessage({type: "fin", res: {sortie: "", controle: null, erreur: {ligne: null, brut: String(e && e.message || e).slice(-300), aide: "Python s'est arrêté de façon inattendue. Recharge la page si cela se répète."}}});
    }
  }
};
