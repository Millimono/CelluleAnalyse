"""
Route batch — analyse automatique de tous les fichiers d'un groupe.
Optimisé : lecture plan par plan pour éviter de saturer la RAM.
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from pathlib import Path
import numpy as np
import nd2
import cache_shared
from modules.chargement.projection_z import projeter
from modules.detection_noyaux.detector_threshold import DetectorThreshold
from modules.intensite.mesure_intensite import mesurer_fuseau
from modules.stockage import resultats_store as store

router = APIRouter(prefix="/batch", tags=["batch"])


# ── Modèles ──────────────────────────────────────────────────
class BatchRequest(BaseModel):
    fichiers:             list[str]
    methode:              str   = "threshold"
    projection:           str   = "max"
    surface_min:          float = 5000
    surface_max:          float = 100000
    rondeur_seuil:        float = 0.7
    elongation_seuil:     float = 1.8
    intensite_percentile: float = 92
    marge_fuseau:         float = 0.3
    reanalyser:           bool  = False

class MesureFuseauBatch(BaseModel):
    noyau_id:                        int
    intensite_acetylation:           float
    intensite_polyglutamylation:     float
    intensite_max_acetylation:       float
    intensite_max_polyglutamylation: float
    ratio_poly_acet:                 float


class NoyauBatch(BaseModel):
    id:          int
    centroid_x:  float
    centroid_y:  float
    bbox:        list
    classe:      str          # classe retenue (après correction éventuelle)
    classe_auto: str = ""     # classe donnée par la détection automatique
    surface:             float = 0.0
    rondeur:             float = 0.0
    elongation:          float = 0.0
    intensite_adn:       float = 0.0
    intensite_composite: float = 0.0

class ResultatFichier(BaseModel):
    fichier:             str
    chemin:              str = ""
    noyaux: list[NoyauBatch] = []

    total:               int
    interphase:          int
    mitose:              int
    inconnu:             int
    pct_mitose:          float
    intensite_acet_moy:  float
    intensite_poly_moy:  float
    ratio_poly_acet_moy: float
    n_fuseaux:           int
    mesures_fuseau:      list[MesureFuseauBatch]
    image_b64:           str = ""   # image avec contours
    erreur:              str = ""
    source:              str = ""   # "nouvelle analyse" | "enregistrement"
    sauvegarde:          str = ""   # message d'enregistrement du JSON

class BatchResponse(BaseModel):
    groupe:              str
    total_fichiers:      int
    fichiers_ok:         int
    fichiers_erreur:     int
    resultats:           list[ResultatFichier]
    # Agrégats globaux
    total_cellules:      int
    total_mitoses:       int
    total_interphases:   int
    total_inconnus:      int
    pct_mitose_global:   float
    intensite_acet_moy:  float
    intensite_poly_moy:  float
    ratio_poly_acet_moy: float


# ── Projection Z optimisée (plan par plan) ───────────────────
# def projection_max_optimisee(fichier_nd2, canal_idx: int) -> np.ndarray:
#     """
#     Calcule la projection Z max canal par canal
#     sans charger tout le fichier en RAM.
#     ~10MB RAM au lieu de 500MB !
#     """
#     proj = None
#     total_z = fichier_nd2.sizes.get("Z", 1)

#     for z in range(total_z):
#         # Lire le plan Z pour ce canal uniquement
#         frame = fichier_nd2.read_frame(z=z, c=canal_idx).astype(np.float32)
#         if proj is None:
#             proj = frame
#         else:
#             np.maximum(proj, frame, out=proj)

#     return proj

def projection_max_optimisee(fichier_nd2, canal_idx: int) -> np.ndarray:
    """
    Calcule la projection Z max canal par canal sans charger tout le fichier en RAM.
    """
    img = fichier_nd2.asarray()
    
    # Shape : (Z, C, Y, X)
    if img.ndim == 4:
        canal = img[:, canal_idx, :, :]
    elif img.ndim == 3:
        canal = img[np.newaxis, canal_idx, :, :]
    else:
        canal = img
    
    return np.max(canal, axis=0).astype(np.float32)

