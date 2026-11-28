import styles from "./ResultatsAnalyse.module.css";
import { exporterNoyaux, exporterFuseaux } from "../../utils/exportCsv";

const CLASSES = ["interphase", "mitose", "inconnu"];

export default function ResultatsAnalyse({ resultats, onChangerClasse, enCours, erreur }) {
  if (!resultats) return null;

  const { total, interphase, mitose, inconnu, mesures_fuseau } = resultats;
  const noyaux = resultats.noyaux ?? [];
  const nbCorriges = noyaux.filter(
    (n) => n.classe_auto && n.classe_auto !== n.classe
  ).length;


  return (
    <div className={styles.container}>
      <p className={styles.title}>Résultats de l'analyse</p>

      <div className={styles.barre}>
        <span className={styles.statut}>
          {resultats.source === "enregistrement" ? "↻ Rechargé — " : ""}
          {resultats.sauvegarde}
        </span>
        <div className={styles.boutons}>
          <button onClick={() => exporterNoyaux([resultats], resultats.fichier)}>
            Exporter les noyaux (CSV)
          </button>
          <button onClick={() => exporterFuseaux([resultats], resultats.fichier)}>
            Exporter les fuseaux (CSV)
          </button>
        </div>
      </div>


      {/* Résumé */}
     {/* Résumé */}
      <div className={styles.summary}>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Total</span>
          <span className={styles.statValue}>{total}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Interphase</span>
          <span className={`${styles.statValue} ${styles.green}`}>{interphase}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Mitose</span>
          <span className={`${styles.statValue} ${styles.red}`}>{mitose}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Inconnu</span>
          <span className={`${styles.statValue} ${styles.yellow}`}>{inconnu}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>% Mitose</span>
          <span className={styles.statValue}>
            {total > 0 ? Math.round((mitose / total) * 100) : 0}%
          </span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Fichiers analysés</span>
          <span className={styles.statValue}>{resultats.fichiers_analyses ?? 1}</span>
        </div>
      </div>

        {noyaux.length > 0 && (
        <div className={styles.correction}>
          <p className={styles.subtitle}>
            Correction manuelle de la classification
            {nbCorriges > 0 && ` — ${nbCorriges} noyau(x) corrigé(s)`}
          </p>
          {erreur && <p className={styles.erreur}>{erreur}</p>}
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Noyau</th>
                  <th>Classe automatique</th>
                  <th>Classe retenue</th>
                </tr>
              </thead>
              <tbody>
                {noyaux.map((n) => {
                  const auto    = n.classe_auto ?? n.classe;
                  const modifie = auto !== n.classe;
                  return (
                    <tr key={n.id}>
                      <td>#{n.id}</td>
                      <td>{auto}</td>
                      <td>
                        <select
                          value={n.classe}
                          disabled={enCours}
                          onChange={(e) => onChangerClasse(n.id, e.target.value)}
                          className={modifie ? styles.modifie : undefined}
                        >
                          {CLASSES.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                        {modifie && <span className={styles.badge}>corrigé</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Intensités des fuseaux mitotiques */}
      {mesures_fuseau && mesures_fuseau.length > 0 && (
        <div className={styles.fuseaux}>
          <p className={styles.subtitle}>Intensité des fuseaux mitotiques</p>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Cellule</th>
                <th>Acétylation (moy)</th>
                <th>PolyGlu (moy)</th>
                <th>Acétylation (max)</th>
                <th>PolyGlu (max)</th>
                <th>Ratio PolyGlu/Acét</th>
              </tr>
            </thead>
            <tbody>
              {mesures_fuseau.map((m) => (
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

      {mesures_fuseau && mesures_fuseau.length === 0 && (
        <p className={styles.empty}>Aucune mitose détectée — pas de mesure d'intensité</p>
      )}
    </div>
  );
}
