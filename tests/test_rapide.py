"""Tests sans navigateur, en quelques secondes : python3 tests/test_rapide.py"""
import json
import sys
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE))
sys.dont_write_bytecode = True
import construire

moteur = {}
exec((RACINE / "src/moteur.py").read_text(encoding="utf-8"), moteur)
C = json.loads((RACINE / "src/contenu.json").read_text(encoding="utf-8"))
echecs = []


def verifier(nom, vrai):
    if not vrai:
        echecs.append(nom)


def jouer(code, controles=None):
    return json.loads(moteur["executer"](code, json.dumps(controles)))


def lignes(r):
    return [x.rstrip() for x in r["sortie"].splitlines() if x.strip()]


exercices = [(l["id"] + " " + k, l[k]) for l in C["lecons"] for k in ("reparer", "ecrire")]
exercices += [(x["id"], x) for x in C["reserve"]]
exercices += [(f"{t} {n}", x) for t in ("projets", "defis") for n, x in C[t].items()]
exercices += [(f"contrôle {n}.{i}", x) for n, c in C["controles"].items() for i, x in enumerate(c["coder"])]
for nom, x in exercices:
    r = jouer(x["solution"], x["controles"])
    verifier(f"{nom} : solution refusée", r["controle"] and r["controle"]["reussi"])
    verifier(f"{nom} : résultat attendu faux", lignes(r) == x["attendu"])
    r = jouer(x["code"], x["controles"])
    verifier(f"{nom} : code de départ accepté", not (r["controle"] and r["controle"]["reussi"]))
for n, c in C["controles"].items():
    for x in c["predire"]:
        verifier(f"contrôle {n}, prédiction {x['code']!r}", lignes(jouer(x["code"])) == x["attendu"])
for l in C["lecons"]:
    verifier(l["id"] + " : exemple en erreur", jouer(l["exemple"])["erreur"] is None)
    for q in l["qcm"]:
        verifier(l["id"] + " : bonne réponse hors limites", 0 <= q["bonne"] < len(q["options"]))

# Extraits de l'explication attendue pour les erreurs de débutant.
for code, extrait in [
    ('print("a)', "guillemet"), ('print("a"', "jamais fermé"), ("if 3 > 2\n    print(1)", "Il manque `:`"),
    ("if 3 > 2:\nprint(1)", "4 espaces"), ('Print("a")', "`print`"), ('print("a" + 3)', "Tu mélanges"),
    ("t = [1]\nprint(t[4])", "position"), ("x = 3\nprint(x[0])", "simple nombre"),
    ("t = [1]\nt = t.append(2)\nprint(t[0])", "`None`"), ("t = [1]\nt = t.append(2)\nt.append(3)", "`None`"),
    ("t = [1]\nt = t.append(2)\nfor x in t:\n    print(x)", "`None`"), ("t = [1]\nt.push(2)", "orthographe"),
]:
    e = jouer(code)["erreur"]
    verifier(f"explication de {code!r}", e and extrait in e["aide"])

version, page = construire.assembler()
verifier("index.html n'est pas à jour : lance construire.py", (RACINE / "index.html").read_text(encoding="utf-8") == page)
verifier("marqueur {{...}} oublié", "{{LOGO" not in page and "{{V" not in page)
verifier("tiret cadratin", "\u2014" not in page)

print(f"V{version} : {len(exercices)} exercices, {len(echecs)} échec(s)")
print("\n".join("  ÉCHEC " + e for e in echecs))
sys.exit(bool(echecs))
