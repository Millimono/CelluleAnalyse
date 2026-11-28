import axios from "axios";

const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

/**
 * Comparer statistiquement WT vs KO
 */
export async function comparerWtKo(resultats_wt, resultats_ko, seuil_p = 0.05) {
  const response = await axios.post(`${BASE_URL}/stats/comparer`, {
    resultats_wt,
    resultats_ko,
    seuil_p,
  });
  return response.data;
}
