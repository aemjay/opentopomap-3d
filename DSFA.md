# Datenschutz-Folgenabschätzung (DSFA) gemäß Art. 35 DSGVO

**Projekt:** OpenTopoMap 3D Viewer (`https://opentopomap-3d.cloud.run`)  
**Verantwortlicher:** Michael Joos, Wölflinstr. 5C, 79104 Freiburg, E-Mail: `opentopo@nspm.ovh`  
**Stand:** 19.12.2026  

---

## 1. Anlass und Ziel der DSFA

Der *OpenTopoMap 3D Viewer* ist eine interaktive Web-Anwendung zur Darstellung topographischer Karten in 3D. Obwohl die Anwendung **keine Nutzerkonten, kein Tracking, keine Reichweitenanalyse und keine Werbe-Cookies** einsetzt, werden beim Aufruf technisch bedingt IP-Adressen an das Hosting (Google Cloud Run in `us-east1`, USA) sowie an externe Karten-, Höhen- und Geodienste übermittelt. Zudem besteht die Möglichkeit, optionale Webfonts (Google Fonts) nach Einwilligung zu laden.

Diese DSFA dokumentiert die systematische Bewertung der Verarbeitungsvorgänge, der Risiken für betroffene Personen und der umgesetzten technischen und organisatorischen Schutzmaßnahmen (TOM).

---

## 2. Systematische Beschreibung der Verarbeitungsvorgänge

| Verarbeitungsvorgang | Zweck | Verarbeitete Daten | Empfänger / Standort | Rechtsgrundlage |
|---|---|---|---|---|
| **Web-Hosting & Auslieferung** | Bereitstellung der Web-App, IT-Sicherheit, DDoS-Schutz | IP-Adresse, Zeitstempel, HTTP-Header, User-Agent | Google Cloud Run (`us-east1`, USA) | Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse) |
| **Kartenkacheln (Raster & Vektor)** | Darstellung der topographischen Karte / Luftbilder | IP-Adresse, angeforderte Kachelkoordinaten (`z/x/y`) | OpenTopoMap (DE/EU), Esri (USA), OpenStreetMap (UK/EU) | Art. 6 Abs. 1 lit. f DSGVO |
| **Höhendaten (DEM & Konturen)** | Berechnung des 3D-Geländes und der Höhenlinien | IP-Adresse, angeforderte DEM-Kachelkoordinaten | Mapterhorn (`tiles.mapterhorn.com`, CDN) | Art. 6 Abs. 1 lit. f DSGVO |
| **Orts- & Gipfelsuche** | Geocoding von Suchbegriffen | Suchbegriff, IP-Adresse (bei Client-Fallback) | Eigener Server-Proxy `/api/geocode` → Nominatim (OSM) | Art. 6 Abs. 1 lit. f DSGVO |
| **Consent-Speicherung** | Speicherung der Einwilligungsentscheidung | Boolean-Status (`essential` / `all`) im `localStorage` | Ausschließlich lokal im Browser (`otm3d_consent_v1`) | § 25 Abs. 2 Nr. 2 TDDDG, Art. 6 Abs. 1 lit. f DSGVO |
| **Optionale Webfonts (Opt-in)** | Einheitliche Typografie (*Plus Jakarta Sans*, *JetBrains Mono*) | IP-Adresse, Browser-Metadaten | Google Fonts (`fonts.googleapis.com`, USA) | Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG (nur nach Einwilligung) |

---

## 3. Notwendigkeit und Verhältnismäßigkeit (Art. 35 Abs. 7 lit. b DSGVO)

- **Datenminimierung:** Die Anwendung speichert **keine** Bewegungsprofile, **keine** Suchhistorie auf dem Server und **keine** GPX-Dateien (GPX-Import/-Export und Routenzeichnen laufen vollständig lokal im Browser).
- **Proxy-Entkopplung:** Die Ortssuche nutzt primär `/api/geocode` auf dem eigenen Server, sodass die IP-Adresse des Nutzers im Regelfall nicht direkt an Nominatim weitergegeben wird.
- **Kein Tracking / Kein Profiling:** Es werden weder Analytics-Skripte noch Werbe-IDs oder Cross-Site-Cookies eingesetzt.
- **Opt-in für nicht zwingende Dienste:** Externe Google Fonts werden erst nach aktiver Einwilligung über das Consent-Banner geladen. Bei Ablehnung nutzt die App Systemschriften ohne Qualitätsverlust der Kartenfunktion.

---

## 4. Bewertung der Risiken für die Rechte und Freiheiten (Art. 35 Abs. 7 lit. c DSGVO)

| Risiko | Eintrittswahrscheinlichkeit | Schweregrad | Gesamtrisiko (vor Maßnahmen) |
|---|---|---|---|
| **Ungewollte Übermittlung der IP-Adresse an Google Fonts (USA)** ohne Rechtsgrundlage | Hoch (bei statischer Einbindung) | Mittel (Abmahn-/DSGVO-Risiko) | **Hoch** |
| **Drittlandtransfer in die USA** (Google Cloud Run `us-east1`, Esri) | Hoch (systembedingt) | Gering bis Mittel (keine sensiblen Inhaltsdaten, nur IP/Kacheln) | **Mittel** |
| **Re-Identifizierung über Kachel-Zugriffe** (Kombination aus IP + Kartenausschnitt) | Gering | Gering (kein Account, keine Verknüpfung) | **Gering** |

---

## 5. Abhilfemaßnahmen und Schutzvorkehrungen (Art. 35 Abs. 7 lit. d DSGVO)

1. **Consent-Banner (§ 25 TDDDG / Art. 7 DSGVO):**
   - Gleichwertige Schaltflächen auf erster Ebene (*„Alle akzeptieren“* und *„Nur notwendige“*).
   - Keine vorausgewählten Optionen, kein Nudging.
   - Jederzeit widerrufbar über den Link *„Cookie-Einstellungen“* in der Fußzeile.
2. **Technisches Gating externer Schriftarten:**
   - Google Fonts werden erst nach expliziter Zustimmung dynamisch nachgeladen.
3. **Transparenz (Art. 13 DSGVO):**
   - Vollständige Datenschutzerklärung direkt in der App abrufbar, inklusive Nennung aller Empfänger, Rechtsgrundlagen, Drittlandtransfers und Betroffenenrechte.
4. **Transportverschlüsselung:**
   - Ausschließliche Auslieferung über HTTPS/TLS.
5. **Empfehlung für den Weiterbetrieb:**
   - Optionaler Umzug des Cloud-Run-Dienstes von `us-east1` in eine EU-Region (z. B. `europe-west3`, Frankfurt), um den Drittlandtransfer für das Hosting vollständig zu eliminieren.

---

## 6. Ergebnis und Überprüfung

Nach Umsetzung der genannten Maßnahmen (insbesondere Consent-Gating für Google Fonts und vollständige Art.-13-Transparenz) verbleibt ein **geringes Restrisiko**. Die Verarbeitung ist verhältnismäßig und DSGVO-/TDDDG-konform.

**Überprüfungszyklus:** Jährlich oder bei wesentlichen Änderungen an externen Diensten bzw. Hosting-Standorten.