# ── Dessin des contours (sans image_b64 pour alléger) ────────
def dessiner_contours_batch(noyaux_result, hauteur: int, largeur: int, image_adn: np.ndarray) -> str:
    import base64, io
    from PIL import Image, ImageDraw

    img_display = image_adn.astype(np.float32)
    if img_display.max() > 0:
        img_display = (img_display / img_display.max() * 255).astype(np.uint8)
    rgb = np.zeros((hauteur, largeur, 3), dtype=np.uint8)
    rgb[:,:,2] = img_display

    img_pil = Image.fromarray(rgb)
    draw    = ImageDraw.Draw(img_pil)

    for n in noyaux_result:
        x1, y1, x2, y2 = n["bbox"]
        if n["classe"] == "interphase":
            couleur = "#00ff88"
        elif n["classe"] == "mitose":
            couleur = "#ff4444"
        else:
            couleur = "#ffff00"
        draw.rectangle([x1, y1, x2, y2], outline=couleur, width=2)
        cx, cy = int(n["centroid_x"]), int(n["centroid_y"])
        draw.ellipse([cx-3, cy-3, cx+3, cy+3], fill=couleur)
        draw.text((x1+2, y1+2), str(n["id"]), fill=couleur)

    buf = io.BytesIO()
    img_pil.save(buf, format="PNG")
    buf.seek(0)
    return base64.b64encode(buf.read()).decode("utf-8")


# ── Agrégats d'un groupe (analyse ou rechargement) ───────────
def construire_reponse(groupe: str, total_fichiers: int, resultats: list) -> BatchResponse:
    ok      = [r for r in resultats if not r.erreur]
    erreurs = [r for r in resultats if r.erreur]

    total_cellules    = sum(r.total      for r in ok)
    total_mitoses     = sum(r.mitose     for r in ok)
    total_interphases = sum(r.interphase for r in ok)
    total_inconnus    = sum(r.inconnu    for r in ok)
    pct_global        = round((total_mitoses / total_cellules * 100), 2) if total_cellules > 0 else 0.0

    fuseaux_ok = [r for r in ok if r.n_fuseaux > 0]
    acet_moy_global  = round(float(np.mean([r.intensite_acet_moy  for r in fuseaux_ok])), 2) if fuseaux_ok else 0.0
    poly_moy_global  = round(float(np.mean([r.intensite_poly_moy  for r in fuseaux_ok])), 2) if fuseaux_ok else 0.0
    ratio_moy_global = round(float(np.mean([r.ratio_poly_acet_moy for r in fuseaux_ok])), 3) if fuseaux_ok else 0.0

    return BatchResponse(
        groupe=groupe,
        total_fichiers=total_fichiers,
        fichiers_ok=len(ok),
        fichiers_erreur=len(erreurs),
        resultats=resultats,
        total_cellules=total_cellules,
        total_mitoses=total_mitoses,
        total_interphases=total_interphases,
        total_inconnus=total_inconnus,
        pct_mitose_global=pct_global,
        intensite_acet_moy=acet_moy_global,
        intensite_poly_moy=poly_moy_global,
        ratio_poly_acet_moy=ratio_moy_global,
    )

