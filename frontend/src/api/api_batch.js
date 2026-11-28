import axios from "axios";

const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

// Corps de requête commun : mêmes paramètres pour analyser et recharger
const corpsBatch = (fichiers, config = {}) => ({
  fichiers,
  methode:              config.methode              ?? "threshold",
  projection:           config.projection           ?? "max",
  surface_min:          config.surface_min          ?? 5000,
  surface_max:          config.surface_max          ?? 100000,
  rondeur_seuil:        config.rondeur_seuil        ?? 0.7,
  elongation_seuil:     config.elongation_seuil     ?? 1.8,
  intensite_percentile: config.intensite_percentile ?? 92,
  marge_fuseau:         config.marge_fuseau         ?? 0.3,
  reanalyser:           config.reanalyser           ?? false,
});

/** Analyser tous les fichiers d'un groupe en batch */
export async function analyserBatch(fichiers, config = {}) {
  const response = await axios.post(`${BASE_URL}/batch/analyser`, corpsBatch(fichiers, config));
  return response.data;
}

/** Recalculer un fichier du batch après correction manuelle des classes */
export async function recalculerFichierBatch(chemin, noyaux, config = {}) {
  const response = await axios.post(`${BASE_URL}/batch/recalculer_fichier`, {
    chemin,
    noyaux,
    marge_fuseau: config.marge_fuseau ?? 0.3,
  });
  return response.data;
}

/** Recharger les résultats enregistrés d'un groupe, sans relire les images */
export async function chargerEnregistres(fichiers, config = {}) {
  const response = await axios.post(`${BASE_URL}/batch/charger_enregistres`, corpsBatch(fichiers, config));
  return response.data;
}

/** Image annotée d'un fichier, dessinée à partir de son JSON enregistré */
export async function imageFichier(chemin) {
  const response = await axios.post(`${BASE_URL}/batch/image_fichier`, { chemin });
  return response.data.image_b64;
}