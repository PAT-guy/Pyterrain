import ast, base64, builtins, difflib, io, json, os, re, sys, tempfile, time

# Les graphiques sont dessinés en image, sans ouvrir de fenêtre.
os.environ["MPLBACKEND"] = "Agg"

LIMITE = 20000

class TropDeTexte(BaseException):
    pass

class InputIndisponible(Exception):
    pass

def _pas_de_input(*a, **k):
    raise InputIndisponible("input() n'est pas disponible")

class Sortie(io.TextIOBase):
    def __init__(self, direct=None):
        self.morceaux, self.tampon, self.n = [], [], 0
        self.direct, self.t = direct, time.monotonic()
    def writable(self):
        return True
    def write(self, s):
        self.n += len(s)
        if self.n > LIMITE:
            self.vider()
            raise TropDeTexte()
        self.morceaux.append(s)
        self.tampon.append(s)
        if time.monotonic() - self.t > 0.08:
            self.vider()
        return len(s)
    def vider(self):
        if self.direct and self.tampon:
            self.direct("".join(self.tampon))
        self.tampon, self.t = [], time.monotonic()

# Chaque essai part d'un dossier qui ne contient que les fichiers de l'exercice.
DOSSIER = tempfile.mkdtemp()
_plt, _plt_neuf = None, {}

def preparer_outils():
    """Importe pandas et matplotlib avant le chronomètre : le premier import est lent."""
    global _plt, _plt_neuf
    import pandas, matplotlib.pyplot as plt
    plt.show = lambda *a, **k: None
    plt.close(plt.figure())
    _plt, _plt_neuf = plt, {k: v for k, v in vars(plt).items() if callable(v) and not k.startswith("_")}

def _remettre_a_neuf(fichiers):
    for nom in os.listdir(DOSSIER):
        os.remove(os.path.join(DOSSIER, nom))
    for nom, texte in (fichiers or {}).items():
        with open(os.path.join(DOSSIER, nom), "w", encoding="utf-8") as f:
            f.write(texte)
    if _plt:
        vars(_plt).update(_plt_neuf)  # répare un `plt.title = ...` écrit par erreur
        _plt.close("all")

def _graphe():
    """Résumé du graphique en cours, pour les contrôles. None si rien n'est dessiné."""
    if not _plt or not _plt.get_fignums() or not _plt.gcf().axes:
        return None
    a = _plt.gca()
    traces = [([float(x) for x in l.get_xdata()], [float(y) for y in l.get_ydata()]) for l in a.lines]
    return {"courbes": len(traces), "x": traces[0][0] if traces else [], "y": traces[0][1] if traces else [],
            "barres": [float(b.get_height()) for b in a.patches], "noms": [t.get_text() for t in a.get_xticklabels()] if a.patches else [],
            "titre": a.get_title().strip(), "nom_x": a.get_xlabel().strip(), "nom_y": a.get_ylabel().strip()}

def _image():
    if not _plt or not _plt.get_fignums() or not _plt.gcf().axes:
        return None
    tampon = io.BytesIO()
    _plt.gcf().savefig(tampon, format="png", dpi=110, bbox_inches="tight")
    return base64.b64encode(tampon.getvalue()).decode()

def _jouer(source, direct=None, valeurs=None, fichiers=None):
    """Exécute le code dans un espace neuf : rien ne survit d'un essai à l'autre."""
    ns = {"__name__": "__main__"}
    sortie = Sortie(direct)
    vrai, vrai_input = sys.stdout, builtins.input
    erreur, dossier = None, os.getcwd()
    _remettre_a_neuf(fichiers)
    try:
        os.chdir(DOSSIER)
        arbre = ast.parse(source, "<code>")
        reste = dict(valeurs or {})
        for n in arbre.body:
            if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name) and n.targets[0].id in reste:
                neuf = ast.parse(repr(reste.pop(n.targets[0].id)), mode="eval").body
                for m in ast.walk(neuf):
                    ast.copy_location(m, n.value)
                n.value = neuf
        code = compile(arbre, "<code>", "exec")
        sys.stdout, builtins.input = sortie, _pas_de_input
        exec(code, ns)
    except SystemExit:
        pass
    except BaseException as e:
        erreur = e
    finally:
        sys.stdout, builtins.input = vrai, vrai_input
        os.chdir(dossier)
        sortie.vider()
    return ns, "".join(sortie.morceaux), erreur

def _lignes(texte):
    return [l.rstrip() for l in texte.splitlines() if l.strip()]

