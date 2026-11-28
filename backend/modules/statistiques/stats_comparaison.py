"""
Comparaison statistique WT vs KO.
Tests Mann-Whitney U et t-test pour chaque métrique.
"""
import numpy as np
from scipy import stats
from dataclasses import dataclass


@dataclass
class TestStatistique:
    """Résultat d'un test statistique pour une métrique"""
    metrique:        str
    wt_valeurs:      list[float]
    ko_valeurs:      list[float]
    wt_moyenne:      float
    ko_moyenne:      float
    wt_std:          float
    ko_std:          float
    wt_median:       float
    ko_median:       float
    # Mann-Whitney U
    mann_whitney_u:  float
    p_value_mw:      float
    # t-test
    t_stat:          float
    p_value_t:       float
    # Conclusion
    significatif:    bool   # p < 0.05
    direction:       str    # "WT > KO" | "KO > WT" | "NS"


def comparer_groupes(
    resultats_wt: list[dict],
    resultats_ko: list[dict],
    seuil_p:      float = 0.05,
) -> list[TestStatistique]:
    """
    Compare les métriques entre WT et KO.

    Args:
        resultats_wt : liste des résultats batch WT (un dict par fichier)
        resultats_ko : liste des résultats batch KO (un dict par fichier)
        seuil_p      : seuil de significativité (défaut 0.05)

    Returns:
        Liste de TestStatistique pour chaque métrique
    """
    metriques = {
        "% mitose":          ("pct_mitose",          "%"),
        "Acétylation moy":   ("intensite_acet_moy",  ""),
        "PolyGlu moy":       ("intensite_poly_moy",  ""),
        "Ratio PolyGlu/Acét":("ratio_poly_acet_moy", ""),
        "Total cellules":    ("total",                ""),
    }

    resultats = []

    for label, (champ, unite) in metriques.items():
        wt_vals = [r[champ] for r in resultats_wt if r.get(champ) is not None and not r.get("erreur")]
        ko_vals = [r[champ] for r in resultats_ko if r.get(champ) is not None and not r.get("erreur")]

        if len(wt_vals) < 2 or len(ko_vals) < 2:
            continue

        wt_arr = np.array(wt_vals, dtype=float)
        ko_arr = np.array(ko_vals, dtype=float)

        # Mann-Whitney U (non-paramétrique)
        u_stat, p_mw = stats.mannwhitneyu(wt_arr, ko_arr, alternative="two-sided")

        # t-test (paramétrique)
        t_stat, p_t = stats.ttest_ind(wt_arr, ko_arr)

        significatif = p_mw < seuil_p

        if significatif:
            direction = "WT > KO" if np.mean(wt_arr) > np.mean(ko_arr) else "KO > WT"
        else:
            direction = "NS"  # Non Significatif

        resultats.append(TestStatistique(
            metrique=label,
            wt_valeurs=wt_vals,
            ko_valeurs=ko_vals,
            wt_moyenne=round(float(np.mean(wt_arr)), 3),
            ko_moyenne=round(float(np.mean(ko_arr)), 3),
            wt_std=round(float(np.std(wt_arr)), 3),
            ko_std=round(float(np.std(ko_arr)), 3),
            wt_median=round(float(np.median(wt_arr)), 3),
            ko_median=round(float(np.median(ko_arr)), 3),
            mann_whitney_u=round(float(u_stat), 3),
            p_value_mw=round(float(p_mw), 4),
            t_stat=round(float(t_stat), 3),
            p_value_t=round(float(p_t), 4),
            significatif=significatif,
            direction=direction,
        ))

    return resultats
