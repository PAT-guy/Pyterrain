"""Assemble les fichiers de src/ en un seul fichier HTML.

Usage : python3 construire.py
Produit index.html, sw.js et version.json (le site) et livraisons/PyTerrain_VX.Y.html (la copie à garder).
"""
import json
import re
import urllib.parse
from pathlib import Path

RACINE = Path(__file__).resolve().parent
SRC = RACINE / "src"


def lire(nom):
    return (SRC / nom).read_text(encoding="utf-8")


def assembler():
    json.loads(lire("contenu.json"))  # s'arrête ici si une virgule manque
    compile(lire("moteur.py"), "moteur.py", "exec")
    morceaux = {
        "VERSION": (RACINE / "VERSION").read_text(encoding="utf-8").strip(),
        "STYLE": lire("style.css") + lire("theme.css"),
        "CONTENU": lire("contenu.json"),
        "MOTEUR": lire("moteur.py"),
        "WORKER": lire("worker.js"),
        "APP": lire("app.js"),
    }
    for nom in ("CONTENU", "MOTEUR", "WORKER", "APP"):
        if "</script" in morceaux[nom].lower():
            raise SystemExit(f"{nom} contient </script : la page serait coupée en deux.")
    page = re.sub(r"\{\{(VERSION|STYLE|CONTENU|MOTEUR|WORKER|APP)\}\}", lambda m: morceaux[m[1]], lire("page.html"))
    logo = "data:image/svg+xml," + urllib.parse.quote(lire("logo.svg").strip().replace("\n", ""), safe="/:=,")
    return morceaux["VERSION"], page.replace("{{LOGO}}", logo)


def service():
    """Le fichier du mode hors ligne, avec la même adresse de Python que worker.js."""
    return lire("sw.js").replace("{{BASE}}", re.search(r'BASE = "([^"]+)"', lire("worker.js"))[1])


if __name__ == "__main__":
    version, page = assembler()
    if not re.fullmatch(r"\d\.\d{1,2}", version):
        raise SystemExit(f"Version illisible : {version}")
    dossier = RACINE / "livraisons"
    dossier.mkdir(exist_ok=True)
    for sortie in (RACINE / "index.html", dossier / f"PyTerrain_V{version}.html"):
        sortie.write_text(page, encoding="utf-8", newline="\n")
    (RACINE / "sw.js").write_text(service(), encoding="utf-8", newline="\n")
    (RACINE / "version.json").write_text(json.dumps({"version": version}) + "\n", encoding="utf-8")
    print(f"PyTerrain V{version} : {len(page.encode()) // 1024} Ko")
