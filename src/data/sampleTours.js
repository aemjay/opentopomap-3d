export const SAMPLE_TOURS = {
  zugspitze: {
    id: 'zugspitze',
    name: 'Eibsee → Wiener-Neustädter-Hütte → Zugspitze',
    camera: {
      center: [10.9660, 47.4375],
      zoom: 12.8,
      pitch: 62,
      bearing: 148,
    },
    coordinates: [
      [10.9922, 47.4562], // Eibsee Talstation
      [10.9858, 47.4488],
      [10.9765, 47.4436],
      [10.9682, 47.4372], // Aufstieg Stopselzieher-Vorland
      [10.9675, 47.4294], // Wiener-Neustädter-Hütte
      [10.9738, 47.4242], // Stopselzieher Klettersteig
      [10.9802, 47.4216], // Westgrat
      [10.9854, 47.4210], // Zugspitze Gipfel
    ],
  },
  watzmann: {
    id: 'watzmann',
    name: 'Königssee → Kührointalm → Watzmannhaus → Mittelspitze',
    camera: {
      center: [12.9480, 47.5710],
      zoom: 12.5,
      pitch: 60,
      bearing: 215,
    },
    coordinates: [
      [12.9875, 47.5892], // Königssee Parkplatz
      [12.9760, 47.5835],
      [12.9635, 47.5784], // Grünstein-Sattel
      [12.9522, 47.5742], // Kührointalm
      [12.9408, 47.5720], // Falzalm
      [12.9328, 47.5715], // Watzmannhaus
      [12.9278, 47.5635], // Hocheck
      [12.9221, 47.5544], // Watzmann Mittelspitze
    ],
  },
  matterhorn: {
    id: 'matterhorn',
    name: 'Schwarzsee → Hörnlihütte → Solvayhütte → Matterhorn',
    camera: {
      center: [7.6745, 45.9845],
      zoom: 12.9,
      pitch: 64,
      bearing: 230,
    },
    coordinates: [
      [7.7068, 45.9911], // Schwarzsee
      [7.6948, 45.9876], // Hirli
      [7.6768, 45.9818], // Hörnlihütte
      [7.6705, 45.9794], // Unterer Hörnligrat
      [7.6652, 45.9776], // Solvayhütte
      [7.6615, 45.9768], // Schulter
      [7.6586, 45.9764], // Matterhorn Gipfel
    ],
  },
};

export const LIGHTING_PRESETS = {
  classic: {
    id: 'classic',
    label: 'Klassisch NW',
    azimuth: 315,
    altitude: 45,
    skyColor: '#7fb9f0',
    horizonColor: '#e8f1fa',
    fogColor: '#dce7f2',
    highlightColor: '#fffdf7',
    shadowColor: '#233245',
    accentColor: '#4a5d4e',
  },
  morning: {
    id: 'morning',
    label: 'Morgen Ost',
    azimuth: 95,
    altitude: 26,
    skyColor: '#8cb8e8',
    horizonColor: '#ffe3c2',
    fogColor: '#f3dfd1',
    highlightColor: '#ffe9c7',
    shadowColor: '#2c3952',
    accentColor: '#5c594f',
  },
  noon: {
    id: 'noon',
    label: 'Mittag Süd',
    azimuth: 180,
    altitude: 62,
    skyColor: '#63a9eb',
    horizonColor: '#eef5fc',
    fogColor: '#e6eff7',
    highlightColor: '#ffffff',
    shadowColor: '#2b3846',
    accentColor: '#4d5d53',
  },
  alpenglow: {
    id: 'alpenglow',
    label: 'Alpenglühen',
    azimuth: 262,
    altitude: 16,
    skyColor: '#5c78a8',
    horizonColor: '#f5b089',
    fogColor: '#e5b8a1',
    highlightColor: '#ffc89e',
    shadowColor: '#1f263d',
    accentColor: '#664a55',
  },
};
