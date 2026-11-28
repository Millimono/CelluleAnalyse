# CelluleAnalyse — Backend 🐍

FastAPI backend for fluorescence microscopy image analysis.

## Overview

The backend provides a REST API for:
- Loading `.nd2` image files into memory cache
- Rendering individual Z-planes per channel as base64 PNG
- Detecting nuclei using pluggable detection methods
- Classifying cells (interphase vs mitosis)
- Measuring fluorescence intensity in mitotic spindles
- Analyzing a whole group of files (batch)
- Saving results per image (JSON) and reloading them
- Applying manual corrections to the classification
- Comparing two groups statistically (WT vs KO)

## Architecture

```
backend/
├── main.py                        # FastAPI app entry point
├── cache_shared.py                # Shared in-memory file cache
├── requirements.txt
│
├── api/
│   ├── routes_chargement.py       # POST /chargement/scanner
│   ├── routes_visualisation.py    # POST /visualisation/charger
│   │                              # POST /visualisation/image
│   ├── routes_analyse.py          # POST /analyse/detecter_noyaux
│   ├── routes_rapport.py          # Coming soon
│   ├── routes_batch.py          # (group analysis)
│   └── routes_stats.py (WT vs KO comparison)
│
└── modules/
    ├── chargement/
    │   ├── loader_nd2.py          # Nikon .nd2 reader
    │   └── projection_z.py        # Z-projection (max/mean/sum)
    │
    ├── detection_noyaux/
    │   ├── base_detector.py       # Abstract interface (Strategy pattern)
    │   ├── detector_threshold.py  # Otsu + Watershed
    │   ├── detector_cellpose.py   # Cellpose ML (coming soon)
    │   └── detector_stardist.py   # StarDist DL (coming soon)
    │
    ├── classification/
    │   ├── base_classifier.py     # Abstract interface
    │   ├── classifier_shape.py    # Circularity-based
    │   ├── classifier_ml.py       # Coming soon
    │   └── classifier_dl.py       # Coming soon
    │
    ├── detection_fuseau/
    │   ├── base_fuseau.py         # Abstract interface
    │   ├── fuseau_threshold.py    # Threshold-based
    │   └── fuseau_ml.py           # Coming soon
    │
    ├── intensite/
    │   └── mesure_intensite.py    # Fluorescence measurement
    │
    ├── statistiques/
    │    ├── stats_comparaison.py   # WT vs KO comparison
    │    └── rapport_generator.py   # Report generation
    │
    └── stockage/resultats_store.py (per-image JSON results).
```

## API Reference

### Chargement

```
POST /chargement/scanner
Body: { "chemin": "/path/to/folder" }
Returns: { chemin, groupe, fichiers[], total }
```

### Visualisation

```
POST /visualisation/charger
Body: { "chemin": "/path/to/file.nd2" }
Returns: { chemin, total_z, n_canaux, hauteur, largeur }

POST /visualisation/image
Body: { "canal": "adn|acetylation|polyglutamylation|composite", "plan_z": 1 }
Returns: { image_b64, canal, plan_z }
```

### Analyse

```
POST /analyse/detecter_noyaux
Body: { "methode": "threshold", "projection": "max", "surface_min": 5000, "surface_max": 100000,
        "rondeur_seuil": 0.7, "elongation_seuil": 1.8, "intensite_percentile": 92,
        "marge_fuseau": 0.3, "reanalyser": false }
Returns: { total, interphase, mitose, noyaux[], image_b64, methode, ... }

POST /analyse/recalculer
Applies manual corrections and updates the saved results

### Batch (group analysis)

POST /batch/analyser               Analyze all files of a group
POST /batch/recalculer_fichier     Apply corrections to one file of a group
POST /batch/charger_enregistres    Reload saved results without re-detecting
POST /batch/image_fichier          Redraw the annotated image of a saved result

### Stats

POST /stats/comparer               WT vs KO statistical comparison

Request and response details: see Swagger UI at /docs

```

## Design Pattern — Strategy

Each detection module follows the Strategy pattern — all detectors implement the same `BaseDetector` interface:

```python
class BaseDetector(ABC):
    @abstractmethod
    def detect(self, image: np.ndarray) -> ResultatDetection:
        pass
```

To add a new detector:
1. Create `detector_mymethod.py`
2. Inherit from `BaseDetector`
3. Implement `detect()`
4. Register in `routes_analyse.py`

No other code changes needed.

## In-memory Cache

The backend keeps one `.nd2` file loaded in RAM at a time via `cache_shared.py`.

```
File selected → charger() → full array in RAM (Z, C, Y, X)
Channel/Z change → read from RAM → instantaneous
New file selected → flush cache → reload
```

This avoids re-reading the disk on every channel/Z change.


## Saved Results

Each analyzed image gets a JSON file in `<image folder>/resultats_celluleanalyse/<name>.nd2.json`,
containing the link to the source file, the parameters, the nuclei (automatic and corrected class),
the spindle measurements and the history of manual corrections.

A saved result is reused only if the image is unchanged (size and modification time) and the
parameters are the same. Otherwise the analysis is re-run; an old file containing corrections is
copied to `.bak` before being overwritten.

## Installation

```bash
pip install -r requirements.txt
python -m uvicorn main:app --reload
```

API documentation available at **http://localhost:8000/docs**

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `IMAGES_ROOT` | Root path of images folder (Docker) | — |
| `RESULTATS_DIR` | Folder where result JSON files are stored (optional) | `<image folder>/resultats_celluleanalyse` |

## Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| fastapi | 0.128 | REST API framework |
| uvicorn | 0.39 | ASGI server |
| nd2 | 0.11 | Nikon .nd2 file reader |
| numpy | 1.26 | Array computation |
| scikit-image | 0.21 | Image processing, segmentation |
| scipy | 1.13 | Distance transforms |
| Pillow | 10.0 | Image encoding (PNG/base64) |
| pandas | 2.0 | Data analysis |
| matplotlib | 3.7 | Plotting |
| seaborn | 0.12 | Statistical visualization |
| python-multipart | 0.0.20 | File upload support |


## Adding a new API module (Docker)

Each router uses its own prefix (`/batch`, `/stats`, ...). In Docker, nginx only forwards the prefixes
declared in `nginx.conf`. When adding a new router, add a matching `location /prefix/ { proxy_pass ... }`
block, then rebuild the frontend image.