def _ligne_erreur(e):
    if isinstance(e, SyntaxError):
        return e.lineno
    n, tb = None, e.__traceback__
    while tb:
        if tb.tb_frame.f_code.co_filename == "<code>":
            n = tb.tb_lineno
        tb = tb.tb_next
    return n

def _proche(nom, ns):
    noms = [x for x in list(ns) + dir(builtins) if not x.startswith("_")]
    for x in noms:
        if x.lower() == nom.lower() and x != nom:
            return x
    p = difflib.get_close_matches(nom, noms, 1, 0.75)
    return p[0] if p else None

def _expliquer(e, ns, texte):
    t, m = type(e).__name__, str(e)
    if t == "TropDeTexte":
        return "Ton code affiche trop de texte : je l'ai arrêté. Une boucle ne s'arrête sans doute jamais."
    if t == "InputIndisponible":
        return "`input()` ne fonctionne pas ici. Écris la valeur directement dans une variable."
    if t in ("TypeError", "AttributeError") and "NoneType" in m:
        return "Ici, une valeur est `None`, c'est-à-dire rien. Cause fréquente : `t = t.append(2)`. `append` modifie la liste mais ne renvoie rien : écris seulement `t.append(2)`."
    if t == "NameError" and getattr(e, "name", "") in ("pd", "plt"):
        return {"pd": "`pd` n'existe pas encore. Écris `import pandas as pd` tout en haut du programme.",
                "plt": "`plt` n'existe pas encore. Écris `import matplotlib.pyplot as plt` tout en haut du programme."}[e.name]
    if t == "FileNotFoundError":
        return "Python ne trouve pas ce fichier. Vérifie son nom, lettre par lettre, et qu'il est dans le même dossier que ton programme."
    if t == "KeyError" and "pandas" in sys.modules:
        return f"Il n'y a pas de colonne ou de clé `{e.args[0]!r}`. Vérifie l'orthographe : majuscules et accents comptent."
    if t == "ValueError" and "same first dimension" in m:
        return "Les deux séries n'ont pas la même longueur. Pour tracer une courbe, il faut une valeur verticale pour chaque valeur horizontale."
    if t == "NameError":
        nom = getattr(e, "name", None) or "?"
        p = _proche(nom, ns)
        if p:
            return f"Python ne connaît pas `{nom}`. Voulais-tu écrire `{p}` ?"
        return f"Python ne connaît pas `{nom}`. Si c'est du texte, il manque des guillemets. Si c'est une variable, elle doit être créée plus haut."
    if t in ("IndentationError", "TabError"):
        if "expected an indented block" in m:
            return "Après une ligne qui finit par `:`, la ligne suivante doit être décalée de 4 espaces."
        if "unexpected indent" in m:
            return "Cette ligne est décalée alors que rien ne l'exige. Enlève les espaces au début."
        return "Les décalages en début de ligne ne correspondent pas. Aligne les lignes d'un même bloc."
    if t == "SyntaxError":
        if "f-string" in m:
            return "Dans un texte qui commence par `f`, chaque accolade ouverte doit être fermée, avec un nom ou un calcul entre les deux, comme `{total}`."
        if "unterminated string" in m:
            return "Un texte est ouvert mais jamais fermé : il manque un guillemet, ou une apostrophe a fermé le texte trop tôt."
        if "was never closed" in m:
            return "Une parenthèse ou un crochet est ouvert mais jamais fermé."
        if "unmatched" in m:
            return "Il y a une parenthèse ou un crochet fermant en trop."
        if "expected ':'" in m:
            return "Il manque `:` à la fin de cette ligne."
        if "Missing parentheses" in m:
            return "`print` a besoin de parenthèses autour de ce qu'il affiche."
        if "instead of '='" in m or "cannot assign" in m:
            return "Attention à `=` : il range une valeur dans une variable. Pour comparer, on écrit `==`."
        if "invalid character" in m:
            return "Cette ligne contient un caractère que Python refuse, souvent un guillemet courbe ou une espace spéciale. Retape-le."
        if "decimal literal" in m:
            return "Un nom de variable ne peut pas commencer par un chiffre."
        if re.match(r"\s*(else|elif)\b", texte or ""):
            return "Ce `else` ou ce `elif` n'est rattaché à aucun `if`. Vérifie qu'il est aligné avec son `if`."
        return "Python ne comprend pas cette ligne. Cherche un guillemet, une parenthèse, une virgule ou un `:` manquant, y compris juste avant."
    if t == "TypeError" and re.search(r"\]\.(mean|sum|min|max)\(", texte):
        return "Cette colonne contient du texte, pas des nombres. Cause fréquente : des nombres écrits `2,5`. Ajoute `decimal=\",\"` dans `read_csv`."
    if t == "TypeError":
        if "concatenate str" in m or "unsupported operand" in m:
            return "Tu mélanges du texte et un nombre dans un calcul. Convertis l'un des deux avec `int()` ou `float()`. Pour une phrase, écris plutôt `f\"Total : {total}\"`."
        if "not supported between" in m:
            return "Tu compares un texte et un nombre. Convertis l'un des deux avant de comparer."
        if "keyword argument" in m:
            return "Dans les parenthèses de `print`, `=` ne compare pas. Pour comparer, on écrit `==`."
        if "can't multiply sequence" in m:
            return "Tu multiplies du texte. Convertis-le d'abord en nombre avec `int()` ou `float()`."
        if "indices must be integers" in m:
            return "Entre crochets, il faut une position entière : 0, 1, 2... Tu as peut-être mis la valeur au lieu de sa position."
        if "not iterable" in m:
            return "`for` a besoin d'une suite de valeurs, comme une liste ou `range(...)`. Un nombre seul ne se parcourt pas."
        if "not subscriptable" in m:
            return "Les crochets demandent un élément d'une liste ou d'un texte. Ici, la valeur est un simple nombre."
        if "not callable" in m:
            return "Tu mets des parenthèses après quelque chose qui n'est pas une fonction. As-tu nommé une variable `print` ou `str` ?"
        return "Cette opération ne fonctionne pas avec ce type de valeur."
    if t == "ValueError":
        if "invalid literal for int" in m:
            return "`int()` n'accepte qu'un texte contenant un nombre entier. Pour un nombre à virgule, utilise `float()`."
        if "could not convert string to float" in m:
            return "`float()` n'accepte qu'un nombre écrit avec un point, comme `\"3.5\"`."
        return "La valeur a le bon type mais son contenu ne convient pas."
    return {
        "ZeroDivisionError": "Tu divises par zéro, ce qui est impossible.",
        "IndexError": "Tu demandes une position qui n'existe pas. La première position est 0.",
        "KeyError": "Cette clé n'existe pas dans le dictionnaire.",
        "AttributeError": "Cet objet ne possède pas cette commande. Vérifie l'orthographe après le point.",
        "RecursionError": "Une fonction s'appelle elle-même sans jamais s'arrêter.",
        "ModuleNotFoundError": "Ce module n'est pas disponible ici, ou son nom est mal écrit.",
    }.get(t, "Python s'est arrêté sur cette ligne. Lis le message d'origine ci-dessous.")

