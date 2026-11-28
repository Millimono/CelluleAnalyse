import styles from "./ResultatsBatch.module.css";
import ImageCorrigeable from "./ImageCorrigeable";
import { exporterNoyaux, exporterFuseaux } from "../../utils/exportCsv";
import { useState, useEffect } from "react";


export default function ResultatsBatch({ resultats, onChangerClasse, onChargerImage, enCours, erreur }) {

  const [onglet,        setOnglet]        = useState("groupe");
  const [fichierIndex,  setFichierIndex]  = useState(0);

  // Résultats rechargés depuis le JSON : l'image est dessinée à la demande
  const fichierCourant = resultats?.resultats?.[fichierIndex];
  useEffect(() => {
    if (onglet === "fichier" && fichierCourant && !fichierCourant.erreur && !fichierCourant.image_b64) {
      onChargerImage?.(fichierIndex);
    }
  }, [onglet, fichierIndex, fichierCourant?.image_b64, resultats]);

  if (!resultats) return null;

  const {
    groupe, total_fichiers, fichiers_ok, fichiers_erreur,
    resultats: fichiers,
    total_cellules, total_mitoses, total_interphases, total_inconnus,
    pct_mitose_global,
    intensite_acet_moy, intensite_poly_moy, ratio_poly_acet_moy,
  } = resultats;

  const fichierActif = fichiers[fichierIndex];

  return (
    <div className={styles.container}>

      {/* Titre + statut */}
      <div className={styles.header}>
        <p className={styles.title}>Résultats batch — {groupe}</p>
        <div className={styles.badges}>
          <span className={styles.badgeOk}>{fichiers_ok} fichiers OK</span>
          {fichiers_erreur > 0 && (
            <span className={styles.badgeErr}>{fichiers_erreur} erreur(s)</span>
          )}
        </div>
      </div>


      <div className={styles.exportBar}>
        <button onClick={() => exporterNoyaux(fichiers.filter(f => !f.erreur), groupe)}>
          Exporter les noyaux (CSV)
        </button>
        <button onClick={() => exporterFuseaux(fichiers.filter(f => !f.erreur), groupe)}>
          Exporter les fuseaux (CSV)
        </button>
      </div>

      {/* Onglets */}
      <div className={styles.tabs}>
        <button
          className={`${styles.tab} ${onglet === "groupe" ? styles.tabActive : ""}`}
          onClick={() => setOnglet("groupe")}
        >Vue groupée</button>
        <button
          className={`${styles.tab} ${onglet === "fichier" ? styles.tabActive : ""}`}
          onClick={() => setOnglet("fichier")}
        >Par fichier</button>
      </div>

      {/* ── ONGLET VUE GROUPÉE ─────────────────────────────── */}
      {onglet === "groupe" && (
        <div className={styles.tabContent}>

          {/* Métriques agrégées */}
          <div className={styles.grid4}>
            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>Total cellules</span>
              <span className={styles.metricValue}>{total_cellules}</span>
            </div>
            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>Mitoses</span>
              <span className={`${styles.metricValue} ${styles.red}`}>{total_mitoses}</span>
            </div>
            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>% mitose global</span>
              <span className={styles.metricValue}>{pct_mitose_global}%</span>
            </div>
            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>Fichiers analysés</span>
              <span className={styles.metricValue}>{fichiers_ok}/{total_fichiers}</span>
            </div>
          </div>

          {/* Tableau par fichier */}
          <div className={styles.card}>
            <p className={styles.cardTitle}>Résultats par fichier</p>
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Fichier</th>
                    <th>Total</th>
                    <th>Interphase</th>
                    <th>Mitose</th>
                    <th>Inconnu</th>
                    <th>% mitose</th>
                    <th>Acét. moy</th>
                    <th>PolyGlu moy</th>
                    <th>Ratio</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {fichiers.map((f, i) => (
                    <tr
                      key={f.fichier}
                      className={styles.row}
                      onClick={() => { setFichierIndex(i); setOnglet("fichier"); }}
                      title="Cliquer pour voir le détail"
                    >
                      <td className={styles.fichierName}>{f.fichier}</td>
                      <td>{f.total}</td>
                      <td className={styles.green}>{f.interphase}</td>
                      <td className={styles.red}>{f.mitose}</td>
                      <td className={styles.yellow}>{f.inconnu}</td>
                      <td>{f.pct_mitose}%</td>
                      <td className={styles.green}>{f.intensite_acet_moy}</td>
                      <td className={styles.magenta}>{f.intensite_poly_moy}</td>
                      <td>{f.ratio_poly_acet_moy}</td>
                      <td>
                        {f.erreur
                          ? <span className={styles.badgeErr}>Erreur</span>
                          : <span className={styles.badgeOk}>✓ OK</span>
                        }
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Intensités moyennes globales */}
          <div className={styles.card}>
            <p className={styles.cardTitle}>Intensités moyennes des fuseaux — {groupe}</p>
            <div className={styles.grid3}>
              <div className={styles.metricCard}>
                <span className={styles.metricLabel}>Acétylation moy</span>
                <span className={`${styles.metricValue} ${styles.green}`}>{intensite_acet_moy}</span>
              </div>
              <div className={styles.metricCard}>
                <span className={styles.metricLabel}>PolyGlu moy</span>
                <span className={`${styles.metricValue} ${styles.magenta}`}>{intensite_poly_moy}</span>
              </div>
              <div className={styles.metricCard}>
                <span className={styles.metricLabel}>Ratio moyen</span>
                <span className={styles.metricValue}>{ratio_poly_acet_moy}</span>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* ── ONGLET PAR FICHIER ──────────────────────────────── */}
      {onglet === "fichier" && fichierActif && (
        <div className={styles.tabContent}>

          {/* Navigation */}
          <div className={styles.nav}>
            <button
              className={styles.navBtn}
              onClick={() => setFichierIndex(i => Math.max(0, i - 1))}
              disabled={fichierIndex === 0}
            >‹</button>
            <select
              className={styles.navSelect}
              value={fichierIndex}
              onChange={e => setFichierIndex(Number(e.target.value))}
            >
              {fichiers.map((f, i) => (
                <option key={f.fichier} value={i}>{f.fichier}</option>
              ))}
            </select>
            <button
              className={styles.navBtn}
              onClick={() => setFichierIndex(i => Math.min(fichiers.length - 1, i + 1))}
              disabled={fichierIndex === fichiers.length - 1}
            >›</button>
            <span className={styles.navCount}>{fichierIndex + 1} / {fichiers.length}</span>
          </div>

          {fichierActif.sauvegarde && (
            <p className={styles.statut}>
              {fichierActif.source === "enregistrement" ? "↻ Rechargé — " : ""}
              {fichierActif.sauvegarde}
            </p>
          )}


          {erreur && <div className={styles.erreur}>{erreur}</div>}
          {enCours && <p className={styles.empty}>Recalcul en cours…</p>}


          {fichierActif.erreur ? (
            <div className={styles.erreur}>Erreur : {fichierActif.erreur}</div>
          ) : (
            <>
              {/* Image + comptage */}
              <div className={styles.grid2}>
                {fichierActif.image_b64 ? (
                  <div className={styles.imageBox}>



                    <ImageCorrigeable
                      imageB64={fichierActif.image_b64}
                      alt={fichierActif.fichier}
                      noyaux={fichierActif.noyaux}
                      enCours={enCours}
                      onChangerClasse={(id, classe) => onChangerClasse?.(fichierIndex, id, classe)}
                    />


                  </div>
                ) : (
                  <div className={styles.imageBox}>
                    <p className={styles.noImage}> Chargement de l'image… </p>
                  </div>
                )}

                <div className={styles.comptage}>
                  <p className={styles.cardTitle}>{fichierActif.fichier}</p>
                  <div className={styles.grid2inner}>
                    <div className={styles.metricCard}>
                      <span className={styles.metricLabel}>Total</span>
                      <span className={styles.metricValue}>{fichierActif.total}</span>
                    </div>
                    <div className={styles.metricCard}>
                      <span className={styles.metricLabel}>Interphase</span>
                      <span className={`${styles.metricValue} ${styles.green}`}>{fichierActif.interphase}</span>
                    </div>
                    <div className={styles.metricCard}>
                      <span className={styles.metricLabel}>Mitose</span>
                      <span className={`${styles.metricValue} ${styles.red}`}>{fichierActif.mitose}</span>
                    </div>
                    <div className={styles.metricCard}>
                      <span className={styles.metricLabel}>Inconnu</span>
                      <span className={`${styles.metricValue} ${styles.yellow}`}>{fichierActif.inconnu}</span>
                    </div>
                  </div>
                  <div className={styles.metricCard}>
                    <span className={styles.metricLabel}>% mitose</span>
                    <span className={styles.metricValue}>{fichierActif.pct_mitose}%</span>
                  </div>
                </div>
              </div>

              {/* Intensités fuseaux */}
              {fichierActif.mesures_fuseau && fichierActif.mesures_fuseau.length > 0 && (
                <div className={styles.card}>
                  <p className={styles.cardTitle}>Intensités des fuseaux mitotiques</p>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Cellule</th>
                        <th>Acét. moy</th>
                        <th>PolyGlu moy</th>
                        <th>Acét. max</th>
                        <th>PolyGlu max</th>
                        <th>Ratio</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fichierActif.mesures_fuseau.map(m => (
                        <tr key={m.noyau_id}>
                          <td>#{m.noyau_id}</td>
                          <td className={styles.green}>{m.intensite_acetylation}</td>
                          <td className={styles.magenta}>{m.intensite_polyglutamylation}</td>
                          <td className={styles.green}>{m.intensite_max_acetylation}</td>
                          <td className={styles.magenta}>{m.intensite_max_polyglutamylation}</td>
                          <td>{m.ratio_poly_acet}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {fichierActif.mesures_fuseau && fichierActif.mesures_fuseau.length === 0 && (
                <p className={styles.empty}>Aucune mitose détectée dans ce fichier</p>
              )}
            </>
          )}
        </div>
      )}

    </div>
  );
}
