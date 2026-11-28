"""
Route de comparaison statistique WT vs KO.
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from modules.statistiques.stats_comparaison import comparer_groupes

router = APIRouter(prefix="/stats", tags=["stats"])


# ── Modèles ──────────────────────────────────────────────────
class ResultatFichierSimple(BaseModel):
    pct_mitose:          float
    intensite_acet_moy:  float
    intensite_poly_moy:  float
    ratio_poly_acet_moy: float
    total:               int
    erreur:              str = ""

class ComparaisonRequest(BaseModel):
    resultats_wt: list[ResultatFichierSimple]
    resultats_ko: list[ResultatFichierSimple]
    seuil_p:      float = 0.05

class TestStatResult(BaseModel):
    metrique:       str
    wt_valeurs:     list[float]
    ko_valeurs:     list[float]
    wt_moyenne:     float
    ko_moyenne:     float
    wt_std:         float
    ko_std:         float
    wt_median:      float
    ko_median:      float
    mann_whitney_u: float
    p_value_mw:     float
    t_stat:         float
    p_value_t:      float
    significatif:   bool
    direction:      str

class ComparaisonResponse(BaseModel):
    n_wt:      int
    n_ko:      int
    seuil_p:   float
    tests:     list[TestStatResult]


# ── Route ─────────────────────────────────────────────────────
@router.post("/comparer", response_model=ComparaisonResponse)
def comparer_wt_ko(body: ComparaisonRequest):
    """
    Compare statistiquement les métriques entre WT et KO.
    Utilise Mann-Whitney U (non-paramétrique) et t-test.
    """
    if len(body.resultats_wt) < 2:
        raise HTTPException(status_code=400, detail="Au moins 2 fichiers WT requis.")
    if len(body.resultats_ko) < 2:
        raise HTTPException(status_code=400, detail="Au moins 2 fichiers KO requis.")

    wt_dicts = [r.dict() for r in body.resultats_wt]
    ko_dicts = [r.dict() for r in body.resultats_ko]

    tests = comparer_groupes(wt_dicts, ko_dicts, seuil_p=body.seuil_p)

    return ComparaisonResponse(
        n_wt=len(body.resultats_wt),
        n_ko=len(body.resultats_ko),
        seuil_p=body.seuil_p,
        tests=[
            TestStatResult(
                metrique=t.metrique,
                wt_valeurs=t.wt_valeurs,
                ko_valeurs=t.ko_valeurs,
                wt_moyenne=t.wt_moyenne,
                ko_moyenne=t.ko_moyenne,
                wt_std=t.wt_std,
                ko_std=t.ko_std,
                wt_median=t.wt_median,
                ko_median=t.ko_median,
                mann_whitney_u=t.mann_whitney_u,
                p_value_mw=t.p_value_mw,
                t_stat=t.t_stat,
                p_value_t=t.p_value_t,
                significatif=t.significatif,
                direction=t.direction,
            )
            for t in tests
        ]
    )

@router.get("/ping")
def ping():
    return {"status": "ok", "module": "stats"}
