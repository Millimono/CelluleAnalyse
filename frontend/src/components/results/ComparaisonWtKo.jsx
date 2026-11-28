import { useState, useEffect } from "react";
import { comparerWtKo } from "../../api/api_stats";
import styles from "./ComparaisonWtKo.module.css";

export default function ComparaisonWtKo({ resultatsWT, resultatsKO }) {
  const [stats,   setStats]   = useState(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState(null);

  useEffect(() => {
    if (!resultatsWT || !resultatsKO) return;

    const comparer = async () => {
      setLoading(true);
      setError(null);
      try {
        const wt = resultatsWT.resultats.filter(r => !r.erreur);
        const ko = resultatsKO.resultats.filter(r => !r.erreur);
        const data = await comparerWtKo(wt, ko);
        setStats(data);
      } catch (err) {
        setError(err.response?.data?.detail ?? "Erreur statistiques");
      } finally {
        setLoading(false);
      }
    };

    comparer();
  }, [resultatsWT, resultatsKO]);

  if (!resultatsWT || !resultatsKO) return null;

  return (
    <div className={styles.container}>
      <p className={styles.title}>Comparaison statistique — WT vs MAP6 KO</p>

      {/* Résumé groupes */}
      <div className={styles.groupeResume}>
        <div className={styles.groupeCard}>
          <span className={styles.groupeLabel}>WT</span>
          <span className={styles.groupeValue}>{resultatsWT.total_cellules} cellules</span>
          <span className={styles.groupeDetail}>{resultatsWT.total_mitoses} mitoses ({resultatsWT.pct_mitose_global}%)</span>
        </div>
        <div className={styles.vs}>vs</div>
        <div className={styles.groupeCard}>
          <span className={styles.groupeLabel}>MAP6 KO</span>
          <span className={styles.groupeValue}>{resultatsKO.total_cellules} cellules</span>
          <span className={styles.groupeDetail}>{resultatsKO.total_mitoses} mitoses ({resultatsKO.pct_mitose_global}%)</span>
        </div>
      </div>

      {loading && <p className={styles.loading}>Calcul des statistiques...</p>}
      {error   && <p className={styles.error}>{error}</p>}

      {stats && (
        <>
          {/* Tableau des tests */}
          <div className={styles.card}>
            <p className={styles.cardTitle}>
              Tests statistiques (Mann-Whitney U, seuil p &lt; {stats.seuil_p})
            </p>
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Métrique</th>
                    <th>WT moy ± std</th>
                    <th>KO moy ± std</th>
                    <th>WT médiane</th>
                    <th>KO médiane</th>
                    <th>p-value (MW)</th>
                    <th>p-value (t-test)</th>
                    <th>Résultat</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.tests.map((t) => (
                    <tr key={t.metrique} className={t.significatif ? styles.rowSig : ""}>
                      <td className={styles.metriqueLabel}>{t.metrique}</td>
                      <td>{t.wt_moyenne} ± {t.wt_std}</td>
                      <td>{t.ko_moyenne} ± {t.ko_std}</td>
                      <td>{t.wt_median}</td>
                      <td>{t.ko_median}</td>
                      <td className={t.p_value_mw < 0.05 ? styles.pSig : ""}>
                        {t.p_value_mw < 0.001 ? "< 0.001" : t.p_value_mw}
                      </td>
                      <td className={t.p_value_t < 0.05 ? styles.pSig : ""}>
                        {t.p_value_t < 0.001 ? "< 0.001" : t.p_value_t}
                      </td>
                      <td>
                        {t.significatif
                          ? <span className={styles.badgeSig}>{t.direction} *</span>
                          : <span className={styles.badgeNs}>NS</span>
                        }
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.note}>
              * p &lt; 0.05 — NS = Non Significatif — MW = Mann-Whitney U
            </p>
          </div>

          {/* Boxplots visuels simples */}
          <div className={styles.card}>
            <p className={styles.cardTitle}>Distribution des valeurs par fichier</p>
            <div className={styles.boxplotGrid}>
              {stats.tests.slice(0, 4).map((t) => (
                <div key={t.metrique} className={styles.boxplotItem}>
                  <p className={styles.boxplotTitle}>{t.metrique}</p>
                  <div className={styles.boxplotBars}>
                    <div className={styles.boxplotGroup}>
                      <span className={styles.boxplotLabel}>WT</span>
                      <div className={styles.barContainer}>
                        <div
                          className={styles.barWT}
                          style={{ width: `${Math.min(100, (t.wt_moyenne / Math.max(t.wt_moyenne, t.ko_moyenne)) * 100)}%` }}
                        />
                      </div>
                      <span className={styles.boxplotVal}>{t.wt_moyenne}</span>
                    </div>
                    <div className={styles.boxplotGroup}>
                      <span className={styles.boxplotLabel}>KO</span>
                      <div className={styles.barContainer}>
                        <div
                          className={styles.barKO}
                          style={{ width: `${Math.min(100, (t.ko_moyenne / Math.max(t.wt_moyenne, t.ko_moyenne)) * 100)}%` }}
                        />
                      </div>
                      <span className={styles.boxplotVal}>{t.ko_moyenne}</span>
                    </div>
                  </div>
                  {t.significatif && (
                    <p className={styles.boxplotSig}>★ {t.direction} (p={t.p_value_mw})</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