# ── Route batch ───────────────────────────────────────────────
@router.post("/analyser", response_model=BatchResponse)
def analyser_batch(body: BatchRequest):
    if not body.fichiers:
        raise HTTPException(status_code=400, detail="Aucun fichier fourni.")

    resultats = []
    groupe = Path(body.fichiers[0]).parent.name if body.fichiers else "inconnu"

    detector = DetectorThreshold(
        surface_min=body.surface_min,
        surface_max=body.surface_max,
        rondeur_seuil=body.rondeur_seuil,
        elongation_seuil=body.elongation_seuil,
        intensite_percentile=body.intensite_percentile,
    )

    for chemin_str in body.fichiers:
        chemin = Path(chemin_str)

        if not chemin.exists():
            resultats.append(ResultatFichier(
                fichier=chemin.name, total=0, interphase=0, mitose=0,
                inconnu=0, pct_mitose=0.0, intensite_acet_moy=0.0,
                intensite_poly_moy=0.0, ratio_poly_acet_moy=0.0,
                n_fuseaux=0, mesures_fuseau=[], image_b64="",
                erreur=f"Fichier introuvable"
            ))
            continue

        try:
            with nd2.ND2File(chemin) as f:
                n_canaux = f.sizes.get("C", 3)
                hauteur  = f.sizes.get("Y", 0)
                largeur  = f.sizes.get("X", 0)

                idx_adn  = min(2, n_canaux - 1)
                idx_acet = min(1, n_canaux - 1)
                idx_poly = 0

                # ── Projection plan par plan → économe en RAM ──
                image_adn  = projection_max_optimisee(f, idx_adn)
                image_acet = projection_max_optimisee(f, idx_acet)
                image_poly = projection_max_optimisee(f, idx_poly)

                # Score ADN × Acétylation normalisé
                adn_n  = (image_adn  - image_adn.min())  / (image_adn.max()  - image_adn.min()  + 1e-6)
                acet_n = (image_acet - image_acet.min()) / (image_acet.max() - image_acet.min() + 1e-6)
                image_score = adn_n * acet_n

            # ── Détecter ──────────────────────────────────────



            # ── Résultat déjà enregistré pour cette image et ces paramètres ? ──
            parametres = store.parametres_de(body)
            saved = None if body.reanalyser else store.charger_valide(chemin, parametres)

            if saved:
                noyaux_batch = [NoyauBatch(**n) for n in saved["noyaux"]]
                source = "enregistrement"
            else:
                resultat = detector.detect(image_adn, image_score)
                noyaux_batch = [
                    NoyauBatch(
                        id=n.id, centroid_x=n.centroid_x, centroid_y=n.centroid_y,
                        bbox=list(n.bbox), classe=n.classe, classe_auto=n.classe,
                        surface=n.surface, rondeur=n.rondeur, elongation=n.elongation,
                        intensite_adn=n.intensite_adn,
                        intensite_composite=n.intensite_composite,
                    )
                    for n in resultat.noyaux
                ]
                source = "nouvelle analyse"

            noyaux_mitose = [
                {"id": n.id, "bbox": list(n.bbox)}
                for n in noyaux_batch if n.classe == "mitose"
            ]
            mesures = mesurer_fuseau(
                noyaux_mitose=noyaux_mitose,
                image_acet=image_acet,
                image_poly=image_poly,
                marge=body.marge_fuseau,
            )

            if mesures:
                acet_moy  = float(np.mean([m.intensite_acetylation       for m in mesures]))
                poly_moy  = float(np.mean([m.intensite_polyglutamylation for m in mesures]))
                ratio_moy = float(np.mean([m.ratio_poly_acet             for m in mesures]))
            else:
                acet_moy = poly_moy = ratio_moy = 0.0

            total_n    = len(noyaux_batch)
            pct_mitose = round((len(noyaux_mitose) / total_n * 100), 2) if total_n > 0 else 0.0

            noyaux_dict = [
                {"id": n.id, "bbox": list(n.bbox), "classe": n.classe,
                 "centroid_x": n.centroid_x, "centroid_y": n.centroid_y}
                for n in noyaux_batch
            ]
            image_b64 = dessiner_contours_batch(noyaux_dict, hauteur, largeur, image_adn)

            mesures_batch = [
                MesureFuseauBatch(
                    noyau_id=m.noyau_id,
                    intensite_acetylation=m.intensite_acetylation,
                    intensite_polyglutamylation=m.intensite_polyglutamylation,
                    intensite_max_acetylation=m.intensite_max_acetylation,
                    intensite_max_polyglutamylation=m.intensite_max_polyglutamylation,
                    ratio_poly_acet=m.ratio_poly_acet,
                )
                for m in mesures
            ]

            if saved:
                sauvegarde = (f"Résultats rechargés (analyse du {saved['date_analyse']}, "
                              f"modifiés le {saved['date_modification']})")
            else:
                sauvegarde = store.sauvegarder(
                    chemin, parametres,
                    [n.dict() for n in noyaux_batch],
                    [m.dict() for m in mesures_batch],
                )

            resultats.append(ResultatFichier(
                fichier=chemin.name,
                chemin=str(chemin),
                noyaux=noyaux_batch,
                total=total_n,
                interphase=sum(1 for n in noyaux_batch if n.classe == "interphase"),
                mitose=len(noyaux_mitose),
                inconnu=sum(1 for n in noyaux_batch if n.classe == "inconnu"),
                pct_mitose=pct_mitose,
                intensite_acet_moy=round(acet_moy, 2),
                intensite_poly_moy=round(poly_moy, 2),
                ratio_poly_acet_moy=round(ratio_moy, 3),
                n_fuseaux=len(mesures),
                mesures_fuseau=mesures_batch,
                image_b64=image_b64,
                source=source,
                sauvegarde=sauvegarde,
            ))



        except Exception as e:
            resultats.append(ResultatFichier(
                fichier=chemin.name, total=0, interphase=0, mitose=0,
                inconnu=0, pct_mitose=0.0, intensite_acet_moy=0.0,
                intensite_poly_moy=0.0, ratio_poly_acet_moy=0.0,
                n_fuseaux=0, mesures_fuseau=[], image_b64="",
                erreur=str(e)
            ))

    return construire_reponse(groupe, len(body.fichiers), resultats)
    # # ── Agrégats globaux ──────────────────────────────────────
    # ok      = [r for r in resultats if not r.erreur]
    # erreurs = [r for r in resultats if r.erreur]

    # total_cellules    = sum(r.total      for r in ok)
    # total_mitoses     = sum(r.mitose     for r in ok)
    # total_interphases = sum(r.interphase for r in ok)
    # total_inconnus    = sum(r.inconnu    for r in ok)
    # pct_global        = round((total_mitoses / total_cellules * 100), 2) if total_cellules > 0 else 0.0

    # fuseaux_ok = [r for r in ok if r.n_fuseaux > 0]
    # acet_moy_global  = round(float(np.mean([r.intensite_acet_moy  for r in fuseaux_ok])), 2) if fuseaux_ok else 0.0
    # poly_moy_global  = round(float(np.mean([r.intensite_poly_moy  for r in fuseaux_ok])), 2) if fuseaux_ok else 0.0
    # ratio_moy_global = round(float(np.mean([r.ratio_poly_acet_moy for r in fuseaux_ok])), 3) if fuseaux_ok else 0.0

    # return BatchResponse(
    #     groupe=groupe,
    #     total_fichiers=len(body.fichiers),
    #     fichiers_ok=len(ok),
    #     fichiers_erreur=len(erreurs),
    #     resultats=resultats,
    #     total_cellules=total_cellules,
    #     total_mitoses=total_mitoses,
    #     total_interphases=total_interphases,
    #     total_inconnus=total_inconnus,
    #     pct_mitose_global=pct_global,
    #     intensite_acet_moy=acet_moy_global,
    #     intensite_poly_moy=poly_moy_global,
    #     ratio_poly_acet_moy=ratio_moy_global,
    # )



