import { useState } from "react";
import { useApp } from "../../context/AppContext";
import { detecterNoyaux } from "../../api/api_analyse";
import styles from "./MethodSelector.module.css";
import { analyserBatch, chargerEnregistres } from "../../api/api_batch";

const DETECTION_METHODS = [
  { id: "threshold", label: "Seuillage (Otsu)" },
  { id: "cellpose",  label: "Cellpose (ML)"    },
  { id: "stardist",  label: "StarDist (DL)"    },
];

const CLASSIFICATION_METHODS = [
  { id: "shape", label: "Forme géométrique" },
  { id: "ml",    label: "ML classique"      },
  { id: "dl",    label: "Deep Learning"     },
];

const ANALYSES = [
  { id: "comptage",  label: "Comptage des cellules",  desc: "Noyaux + interphase vs mitose",          available: true  },
  { id: "intensite", label: "Mesure d'intensité",     desc: "Fluorescence tubuline dans les fuseaux", available: true  },
  { id: "morpho",    label: "Morphologie fuseau",     desc: "Forme, taille, orientation",             available: false },
];

export default function MethodSelector({ onResultat, onResultatBatch }) {
  const { methods, setMethods, activeFile, activeGroup, groups, setMetrics, setPipelineStatus } = useApp();

  const [scope,            setScope]            = useState("fichier");
  const [selectedGroups,   setSelectedGroups]   = useState({ WT: false, KO: false });
  const [selectedAnalyses, setSelectedAnalyses] = useState({ comptage: true, intensite: true, morpho: false });
  const [loading,          setLoading]          = useState(false);
  const [error,            setError]            = useState(null);
  const [reanalyser, setReanalyser]             = useState(false);

  const toggleGroupe  = (name) => setSelectedGroups((p) => ({ ...p, [name]: !p[name] }));
  const toggleAnalyse = (id)   => setSelectedAnalyses((p) => ({ ...p, [id]: !p[id] }));
  const updateMethod  = (k, v) => setMethods((p) => ({ ...p, [k]: v }));


  const handleLancer = async () => {
    setLoading(true);
    setError(null);

    try {
      // ── Mode fichier unique ──────────────────────────────
      if (scope === "fichier") {
        if (!activeFile) { setError("Aucun fichier sélectionné !"); return; }

        setPipelineStatus((p) => ({ ...p, noyaux: "running" }));
        const resultat = await detecterNoyaux({ methode: methods.detection, reanalyser }) ;

        setMetrics({
          totalCells:    resultat.total,
          mitosis:       resultat.mitose,
          inconnu:       resultat.inconnu,
          mitosisPct:    resultat.total > 0 ? Math.round((resultat.mitose / resultat.total) * 100) : 0,
          filesAnalyzed: 1,
        });

        setPipelineStatus((p) => ({ ...p, noyaux: "done", classification: "done" }));
        if (onResultat) onResultat(resultat);

      // ── Mode batch (groupes) ─────────────────────────────
      } else {
        const groupesChoisis = Object.entries(selectedGroups)
          .filter(([, v]) => v)
          .map(([k]) => k);

        if (groupesChoisis.length === 0) {
          setError("Sélectionnez au moins un groupe (WT ou KO) !");
          return;
        }

        setPipelineStatus((p) => ({ ...p, noyaux: "running" }));

        // Analyser chaque groupe sélectionné
        for (const groupe of groupesChoisis) {
          const fichiers = groups[groupe]?.fichiers?.map(f => f.chemin) ?? [];
          // const fichiers = groups[groupe]?.fichiers?.map(f => f.chemin).filter(Boolean) ?? [];
          // console.log("Fichiers pour", groupe, fichiers);

          if (fichiers.length === 0) {
            setError(`Aucun fichier chargé pour le groupe ${groupe}`);
            continue;
          }

          const config = { methode: methods.detection, reanalyser };
          let resultat = null;

          // Résultats déjà enregistrés pour tous les fichiers ? -> affichage immédiat,
          // les images annotées sont dessinées à la demande
          if (!reanalyser) {
            try {
              const rapide = await chargerEnregistres(fichiers, config);
              if (rapide.fichiers_erreur === 0) resultat = rapide;
            } catch { /* on retombe sur l'analyse complète */ }
          }
          // Sinon : analyse (détecte seulement ce qui n'est pas enregistré)
          if (!resultat) resultat = await analyserBatch(fichiers, config);

          if (onResultatBatch) onResultatBatch(resultat);


        }

        setPipelineStatus((p) => ({ ...p, noyaux: "done", classification: "done" }));
      }

    } catch (err) {
      setError(err.response?.data?.detail ?? "Erreur lors de l'analyse");
      setPipelineStatus((p) => ({ ...p, noyaux: "error" }));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <p className={styles.title}>Configurer l'analyse</p>

      {/* Périmètre */}
      <div className={styles.section}>
        <p className={styles.sectionLabel}>Périmètre</p>
        <div className={styles.scopeList}>
          <label className={`${styles.scopeOption} ${scope === "fichier" ? styles.scopeActive : ""}`}>
            <input type="radio" name="scope" checked={scope === "fichier"} onChange={() => setScope("fichier")} />
            <div>
              <p className={styles.optionTitle}>Fichier en cours</p>
              <p className={styles.optionDesc}>{activeFile ?? "Aucun fichier sélectionné"}</p>
            </div>
          </label>

          <label className={`${styles.scopeOption} ${scope === "groupes" ? styles.scopeActive : ""}`}>
            <input type="radio" name="scope" checked={scope === "groupes"} onChange={() => setScope("groupes")} />
            <div style={{ flex: 1 }}>
              <p className={styles.optionTitle}>Groupes</p>
              <div className={styles.groupeChecks}>
                {Object.keys(groups).map((name) => (
                  <label key={name} className={styles.groupeCheck}>
                    <input
                      type="checkbox"
                      checked={selectedGroups[name] ?? false}
                      onChange={() => toggleGroupe(name)}
                      disabled={scope !== "groupes"}
                    />
                    {name} ({groups[name].files.length})
                  </label>
                ))}
              </div>
            </div>
          </label>
        </div>
      </div>

      {/* Analyses */}
      <div className={styles.section}>
        <p className={styles.sectionLabel}>Analyses</p>
        <div className={styles.analyseList}>
          {ANALYSES.map((a) => (
            <label key={a.id} className={`${styles.analyseOption} ${!a.available ? styles.disabled : ""}`}>
              <input type="checkbox" checked={selectedAnalyses[a.id] ?? false}
                onChange={() => toggleAnalyse(a.id)} disabled={!a.available} />
              <div>
                <p className={styles.optionTitle}>
                  {a.label}
                  {!a.available && <span className={styles.soon}>bientôt</span>}
                </p>
                <p className={styles.optionDesc}>{a.desc}</p>
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* Méthode */}
      <div className={styles.section}>
        <p className={styles.sectionLabel}>Méthode</p>
        <div className={styles.methodGrid}>
          <div>
            <label className={styles.fieldLabel}>Détection noyaux</label>
            <select value={methods.detection} onChange={(e) => updateMethod("detection", e.target.value)}>
              {DETECTION_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </div>
          <div>
            <label className={styles.fieldLabel}>Classification</label>
            <select value={methods.classification} onChange={(e) => updateMethod("classification", e.target.value)}>
              {CLASSIFICATION_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </div>
        </div>
      </div>


      <label className={styles.analyseOption}>
        <input type="checkbox" checked={reanalyser} onChange={(e) => setReanalyser(e.target.checked)} />
        <div>
          <p className={styles.optionTitle}>Ré-analyser</p>
          <p className={styles.optionDesc}>
            Ignorer les résultats enregistrés (les corrections déjà faites sont gardées en copie .bak)
          </p>
        </div>
      </label>


      {error && <div className={styles.error}>{error}</div>}

      <button className={`${styles.runBtn} primary`} onClick={handleLancer} disabled={loading}>
        {loading
          ? scope === "groupes" ? "Analyse batch en cours..." : "Analyse en cours..."
          : "Lancer l'analyse"
        }
      </button>
    </div>
  );
}