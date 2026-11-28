import { useState } from "react";
import MetricsGrid from "../metrics/MetricsGrid";
import ImageViewer from "../viewer/ImageViewer";
import FileList from "../files/FileList";
import MethodSelector from "../analysis/MethodSelector";
import ResultatsAnalyse from "../results/ResultatsAnalyse";
import ResultatsBatch from "../results/ResultatsBatch";
import ComparaisonWtKo from "../results/ComparaisonWtKo";
import styles from "./MainContent.module.css";
import { recalculerCorrection } from "../../api/api_analyse";
import { recalculerAgregats } from "../../utils/agregats";
import { recalculerFichierBatch, imageFichier } from "../../api/api_batch";


export default function MainContent() {
  const [imageAnalyse,   setImageAnalyse]   = useState(null);
  const [resultats,      setResultats]      = useState(null);
  const [resultatsWT,    setResultatsWT]    = useState(null);
  const [resultatsKO,    setResultatsKO]    = useState(null);
  const [dernierBatch,   setDernierBatch]   = useState(null);

  const [enCoursBatch, setEnCoursBatch] = useState(false);
  const [erreurBatch,  setErreurBatch]  = useState(null);


  const [enCours, setEnCours] = useState(false);
  const [erreur,  setErreur]  = useState(null);

  const handleResultat = (resultat) => {
    setImageAnalyse(resultat.image_b64);
    setResultats(resultat);
    setDernierBatch(null);
  };



  // Correction manuelle (clic sur l'image ou menu du tableau)
  const changerClasse = async (id, nouvelleClasse) => {
    if (!resultats) return;
    setEnCours(true);
    setErreur(null);
    try {
      const noyauxMaj = (resultats.noyaux ?? []).map((n) => ({
        ...n,
        classe_auto: n.classe_auto ?? n.classe,
        classe: n.id === id ? nouvelleClasse : n.classe,
      }));
      const rep = await recalculerCorrection(noyauxMaj);
      setResultats({
        ...resultats,
        noyaux:         noyauxMaj,
        total:          rep.total,
        interphase:     rep.interphase,
        mitose:         rep.mitose,
        inconnu:        rep.inconnu,
        mesures_fuseau: rep.mesures_fuseau,
        image_b64:      rep.image_b64,
        sauvegarde:     rep.sauvegarde,
      });
      setImageAnalyse(rep.image_b64);
    } catch (e) {
      setErreur(e.response?.data?.detail ?? "Échec du recalcul après correction.");
    } finally {
      setEnCours(false);
    }
  };



  // Correction manuelle dans un fichier du batch
  const changerClasseBatch = async (fichierIndex, id, nouvelleClasse) => {
    if (!dernierBatch) return;
    const fichier = dernierBatch.resultats[fichierIndex];
    setEnCoursBatch(true);
    setErreurBatch(null);
    try {
      const noyauxMaj = (fichier.noyaux ?? []).map((n) => ({
        ...n,
        classe_auto: n.classe_auto || n.classe,
        classe: n.id === id ? nouvelleClasse : n.classe,
      }));
      const fichierMaj = await recalculerFichierBatch(fichier.chemin, noyauxMaj);
      const maj = recalculerAgregats({
        ...dernierBatch,
        resultats: dernierBatch.resultats.map((r, i) => (i === fichierIndex ? fichierMaj : r)),
      });
      setDernierBatch(maj);
      // met aussi à jour le groupe -> la comparaison WT vs KO se recalcule
      if (maj.groupe === "WT") setResultatsWT(maj);
      else setResultatsKO(maj);
    } catch (e) {
      setErreurBatch(e.response?.data?.detail ?? "Échec du recalcul après correction.");
    } finally {
      setEnCoursBatch(false);
    }
  };



  // Image d'un fichier rechargé depuis le JSON : dessinée à la demande
  const chargerImageFichier = async (fichierIndex) => {
    const fichier = dernierBatch?.resultats?.[fichierIndex];
    if (!fichier || fichier.image_b64 || fichier.erreur) return;
    try {
      const image_b64 = await imageFichier(fichier.chemin);
      setDernierBatch((prev) => prev && ({
        ...prev,
        resultats: prev.resultats.map((r) =>
          r.chemin === fichier.chemin ? { ...r, image_b64 } : r
        ),
      }));
    } catch (e) {
      setErreurBatch(e.response?.data?.detail ?? "Impossible de dessiner l'image.");
    }
  };


  // Charge en arrière-plan les images manquantes, un fichier à la fois
  const chargerToutesLesImages = async (batch) => {
    for (const r of batch.resultats) {
      if (r.image_b64 || r.erreur) continue;
      try {
        const image_b64 = await imageFichier(r.chemin);
        setDernierBatch((prev) =>
          prev && prev.groupe === batch.groupe
            ? {
                ...prev,
                resultats: prev.resultats.map((x) =>
                  x.chemin === r.chemin && !x.image_b64 ? { ...x, image_b64 } : x
                ),
              }
            : prev
        );
      } catch { /* sera réessayé à l'ouverture du fichier */ }
    }
  };

  const handleResultatBatch = (resultat) => {
    setDernierBatch(resultat);
    setResultats(null);
    setImageAnalyse(null);

    // Stocker selon le groupe
    if (resultat.groupe === "WT") setResultatsWT(resultat);
    else setResultatsKO(resultat);
    chargerToutesLesImages(resultat);
  };

  return (
    <main className={styles.main}>
      <MetricsGrid />


      <ImageViewer
        imageAnalyse={imageAnalyse}
        noyaux={resultats?.noyaux}
        onChangerClasse={changerClasse}
        enCours={enCours}
      />


      <div className={styles.bottom}>
        <FileList />
        <MethodSelector
          onResultat={handleResultat}
          onResultatBatch={handleResultatBatch}
        />
      </div>

      {/* Résultats fichier unique */}
      {resultats && (
        <ResultatsAnalyse
          resultats={resultats}
          onChangerClasse={changerClasse}
          enCours={enCours}
          erreur={erreur}
        />
      )}

      {/* Résultats batch dernier groupe analysé */}

      {dernierBatch && (
        <ResultatsBatch
          resultats={dernierBatch}
          onChangerClasse={changerClasseBatch}
          onChargerImage={chargerImageFichier}
          enCours={enCoursBatch}
          erreur={erreurBatch}
        />
      )}


      {/* Comparaison WT vs KO dès que les 2 groupes sont disponibles */}
      {resultatsWT && resultatsKO && (
        <ComparaisonWtKo
          resultatsWT={resultatsWT}
          resultatsKO={resultatsKO}
        />
      )}
    </main>
  );
}