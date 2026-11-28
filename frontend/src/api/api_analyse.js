import axios from "axios";

// const BASE_URL = "http://localhost:8000";
const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
/**
 * Détecter les noyaux dans le fichier en cache
 */
export async function detecterNoyaux(config = {}) {
    const response = await axios.post(`${BASE_URL}/analyse/detecter_noyaux`, {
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
  return response.data;
}

export async function recalculerCorrection(noyaux, config = {}) {
  const response = await axios.post(`${BASE_URL}/analyse/recalculer`, {
    noyaux: noyaux.map((n) => ({
      id:         n.id,
      centroid_x: n.centroid_x,
      centroid_y: n.centroid_y,
      bbox:       n.bbox,
      classe:     n.classe,
    })),
    projection:   config.projection   ?? "max",
    marge_fuseau: config.marge_fuseau ?? 0.3,
  });
  return response.data;
}