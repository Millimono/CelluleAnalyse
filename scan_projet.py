"""
Scan du projet CelluleAnalyse (compatible Python 3.9, aucune dépendance).

Usage, depuis le dossier racine du projet :
    python scan_projet.py

Produit deux fichiers dans le dossier courant :
  - scan_projet.txt  : état git, versions, arborescence, routes de l'API,
                       fichiers du frontend, tailles
  - code_projet.txt  : contenu de tous les fichiers de code (un seul fichier à envoyer)

Rien n'est modifié dans le projet. Les fichiers .env, les images, les
résultats JSON et les dossiers lourds sont exclus.
"""
import os
import re
import subprocess
import sys

RACINE = os.path.abspath(".")
SORTIE_SCAN = "scan_projet.txt"
SORTIE_CODE = "code_projet.txt"

DOSSIERS_EXCLUS = {
    ".git", "node_modules", "__pycache__", "dist", "build", ".venv", "venv",
    ".idea", ".vscode", "resultats_celluleanalyse", ".pytest_cache",
}
EXT_CODE = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".css", ".html", ".json", ".md",
    ".yml", ".yaml", ".bat", ".sh", ".txt", ".conf", ".toml", ".cfg",
}
NOMS_CODE = {"Dockerfile", "Dockerfile.backend", "Dockerfile.frontend", ".gitignore", ".dockerignore"}
EXCLUS_NOMS = {".env", "package-lock.json", SORTIE_SCAN, SORTIE_CODE}
TAILLE_MAX = 200 * 1024  # on saute les fichiers de code > 200 Ko


def lancer(cmd):
    try:
        r = subprocess.run(cmd, cwd=RACINE, capture_output=True, text=True, timeout=30)
        return (r.stdout or r.stderr).strip()
    except Exception as e:
        return "(indisponible : %s)" % e


def fichiers_projet():
    for dossier, sous, fichiers in os.walk(RACINE):
        sous[:] = sorted(d for d in sous if d not in DOSSIERS_EXCLUS)
        for f in sorted(fichiers):
            yield os.path.join(dossier, f)


def est_code(chemin):
    nom = os.path.basename(chemin)
    if nom in EXCLUS_NOMS or nom.endswith(".bak"):
        return False
    return os.path.splitext(nom)[1].lower() in EXT_CODE or nom in NOMS_CODE


def lire(chemin):
    with open(chemin, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


def rel(chemin):
    return os.path.relpath(chemin, RACINE).replace("\\", "/")


def section(out, titre):
    out.append("")
    out.append("=" * 70)
    out.append(titre)
    out.append("=" * 70)


def main():
    out = []
    out.append("Dossier scanné : %s" % RACINE)
    out.append("Python : %s" % sys.version.split()[0])

    section(out, "GIT")
    out.append("Branche : " + lancer(["git", "branch", "--show-current"]))
    out.append("Tags    : " + lancer(["git", "tag", "--list"]).replace("\n", ", "))
    out.append("Statut :")
    out.append(lancer(["git", "status", "--short"]) or "(propre)")
    out.append("Derniers commits :")
    out.append(lancer(["git", "log", "--oneline", "-10"]))

    section(out, "VERSIONS")
    for nom in ("docker-compose.yml", "docker-compose.prod.yml"):
        p = os.path.join(RACINE, nom)
        if os.path.exists(p):
            for ligne in lire(p).splitlines():
                if "image:" in ligne:
                    out.append("%s -> %s" % (nom, ligne.strip()))
    pj = os.path.join(RACINE, "frontend", "package.json")
    if os.path.exists(pj):
        m = re.search(r'"version"\s*:\s*"([^"]+)"', lire(pj))
        out.append("frontend/package.json version : %s" % (m.group(1) if m else "?"))
    ch = os.path.join(RACINE, "CHANGELOG.md")
    if os.path.exists(ch):
        titres = [l for l in lire(ch).splitlines() if l.startswith("## ")]
        out.append("CHANGELOG : " + " | ".join(titres[:5]))

    section(out, "ARBORESCENCE (fichiers, taille en Ko, lignes pour le code)")
    total_lignes = 0
    for chemin in fichiers_projet():
        taille = os.path.getsize(chemin)
        info = "%7.1f Ko" % (taille / 1024.0)
        if est_code(chemin) and taille <= TAILLE_MAX:
            n = lire(chemin).count("\n") + 1
            total_lignes += n
            info += "  %5d lignes" % n
        out.append("%-60s %s" % (rel(chemin), info))
    out.append("")
    out.append("Total lignes de code : %d" % total_lignes)

    section(out, "ROUTES DE L'API (backend)")
    motif = re.compile(r'@(\w+)\.(get|post|put|delete|patch)\(\s*["\']([^"\']*)["\']')
    for chemin in fichiers_projet():
        if chemin.endswith(".py") and "backend" in rel(chemin):
            for i, ligne in enumerate(lire(chemin).splitlines(), 1):
                m = motif.search(ligne)
                if m:
                    out.append("%-40s L%-4d %-6s %s" % (rel(chemin), i, m.group(2).upper(), m.group(3)))

    section(out, "FRONTEND : composants et appels API")
    for chemin in fichiers_projet():
        r = rel(chemin)
        if r.startswith("frontend/src") and r.endswith((".jsx", ".js")):
            contenu = lire(chemin)
            appels = sorted(set(re.findall(r"from\s+['\"](?:\.\./)+api/([\w]+)['\"]", contenu)))
            out.append("%-55s %s" % (r, ("api: " + ", ".join(appels)) if appels else ""))

    with open(SORTIE_SCAN, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")

    # Fichier unique avec tout le code
    nb, ignores = 0, []
    with open(SORTIE_CODE, "w", encoding="utf-8") as f:
        for chemin in fichiers_projet():
            if not est_code(chemin):
                continue
            if os.path.getsize(chemin) > TAILLE_MAX:
                ignores.append(rel(chemin))
                continue
            f.write("\n" + "#" * 70 + "\n")
            f.write("# FICHIER : %s\n" % rel(chemin))
            f.write("#" * 70 + "\n")
            f.write(lire(chemin))
            f.write("\n")
            nb += 1

    print("OK : %s et %s créés (%d fichiers de code)." % (SORTIE_SCAN, SORTIE_CODE, nb))
    if ignores:
        print("Ignorés (trop gros) : " + ", ".join(ignores))
    print("Envoie-moi les deux fichiers.")


if __name__ == "__main__":
    main()
