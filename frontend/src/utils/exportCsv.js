// Export CSV (séparateur ";" et virgule décimale pour Excel en français)
const SEP = ";";

const formater = (v) => {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? String(v).replace(".", ",") : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function telecharger(nomFichier, colonnes, lignes) {
  const entete = colonnes.map((c) => c.titre).join(SEP);
  const corps  = lignes.map((l) => colonnes.map((c) => formater(c.valeur(l))).join(SEP));
  const blob = new Blob(["\uFEFF" + [entete, ...corps].join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomFichier;
  a.click();
  URL.revokeObjectURL(url);
}

const groupeDe = (chemin = "") => {
  const parties = chemin.split(/[\\/]/).filter(Boolean);
  return parties.length > 1 ? parties[parties.length - 2] : "";
};
const date = () => new Date().toISOString().slice(0, 10);

/** Une ligne par noyau : classe automatique, classe corrigée, corrigé oui/non. */
export function exporterNoyaux(fichiers, etiquette = "analyse") {
  const lignes = fichiers.flatMap((f) =>
    (f.noyaux ?? []).map((n) => ({ ...n, fichier: f.fichier, chemin: f.chemin }))
  );
  telecharger(`noyaux_${etiquette}_${date()}.csv`, [
    { titre: "groupe",              valeur: (l) => groupeDe(l.chemin) },
    { titre: "fichier",             valeur: (l) => l.fichier },
    { titre: "chemin",              valeur: (l) => l.chemin },
    { titre: "noyau_id",            valeur: (l) => l.id },
    { titre: "centroid_x",          valeur: (l) => l.centroid_x },
    { titre: "centroid_y",          valeur: (l) => l.centroid_y },
    { titre: "surface",             valeur: (l) => l.surface },
    { titre: "rondeur",             valeur: (l) => l.rondeur },
    { titre: "elongation",          valeur: (l) => l.elongation },
    { titre: "intensite_adn",       valeur: (l) => l.intensite_adn },
    { titre: "intensite_composite", valeur: (l) => l.intensite_composite },
    { titre: "classe_auto",         valeur: (l) => l.classe_auto || l.classe },
    { titre: "classe_corrigee",     valeur: (l) => l.classe },
    { titre: "corrige",             valeur: (l) => ((l.classe_auto || l.classe) !== l.classe ? "oui" : "non") },
  ], lignes);
}

/** Une ligne par fuseau mesuré (cellules en mitose). */
export function exporterFuseaux(fichiers, etiquette = "analyse") {
  const lignes = fichiers.flatMap((f) =>
    (f.mesures_fuseau ?? []).map((m) => ({ ...m, fichier: f.fichier, chemin: f.chemin }))
  );
  telecharger(`fuseaux_${etiquette}_${date()}.csv`, [
    { titre: "groupe",                valeur: (l) => groupeDe(l.chemin) },
    { titre: "fichier",               valeur: (l) => l.fichier },
    { titre: "noyau_id",              valeur: (l) => l.noyau_id },
    { titre: "acetylation_moy",       valeur: (l) => l.intensite_acetylation },
    { titre: "polyglutamylation_moy", valeur: (l) => l.intensite_polyglutamylation },
    { titre: "acetylation_max",       valeur: (l) => l.intensite_max_acetylation },
    { titre: "polyglutamylation_max", valeur: (l) => l.intensite_max_polyglutamylation },
    { titre: "ratio_poly_acet",       valeur: (l) => l.ratio_poly_acet },
  ], lignes);
}