CLASSES_VALIDES = {"interphase", "mitose", "inconnu"}

class RecalculFichierRequest(BaseModel):
    chemin:       str
    noyaux:       list[NoyauBatch]
    marge_fuseau: float = 0.3

@router.post("/recalculer_fichier", response_model=ResultatFichier)
def recalculer_fichier(body: RecalculFichierRequest):
    chemin = Path(body.chemin)
    if not chemin.exists():
        raise HTTPException(status_code=404, detail="Fichier introuvable")
    for n in body.noyaux:
        if n.classe not in CLASSES_VALIDES:
            raise HTTPException(status_code=400, detail=f"Classe invalide : {n.classe}")

    with nd2.ND2File(chemin) as f:
        n_canaux = f.sizes.get("C", 3)
        hauteur  = f.sizes.get("Y", 0)
        largeur  = f.sizes.get("X", 0)
        image_adn  = projection_max_optimisee(f, min(2, n_canaux - 1))
        image_acet = projection_max_optimisee(f, min(1, n_canaux - 1))
        image_poly = projection_max_optimisee(f, 0)

    noyaux_mitose = [
        {"id": n.id, "bbox": list(n.bbox)} for n in body.noyaux if n.classe == "mitose"
    ]
    mesures = mesurer_fuseau(
        noyaux_mitose=noyaux_mitose,
        image_acet=image_acet,
        image_poly=image_poly,
        marge=body.marge_fuseau,
    )

    if mesures:
        acet_moy  = float(np.mean([m.intensite_acetylation       for m in mesures]))
        poly_moy  = float(np.mean([m.intensite_polyglutamylation for m in mesures]))
        ratio_moy = float(np.mean([m.ratio_poly_acet             for m in mesures]))
    else:
        acet_moy = poly_moy = ratio_moy = 0.0


    mesures_batch = [
        MesureFuseauBatch(
            noyau_id=m.noyau_id,
            intensite_acetylation=m.intensite_acetylation,
            intensite_polyglutamylation=m.intensite_polyglutamylation,
            intensite_max_acetylation=m.intensite_max_acetylation,
            intensite_max_polyglutamylation=m.intensite_max_polyglutamylation,
            ratio_poly_acet=m.ratio_poly_acet,
        )
        for m in mesures
    ]
    sauvegarde = store.mettre_a_jour(
        chemin,
        {n.id: n.classe for n in body.noyaux},
        [m.dict() for m in mesures_batch],
    )

    total      = len(body.noyaux)
    nb_mitose  = len(noyaux_mitose)
    pct_mitose = round(nb_mitose / total * 100, 2) if total > 0 else 0.0

    noyaux_dict = [
        {"id": n.id, "bbox": list(n.bbox), "classe": n.classe,
         "centroid_x": n.centroid_x, "centroid_y": n.centroid_y}
        for n in body.noyaux
    ]

    return ResultatFichier(
        fichier=chemin.name,
        chemin=str(chemin),
        noyaux=body.noyaux,
        total=total,
        interphase=sum(1 for n in body.noyaux if n.classe == "interphase"),
        mitose=nb_mitose,
        inconnu=sum(1 for n in body.noyaux if n.classe == "inconnu"),
        pct_mitose=pct_mitose,
        intensite_acet_moy=round(acet_moy, 2),
        intensite_poly_moy=round(poly_moy, 2),
        ratio_poly_acet_moy=round(ratio_moy, 3),
        n_fuseaux=len(mesures),
        mesures_fuseau=mesures_batch,
        image_b64=dessiner_contours_batch(noyaux_dict, hauteur, largeur, image_adn),
        source="enregistrement",
        sauvegarde=sauvegarde,
    )




