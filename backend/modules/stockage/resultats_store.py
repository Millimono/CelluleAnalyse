"""
Enregistrement des résultats d'analyse dans un fichier JSON, un par image .nd2.
"""
from __future__ import annotations

import json
import os
import shutil
from datetime import datetime
from pathlib import Path

VERSION = 1
CLES_PARAMETRES = (
    "methode", "projection", "surface_min", "surface_max", "rondeur_seuil",
    "elongation_seuil", "intensite_percentile", "marge_fuseau",
)


def _maintenant() -> str:
    return datetime.now().isoformat(timespec="seconds")


def chemin_json(chemin_nd2) -> Path:
    chemin = Path(chemin_nd2)
    racine = os.environ.get("RESULTATS_DIR")
    dossier = Path(racine) if racine else chemin.parent / "resultats_celluleanalyse"
    return dossier / f"{chemin.name}.json"


def empreinte(chemin_nd2) -> dict:
    st = Path(chemin_nd2).stat()
    return {"taille": st.st_size, "mtime": int(st.st_mtime)}


def parametres_de(body) -> dict:
    """Extrait les paramètres d'analyse d'une requête (objet pydantic)."""
    return {k: getattr(body, k) for k in CLES_PARAMETRES if hasattr(body, k)}


def charger(chemin_nd2) -> dict | None:
    f = chemin_json(chemin_nd2)
    if not f.exists():
        return None
    try:
        return json.loads(f.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None


def charger_valide(chemin_nd2, parametres: dict) -> dict | None:
    """Résultat enregistré, seulement s'il correspond à la même image
    (taille + date) et aux mêmes paramètres d'analyse."""
    donnees = charger(chemin_nd2)
    if not donnees or donnees.get("version") != VERSION:
        return None
    try:
        emp = empreinte(chemin_nd2)
    except OSError:
        return None
    fich = donnees.get("fichier", {})
    if fich.get("taille") != emp["taille"] or fich.get("mtime") != emp["mtime"]:
        return None
    if donnees.get("parametres") != parametres:
        return None
    return donnees


def _ecrire(f: Path, donnees: dict):
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(donnees, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(f)   # écriture atomique : jamais de fichier à moitié écrit


def _comptages(noyaux: list) -> dict:
    return {
        "total":      len(noyaux),
        "interphase": sum(1 for n in noyaux if n["classe"] == "interphase"),
        "mitose":     sum(1 for n in noyaux if n["classe"] == "mitose"),
        "inconnu":    sum(1 for n in noyaux if n["classe"] == "inconnu"),
    }


def sauvegarder(chemin_nd2, parametres: dict, noyaux: list, mesures: list) -> str:
    """Enregistre une nouvelle analyse. Si un enregistrement existant contenait
    des corrections, il est d'abord copié en .bak pour ne rien perdre."""
    try:
        chemin = Path(chemin_nd2)
        f = chemin_json(chemin)
        ancien = charger(chemin)
        if ancien and ancien.get("corrections"):
            horodatage = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
            shutil.copy2(f, f.with_name(f"{f.name}.bak-{horodatage}"))

        noyaux = [dict(n) for n in noyaux]
        for n in noyaux:
            n.setdefault("classe_auto", n["classe"])
        donnees = {
            "version":           VERSION,
            "fichier":           {"nom": chemin.name, "chemin": str(chemin), **empreinte(chemin)},
            "groupe":            chemin.parent.name,
            "parametres":        parametres,
            "date_analyse":      _maintenant(),
            "date_modification": _maintenant(),
            "comptages":         _comptages(noyaux),
            "noyaux":            noyaux,
            "mesures_fuseau":    mesures,
            "corrections":       [],
        }
        _ecrire(f, donnees)
        return f"Résultats enregistrés : {f}"
    except Exception as e:   # dossier en lecture seule, disque plein, etc.
        return f"Enregistrement impossible : {e}"


def mettre_a_jour(chemin_nd2, classes: dict, mesures: list) -> str:
    """Applique les classes corrigées ({id: classe}) au JSON existant,
    ajoute les changements à l'historique et réécrit le fichier."""
    try:
        f = chemin_json(chemin_nd2)
        donnees = charger(chemin_nd2)
        if donnees is None:
            return "Aucun enregistrement à mettre à jour (relance l'analyse)"
        maintenant = _maintenant()
        for n in donnees["noyaux"]:
            nouvelle = classes.get(n["id"])
            if nouvelle and nouvelle != n["classe"]:
                donnees["corrections"].append({
                    "noyau_id": n["id"], "de": n["classe"], "vers": nouvelle, "date": maintenant,
                })
                n["classe"] = nouvelle
        donnees["comptages"]          = _comptages(donnees["noyaux"])
        donnees["mesures_fuseau"]     = mesures
        donnees["date_modification"]  = maintenant
        _ecrire(f, donnees)
        return f"Correction enregistrée ({maintenant})"
    except Exception as e:
        return f"Enregistrement impossible : {e}"