import { useRef, useState } from "react";
import styles from "./ImageCorrigeable.module.css";

const CLASSES = ["interphase", "mitose", "inconnu"];

export default function ImageCorrigeable({ imageB64, alt, noyaux, onChangerClasse, enCours }) {
  const imgRef  = useRef(null);
  const boxRef  = useRef(null);
  const [menu, setMenu] = useState(null);

  const handleClic = (e) => {
    if (enCours || !noyaux?.length) return;
    const img  = imgRef.current;
    const rect = img.getBoundingClientRect();

    // l'image est affichée en "contain" : retirer les bandes vides
    const echelle = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
    const decX = (rect.width  - img.naturalWidth  * echelle) / 2;
    const decY = (rect.height - img.naturalHeight * echelle) / 2;
    const x = (e.clientX - rect.left - decX) / echelle;
    const y = (e.clientY - rect.top  - decY) / echelle;

    const candidats = noyaux.filter((n) => {
      const [x1, y1, x2, y2] = n.bbox;
      return x >= x1 && x <= x2 && y >= y1 && y <= y2;
    });
    if (candidats.length === 0) { setMenu(null); return; }

    const aire  = (n) => (n.bbox[2] - n.bbox[0]) * (n.bbox[3] - n.bbox[1]);
    const noyau = candidats.reduce((a, b) => (aire(a) <= aire(b) ? a : b));
    const box   = boxRef.current.getBoundingClientRect();
    setMenu({
      noyau,
      left: Math.max(0, Math.min(e.clientX - box.left, box.width  - 180)),
      top:  Math.max(0, Math.min(e.clientY - box.top,  box.height - 150)),
    });
  };

  const choisir = (classe) => {
    if (menu && classe !== menu.noyau.classe) onChangerClasse(menu.noyau.id, classe);
    setMenu(null);
  };

  return (
    <div className={styles.box} ref={boxRef}>
      <img
        ref={imgRef}
        src={`data:image/png;base64,${imageB64}`}
        alt={alt}
        className={styles.image}
        style={{ cursor: noyaux?.length ? "pointer" : "default" }}
        onClick={handleClic}
      />
      {menu && (
        <div className={styles.menu} style={{ left: menu.left, top: menu.top }}>
          <div className={styles.menuTitre}>
            Noyau #{menu.noyau.id}
            <button className={styles.menuFermer} onClick={() => setMenu(null)}>✕</button>
          </div>
          {CLASSES.map((c) => (
            <button
              key={c}
              className={`${styles.menuItem} ${c === menu.noyau.classe ? styles.menuActif : ""}`}
              onClick={() => choisir(c)}
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}