def executer(source, controles_json="null", direct=None, fichiers_json="null"):
    fichiers = json.loads(fichiers_json) or {}
    ns, texte, e = _jouer(source, direct, None, fichiers)
    res = {"sortie": texte, "erreur": None, "controle": None, "image": None}
    if e is not None:
        n = _ligne_erreur(e)
        src = source.splitlines()
        ligne = src[n - 1] if n and n <= len(src) else ""
        brut = type(e).__name__ + (": " + (e.msg if isinstance(e, SyntaxError) else str(e)) if str(e) else "")
        res["erreur"] = {"ligne": n, "texte": ligne.strip(), "brut": brut, "aide": _expliquer(e, ns, ligne)}
        return json.dumps(res)
    graphe, crees = _graphe(), os.listdir(DOSSIER)
    res["image"] = _image()
    controles = json.loads(controles_json)
    if controles is not None:
        def rejouer(**valeurs):
            _, t, err = _jouer(source, None, valeurs, fichiers)
            return ["ERREUR"] if err else _lignes(t)
        def rejouer_fichier(nom, contenu, **valeurs):
            _, t, err = _jouer(source, None, valeurs, {**fichiers, nom: contenu})
            return ["ERREUR"] if err else _lignes(t)
        def regraphe(nom, contenu):
            rejouer_fichier(nom, contenu)
            return _graphe()
        env = {"lignes": _lignes(texte), "v": ns.get, "rejouer": rejouer, "rejouer_fichier": rejouer_fichier, "regraphe": regraphe, "g": graphe, "cree": crees.__contains__}
        res["controle"] = {"reussi": True, "message": ""}
        for expr, message in controles:
            try:
                ok = bool(eval(expr, dict(env)))
            except Exception:
                ok = False
            if not ok:
                if re.search(r"\{\w+\}", texte):
                    message = "Ton programme affiche des accolades au lieu de la valeur. Il manque la lettre `f` juste avant le guillemet."
                res["controle"] = {"reussi": False, "message": message}
                break
    return json.dumps(res)