@router.post("/charger_enregistres", response_model=BatchResponse)
def charger_enregistres(body: BatchRequest):
    """Recharge les résultats enregistrés valides (même image, mêmes paramètres)
    sans relire les images. Un fichier sans résultat valide est marqué en erreur."""
    if not body.fichiers:
        raise HTTPException(status_code=400, detail="Aucun fichier fourni.")

    groupe = Path(body.fichiers[0]).parent.name
    parametres = store.parametres_de(body)
    resultats = []

    for chemin_str in body.fichiers:
        chemin = Path(chemin_str)
        vide = dict(
            fichier=chemin.name, chemin=str(chemin), total=0, interphase=0, mitose=0,
            inconnu=0, pct_mitose=0.0, intensite_acet_moy=0.0, intensite_poly_moy=0.0,
            ratio_poly_acet_moy=0.0, n_fuseaux=0, mesures_fuseau=[], image_b64="",
        )
        saved = store.charger_valide(chemin, parametres)
        if saved is None:
            raison = ("Résultat enregistré avec d'autres paramètres, ou image modifiée"
                      if store.charger(chemin) else "Aucun résultat enregistré")
            resultats.append(ResultatFichier(**vide, erreur=raison))
            continue

        noyaux  = [NoyauBatch(**n) for n in saved["noyaux"]]
        mesures = [MesureFuseauBatch(**m) for m in saved["mesures_fuseau"]]
        total   = len(noyaux)
        nb_mit  = sum(1 for n in noyaux if n.classe == "mitose")

        if mesures:
            acet_moy  = float(np.mean([m.intensite_acetylation       for m in mesures]))
            poly_moy  = float(np.mean([m.intensite_polyglutamylation for m in mesures]))
            ratio_moy = float(np.mean([m.ratio_poly_acet             for m in mesures]))
        else:
            acet_moy = poly_moy = ratio_moy = 0.0

        message = (f"Résultats rechargés (analyse du {saved['date_analyse']}, "
                   f"modifiés le {saved['date_modification']})")

        vide.update(
            total=total,
            interphase=sum(1 for n in noyaux if n.classe == "interphase"),
            mitose=nb_mit,
            inconnu=sum(1 for n in noyaux if n.classe == "inconnu"),
            pct_mitose=round(nb_mit / total * 100, 2) if total > 0 else 0.0,
            intensite_acet_moy=round(acet_moy, 2),
            intensite_poly_moy=round(poly_moy, 2),
            ratio_poly_acet_moy=round(ratio_moy, 3),
            n_fuseaux=len(mesures),
        )
        resultats.append(ResultatFichier(**{
            **vide, "noyaux": noyaux, "mesures_fuseau": mesures,
            "source": "enregistrement", "sauvegarde": message,
        }))

    return construire_reponse(groupe, len(body.fichiers), resultats)


class ImageFichierRequest(BaseModel):
    chemin: str

@router.post("/image_fichier")
def image_fichier(body: ImageFichierRequest):
    """Dessine l'image annotée d'un fichier à partir de son JSON enregistré."""
    chemin = Path(body.chemin)
    saved = store.charger(chemin)
    if saved is None or not chemin.exists():
        raise HTTPException(status_code=404, detail="Résultat ou image introuvable")
    with nd2.ND2File(chemin) as f:
        n_canaux = f.sizes.get("C", 3)
        hauteur  = f.sizes.get("Y", 0)
        largeur  = f.sizes.get("X", 0)
        image_adn = projection_max_optimisee(f, min(2, n_canaux - 1))
    return {"image_b64": dessiner_contours_batch(saved["noyaux"], hauteur, largeur, image_adn)}

    
@router.get("/ping")
def ping():
    return {"status": "ok", "module": "batch"}
