# Datenschutz-Folgenabschätzung (DSFA) gemäß Art. 35 DSGVO

**Projekt:** OpenTopoMap 3D Viewer (`https://opentopomap-3d.cloud.run`)  
**Verantwortlicher:** Michael Joos, Wölflinstr. 5C, 79104 Freiburg, E-Mail: `opentopo@nspm.ovh`  
**Stand:** 22.12.2026  

---

## 1. Anlass und Ziel der DSFA

Der *OpenTopoMap 3D Viewer* ist eine interaktive Web-Anwendung zur Darstellung topographischer Karten in 3D. Die Anwendung setzt **keine Nutzerkonten, kein Tracking, keine Reichweitenanalyse, keine Werbe-Cookies und keine externen Schriftarten (Google Fonts)** ein. Das Hosting erfolgt in der EU über **Google Cloud Run (`europe-west1`, Belgien)**. Beim Laden der eigentlichen Kartenanwendung (erst nach Bestätigung im Vorschaltbereich) werden technisch bedingt IP-Adressen an das Hosting sowie an externe Karten-, Höhen- und Geodienste übermittelt.

Diese DSFA dokumentiert die systematische Bewertung der Verarbeitungsvorgänge, der Risiken für betroffene Personen und der umgesetzten technischen und organisatorischen Schutzmaßnahmen (TOM).

---

## 2. Systematische Beschreibung der Verarbeitungsvorgänge

| Verarbeitungsvorgang | Zweck | Verarbeitete Daten | Empfänger / Standort | Rechtsgrundlage |
|---|---|---|---|---|
| **Web-Hosting & Auslieferung** | Bereitstellung der Web-App, IT-Sicherheit, DDoS-Schutz | IP-Adresse, Zeitstempel, HTTP-Header, User-Agent | Google Cloud Run (`europe-west1`, Belgien, EU) | Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse) |
| **Kartenkacheln (Raster & Vektor)** | Darstellung der topographischen Karte / Luftbilder | IP-Adresse, angeforderte Kachelkoordinaten (`z/x/y`) | OpenTopoMap (DE/EU), OpenStreetMap (UK/EU), Esri (USA – nur bei Satelliten-Ansicht) | Art. 6 Abs. 1 lit. f DSGVO |
| **Höhendaten (DEM & Konturen)** | Berechnung des 3D-Geländes und der Höhenlinien | IP-Adresse, angeforderte DEM-Kachelkoordinaten | Mapterhorn (`tiles.mapterhorn.com`, CDN) | Art. 6 Abs. 1 lit. f DSGVO |
| **Orts- & Gipfelsuche** | Geocoding von Suchbegriffen | Suchbegriff, IP-Adresse (bei Client-Fallback) | Eigener Server-Proxy `/api/geocode` → Nominatim (OSM) | Art. 6 Abs. 1 lit. f DSGVO |
| **Optionale GPS-Positionierung** | Anzeige der eigenen Position auf der 3D-Karte | Gerätestandort (Koordinaten via Browser-Geolocation-API) | Ausschließlich lokal im Browser (keine Server-Übertragung) | Art. 6 Abs. 1 lit. a DSGVO (explizite Browser-Freigabe) |
| **Consent-Speicherung** | Speicherung der Bestätigung im Vorschaltbereich | Boolean-Status (`accepted: true`) im `localStorage` | Ausschließlich lokal im Browser (`otm3d_consent_v2`) | § 25 Abs. 2 Nr. 2 TDDDG, Art. 6 Abs. 1 lit. f DSGVO |

---

## 3. Notwendigkeit und Verhältnismäßigkeit (Art. 35 Abs. 7 lit. b DSGVO)

- **EU-Hosting:** Der Web-Dienst läuft in der EU-Region `europe-west1` (Belgien), wodurch der reguläre Datenverkehr für das Hosting innerhalb der EU verbleibt.
- **Datenminimierung:** Die Anwendung speichert **keine** Bewegungsprofile, **keine** Suchhistorie auf dem Server, **keine** GPS-Standortdaten und **keine** GPX-Dateien (GPX-Import/-Export, Routenzeichnen und GPS-Ortung laufen vollständig lokal im Browser).
- **Proxy-Entkopplung:** Die Ortssuche nutzt primär `/api/geocode` auf dem eigenen Server, sodass die IP-Adresse des Nutzers im Regelfall nicht direkt an Nominatim weitergegeben wird.
- **Kein Tracking / Keine externen Schriftarten:** Es werden weder Analytics-Skripte noch Werbe-IDs, Cross-Site-Cookies oder externe Google Fonts eingesetzt; die App verwendet ausschließlich lokale Systemschriften.

---

## 4. Bewertung der Risiken für die Rechte und Freiheiten (Art. 35 Abs. 7 lit. c DSGVO)

| Risiko | Eintrittswahrscheinlichkeit | Schweregrad | Gesamtrisiko (nach Maßnahmen) |
|---|---|---|---|
| **Drittlandtransfer in die USA bei Satelliten-Luftbildern (Esri)** | Mittel (nur bei aktiver Auswahl der Satelliten-Ansicht) | Gering (keine sensiblen Inhaltsdaten, nur IP/Kachelkoordinaten) | **Gering** |
| **Unbeabsichtigte Standortfreigabe (GPS)** | Gering (erfordert Klick auf „Meine Position“ + Browser-Freigabe) | Gering (rein lokale Verarbeitung im Browser) | **Gering** |
| **Re-Identifizierung über Kachel-Zugriffe** (Kombination aus IP + Kartenausschnitt) | Gering | Gering (kein Account, keine Verknüpfung) | **Gering** |

---

## 5. Abhilfemaßnahmen und Schutzvorkehrungen (Art. 35 Abs. 7 lit. d DSGVO)

1. **Vorschaltbereich / Consent-Gate (§ 25 TDDDG / Art. 6, 7 DSGVO):**
   - Die Kartenanwendung und externe Kachel-/Höhendienste werden erst nach expliziter Bestätigung im Vorschaltbereich geladen.
   - Jederzeit widerrufbar bzw. erneut aufrufbar über die Fußzeile.
2. **EU-Hosting (`europe-west1`):**
   - Bereitstellung über Google Cloud Run in der EU-Region `europe-west1` (Belgien).
3. **Verzicht auf externe Schriftarten & Tracking:**
   - Vollständiger Verzicht auf Google Fonts, Analytics und Werbe-Cookies; Nutzung rein lokaler Systemschriften.
4. **Lokale Verarbeitung sensibler Nutzerdaten:**
   - GPX-Dateien, gezeichnete Routen und optionale GPS-Koordinaten verlassen das Endgerät nicht.
5. **Transparenz (Art. 13 DSGVO) & Transportverschlüsselung:**
   - Vollständige Datenschutzerklärung direkt in der App abrufbar, inklusive Nennung aller Empfänger, Rechtsgrundlagen, Drittlandtransfers und Betroffenenrechte.
   - Ausschließliche Auslieferung über HTTPS/TLS.

---

## 6. Ergebnis und Überprüfung

Nach Umsetzung der genannten Maßnahmen (insbesondere EU-Hosting in `europe-west1`, vollständiger Verzicht auf Google Fonts, Consent-Vorschaltbereich, rein lokale GPS-/GPX-Verarbeitung und Art.-13-Transparenz) verbleibt ein **geringes Restrisiko**. Die Verarbeitung ist verhältnismäßig und DSGVO-/TDDDG-konform.

**Überprüfungszyklus:** Jährlich oder bei wesentlichen Änderungen an externen Diensten bzw. Hosting-Standorten.
