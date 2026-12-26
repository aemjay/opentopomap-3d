# OpenTopoMap 3D Viewer

Interaktiver **3D-Geländeviewer für OpenTopoMap** auf Basis von **MapLibre GL JS**, **Vite**, **Vanilla CSS** und einem schlanken **Node.js-Produktionsserver** auf Google Cloud Run (`europe-west1`, Belgien/EU).

**Live-Demo:** [https://opentopomap-3d.cloud.run](https://opentopomap-3d.cloud.run)

## Funktionen

- **Echtes 3D-Gelände & Schummerung:** Projiziert offizielle OpenTopoMap-Kacheln (`a/b/c.tile.opentopomap.org`, bis Zoom 17) auf hochauflösende Mapterhorn-Höhendaten (`tiles.mapterhorn.com`, 512×512 WebP Terrarium, bis Zoom 17) über getrennte `raster-dem`-Quellen für Geländemodell und kombinierte Hangschummerung.
- **Hangneigungs-Overlay (30°–45°):** Direkt im Browser aus den Mapterhorn-Terrarium-DEM-Kacheln berechnetes Steilheits-Overlay (`slope://`-Protokoll) mit einstellbarer Deckkraft und Farblegende (*30–35° Gelb*, *35–40° Orange*, *40–45° Rot*, *>45° Violett*) — funktioniert über Raster-, Vektor- und Satellitenkarten.
- **Tageszeit-, Datums- & Lichtstimmungen:** Voreinstellungen (*Klassisch NW*, *Morgen Ost*, *Mittag Süd*, *Alpenglühen*), **Datum-/Uhrzeit-Sonnenstandsrechner** für die aktuelle Kartenmitte sowie manuelle Regler für Sonnen-Azimut, Sonnenhöhe und Schummerungsstärke.
- **Getrennte Render- & Overlay-Steuerung:** Unabhängig wählbar zwischen *Pixelkarte (Raster, Standard)* und *Vektorkarte (Beta, lazy-loaded per Code-Splitting, `?style=vector`)*, kombinierbar mit *Topographische Karte*, *Satellit (Esri)* und *OpenStreetMap*. Ein eigener Umschalter blendet die Topo-Overlays jederzeit ein oder aus.
- **Gipfelsuche & 3D-Presets:** 7 kuratierte Ansichten (*Zugspitze*, *Matterhorn*, *Mont Blanc*, *Watzmann*, *Mount Everest*, *K2*, *Mount Fuji*) sowie Nominatim-Suche (`/api/geocode`) mit direktem Client-Fallback.
- **Flugmodus & GPS-Ortung:** Tastaturgesteuerter 3D-Flugmodus (`W/A/S/D`, `Q/E`, `Shift`, `Esc`) sowie lokale GPS-Ortung (*Meine Position*) mit **Genauigkeitskreis** und optionalem **Folgen-Modus**.
- **Touren, Zeichnen & GPX:** 3 Beispieltouren, interaktives Routenzeichnen direkt auf dem 3D-Terrain, **GPX-Import per Datei oder Drag & Drop**, **GPX-Wegpunkte (`<wpt>`)**, GPX-1.1-Export, 3D-Rundflug (Orbit), Streckenflug sowie High-DPI-Höhenprofil inklusive **Gehzeit-Abschätzung (DIN 33466)**.
- **Datenschutz, PWA & Export:** Kein Tracking, keine externen Schriftarten, EU-Hosting (`europe-west1`), `Referrer-Policy`-Header, Vorschaltbereich (`otm3d_consent_v2`), Web-App-Manifest (`manifest.webmanifest`), URL-Hash-Synchronisation und PNG-Export.

## Entwicklung & Start

Voraussetzung: Node.js `>= 22`

```bash
# Abhängigkeiten aus package-lock.json installieren
npm ci

# Berechnungen ohne Browser und Kartenabrufe prüfen
npm test

# Lokaler Entwicklungsserver (http://localhost:5173)
npm run dev

# Produktions-Build erzeugen (dist/)
npm run build

# Produktionsserver starten (Standard-Port 8080 bzw. $PORT)
npm start
```

## Projektstruktur

```text
├── index.html                   # Semantisches HTML5-Grundgerüst & Datenschutzerklärung
├── DSFA.md                      # Datenschutz-Folgenabschätzung (Art. 35 DSGVO)
├── server.js                    # Node.js-Produktionsserver für dist/, /api/geocode & /api/version
├── vite.config.js               # Vite-Konfiguration inkl. /api/geocode-Middleware
├── public/
│   └── manifest.webmanifest     # PWA Web-App-Manifest
└── src/
    ├── main.js                  # MapLibre-3D-Engine, Terrain/Sky/Layer, Flugmodus, GPS & GPX
    ├── data/
    │   ├── otmVectorLayers.js   # OpenTopoMap-Vektor-Style (per Code-Splitting lazy geladen)
    │   ├── presets.js           # 7 kuratierte 3D-Gipfelansichten
    │   └── sampleTours.js       # Beispieltouren & Tageszeit-Lichtstimmungen
    ├── ui/
    │   ├── controls.js          # UI-Controller, Suche, Studio-Panel & Telemetrie
    │   ├── elevationChart.js    # High-DPI-Canvas-Höhenprofil mit Hover-Sync
    │   ├── privacy.js           # Vorschaltbereich & Datenschutzerklärung-Modal
    │   └── updater.js           # Hash-basierter Auto-Updater (/api/version)
    ├── utils/
    │   ├── geo.js               # Haversine, wahre Höhe, Hangneigung, DIN-33466-Gehzeit
    │   ├── gpx.js               # GPX-Parser (inkl. <wpt>) & GPX-1.1-Export
    │   ├── slopeProtocol.js     # Custom MapLibre-Protokoll für 30°–45°-Hangneigung
    │   └── solar.js             # Sonnenstandsrechner (Azimut/Höhe) & Lichtpalette
    └── styles/
        ├── tokens.css           # Farb- & Typografie-Tokens (Hell-/Dunkel-HUD)
        ├── layout.css           # Full-Bleed-Karte & responsive HUD-Positionierung
        └── components.css       # Studio-Steuerelemente, Kompass, Drawer & Marker
```

## Karten- & Höhendaten-Attribution

- **Kartendarstellung:** © [OpenTopoMap](https://opentopomap.org) (CC-BY-SA)
- **Kartendaten:** © [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende, SRTM
- **Höhenmodell:** © [Mapterhorn](https://mapterhorn.com/attribution) (Terrarium WebP DEM)
- **Luftbilder (Hybrid/Satellit):** Esri World Imagery
- **Vektorkacheln, Sprite & Stil (Beta):** © [OpenTopoMap Vector](https://opentopomap.org/vector/), Höhenlinien dynamisch aus [Mapterhorn](https://mapterhorn.com/attribution) via maplibre-contour
