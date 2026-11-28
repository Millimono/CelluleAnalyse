// Recalcule les agrégats d'un groupe (même logique que /batch/analyser)
const moyenne = (vals) =>
  vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;

export function recalculerAgregats(batch) {
  const ok = batch.resultats.filter((r) => !r.erreur);

  const total_cellules    = ok.reduce((s, r) => s + r.total, 0);
  const total_mitoses     = ok.reduce((s, r) => s + r.mitose, 0);
  const total_interphases = ok.reduce((s, r) => s + r.interphase, 0);
  const total_inconnus    = ok.reduce((s, r) => s + r.inconnu, 0);

  const avecFuseaux = ok.filter((r) => r.n_fuseaux > 0);
  const arrondi = (x, n) => Number(x.toFixed(n));

  return {
    ...batch,
    total_cellules,
    total_mitoses,
    total_interphases,
    total_inconnus,
    pct_mitose_global: total_cellules > 0
      ? arrondi((total_mitoses / total_cellules) * 100, 2) : 0,
    intensite_acet_moy:  arrondi(moyenne(avecFuseaux.map((r) => r.intensite_acet_moy)), 2),
    intensite_poly_moy:  arrondi(moyenne(avecFuseaux.map((r) => r.intensite_poly_moy)), 2),
    ratio_poly_acet_moy: arrondi(moyenne(avecFuseaux.map((r) => r.ratio_poly_acet_moy)), 3),
  };
}