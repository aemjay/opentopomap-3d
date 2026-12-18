# OpenTopoMap 3D Viewer

Interaktiver **3D-Geländeviewer für OpenTopoMap** auf Basis von **MapLibre GL JS**, **Vite**, **Vanilla CSS** und einem schlanken **Node.js-Produktionsserver** für Cloud Run.

**Live-Demo:** [https://opentopomap-3d.cloud.run](https://opentopomap-3d.cloud.run)

## Funktionen

- **Echtes 3D-Gelände & Schummerung:** Projiziert offizielle OpenTopoMap-Kacheln (`a/b/c.tile.opentopomap.org`, bis Zoom 17) auf hochauflösende Mapterhorn-Höhendaten (`tiles.mapterhorn.com`, 512×512 WebP Terrarium, 30 m global Copernicus GLO-30 + nationale LiDAR-Daten bis Zoom 17 mit automatischem Sparse-Fallback) über zwei getrennte `raster-dem`-Quellen für Geländemodell und kombinierte Hangschummerung.
- **Tageszeit- & Lichtstimmungen:** Voreinstellungen für *Klassisch NW*, *Morgen Ost*, *Mittag Süd* und *Alpenglühen* inklusive gekoppelter Himmels-/Horizont-Atmosphäre sowie Reglern für Sonnen-Azimut, Sonnenhöhe und Schummerungsstärke.
- **Kartenmodi & Überhöhung:** Umschaltbar zwischen *OpenTopoMap*, *Hybrid* (Esri-Luftbild mit einstellbarer Topo-Deckkraft), *Satelliten-Luftbild* und *OpenStreetMap Standard* sowie stufenlose Höhenüberhöhung (`0.5×`–`3.0×`), 2D/3D-Wechsel und Globus-Projektion.
- **OpenTopoMap Vektor (Beta):** Umschalter *Raster (Standard)* / *Vektor (Beta)* im Studio-Panel bzw. per `?style=vector`. Nutzt die offiziellen [OpenTopoMap-Vektorkacheln](https://opentopomap.org/vector/) (`otm_layers.json`, für 3D mit zusätzlichen Mindestzoomstufen entschärft), dynamische Höhenlinien via `maplibre-contour`, aufrechte Beschriftungen im 3D-Kippwinkel, wählbare Beschriftungssprache (DE/EN/IT/FR/Original) sowie *Hybrid (Vektor)* über Luftbild. Abdeckung derzeit nur Europa; Raster bleibt Standard (weltweit, vollständige alpine Kartografie wie Gletscher, Fels, Seilbahnen).
- **Gipfelsuche & 3D-Presets:** 7 kuratierte Alpen- und Mittelgebirgs-Ansichten (*Zugspitze*, *Watzmann*, *Matterhorn*, *Großglockner*, *Drei Zinnen*, *Bastei*, *Feldberg*) sowie Nominatim-Suche (`/api/geocode`) mit direktem Client-Fallback.
- **Touren, Zeichnen & GPX-Höhenprofil:** 3 vordefinierte Bergtouren, interaktives Routenzeichnen direkt auf dem 3D-Terrain, 3D-Rundflug (Orbit), Streckenflug, GPX-Import/-Export (GPX 1.1) sowie ein High-DPI-Canvas-Höhenprofil mit Steigungsfarben und synchronisiertem 3D-Geländemarker.
- **Live-Telemetrie & Export:** Exakte, um die Überhöhung bereinigte Höhe ü. NHN, Hangneigung in Grad, Koordinaten (Dezimalgrad / DMS), Kompass, URL-Hash-Synchronisation und PNG-Export.

## Entwicklung & Start

Voraussetzung: Node.js `>= 22`

```bash
# Abhängigkeiten installieren
npm install

# Lokaler Entwicklungsserver (http://localhost:5173)
npm run dev

# Produktions-Build erzeugen (dist/)
npm run build

# Produktionsserver starten (Standard-Port 8080 bzw. $PORT)
npm start
```

## Projektstruktur

```text
├── index.html                 # Semantisches HTML5-Grundgerüst
├── server.js                  # Node.js-Produktionsserver für dist/ & /api/geocode
├── vite.config.js             # Vite-Konfiguration inkl. /api/geocode-Middleware
├── package.json
└── src/
    ├── main.js                # MapLibre-3D-Engine, Terrain/Sky/Layer, Orbit & Flyover
    ├── data/
    │   ├── presets.js         # 7 kuratierte 3D-Gipfelansichten
    │   └── sampleTours.js     # Beispieltouren & Tageszeit-Lichtstimmungen
    ├── ui/
    │   ├── controls.js        # UI-Controller, Suche, Studio-Panel & Telemetrie
    │   └── elevationChart.js  # High-DPI-Canvas-Höhenprofil mit Hover-Sync
    ├── utils/
    │   ├── geo.js             # Haversine, wahre Höhe, Hangneigung & Pfadverdichtung
    │   └── gpx.js             # GPX-Parser & GPX-1.1-Export
    └── styles/
        ├── tokens.css         # Farb- & Typografie-Tokens (Hell-/Dunkel-HUD)
        ├── layout.css         # Full-Bleed-Karte & responsive HUD-Positionierung
        └── components.css     # Studio-Steuerelemente, Kompass, Drawer & Marker
```

## Karten- & Höhendaten-Attribution

- **Kartendarstellung:** © [OpenTopoMap](https://opentopomap.org) (CC-BY-SA)
- **Kartendaten:** © [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende, SRTM
- **Höhenmodell:** © [Mapterhorn](https://mapterhorn.com/attribution) (Terrarium WebP DEM)
- **Luftbilder (Hybrid/Satellit):** Esri World Imagery
- **Vektorkacheln, Sprite & Stil (Beta):** © [OpenTopoMap Vector](https://opentopomap.org/vector/), Höhenlinien dynamisch aus [Mapterhorn](https://mapterhorn.com/attribution) via maplibre-contour
