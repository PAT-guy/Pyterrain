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

# Cartes : toutes les réponses acceptées doivent faire la même chose, sur plusieurs valeurs.
lecons = {l["id"] for l in C["lecons"]}
verifier("cartes : identifiants en double", len({f["id"] for f in C["fiches"]}) == len(C["fiches"]))
verifier("cartes : leçon sans carte", {f["lecon"] for f in C["fiches"]} == lecons)
for f in C["fiches"]:
    for n, x, ville, ok in [(7, 3, "Lyon", True), (-2, 12, "Brest", False), (150, 9, "Nice", True), (5, 0, "Lyon", False)]:
        effets = []
        for rep in f["reponses"]:
            if rep == "break":
                continue
            avant = dict(n=n, x=x, ville=ville, ok=ok, a=n, b=x, age=n + 11, prix="35", masse="2.5", total=4, c=2, eau=n, t=[4, 8, n])
            ns, texte, err = moteur["_jouer"]("\n".join(f"{k} = {v!r}" for k, v in avant.items()) + "\n" + rep)
            verifier(f"{f['id']} : réponse en erreur {rep!r}", err is None)
            effets.append((texte, {k: v for k, v in ns.items() if not k.startswith("__")}))
        verifier(f"{f['id']} : réponses non équivalentes", all(e == effets[0] for e in effets))

# Remise en ordre : la solution doit marcher sans ses commentaires ni ses lignes vides.
nb_ordre = 0
for nom, x in exercices[:64]:
    code = [l for l in x["solution"].split("\n") if l.strip() and not l.strip().startswith("#")]
    if 3 <= len(code) <= 10:
        nb_ordre += 1
        r = jouer("\n".join(code), x["controles"])
        verifier(f"{nom} : remise en ordre impossible", r["controle"] and r["controle"]["reussi"])
        verifier(f"{nom} : décalage qui n'est pas de 4 espaces", all((len(l) - len(l.lstrip())) % 4 == 0 for l in code))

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
verifier("version.json n'est pas à jour", json.loads((RACINE / "version.json").read_text(encoding="utf-8")) == {"version": version})
verifier("marqueur {{...}} oublié", "{{LOGO" not in page and "{{V" not in page)
verifier("tiret cadratin", "\u2014" not in page)

print(f"V{version} : {len(exercices)} exercices, {len(C['fiches'])} cartes, {nb_ordre} programmes à ordonner, {len(echecs)} échec(s)")
print("\n".join("  ÉCHEC " + e for e in echecs))
sys.exit(bool(echecs))
