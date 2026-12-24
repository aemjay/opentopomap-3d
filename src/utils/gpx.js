/**
 * Parses GPX XML text (<trkpt>, <rtept>, or <wpt>) into [lng, lat, ele?] coordinates.
 */
export function parseGpxText(xmlText, fallbackName = 'GPX-Tour') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');

  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Die Datei enthält kein gültiges GPX-XML.');
  }

  let nodes = Array.from(doc.getElementsByTagName('trkpt'));
  if (nodes.length < 2) {
    nodes = Array.from(doc.getElementsByTagName('rtept'));
  }
  if (nodes.length < 2) {
    nodes = Array.from(doc.getElementsByTagName('wpt'));
  }

  if (nodes.length < 2) {
    throw new Error('In der GPX-Datei wurden weniger als zwei Wegpunkte gefunden.');
  }

  const coordinates = [];
  for (const node of nodes) {
    const lat = Number.parseFloat(node.getAttribute('lat') || '');
    const lon = Number.parseFloat(node.getAttribute('lon') || '');
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const eleEl = node.getElementsByTagName('ele')[0];
    const ele = eleEl ? Number.parseFloat(eleEl.textContent || '') : NaN;
    if (Number.isFinite(ele)) {
      coordinates.push([lon, lat, ele]);
    } else {
      coordinates.push([lon, lat]);
    }
  }

  if (coordinates.length < 2) {
    throw new Error('Die GPX-Punkte enthalten keine gültigen Koordinaten.');
  }

  const nameEl = doc.querySelector('trk > name, rte > name, metadata > name');
  const title = nameEl?.textContent?.trim() || fallbackName;

  const wptNodes = Array.from(doc.getElementsByTagName('wpt'));
  const waypoints = [];
  for (const wpt of wptNodes) {
    const lat = Number.parseFloat(wpt.getAttribute('lat') || '');
    const lon = Number.parseFloat(wpt.getAttribute('lon') || '');
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const eleEl = wpt.getElementsByTagName('ele')[0];
    const ele = eleEl ? Number.parseFloat(eleEl.textContent || '') : NaN;
    const wptName = wpt.getElementsByTagName('name')[0]?.textContent?.trim() || '';
    const wptDesc = wpt.getElementsByTagName('desc')[0]?.textContent?.trim() || '';
    waypoints.push({
      lng: lon,
      lat,
      ele: Number.isFinite(ele) ? ele : null,
      name: wptName,
      desc: wptDesc,
    });
  }

  return {
    title,
    coordinates,
    waypoints,
  };
}

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Generates a GPX 1.1 file from sampled route points and triggers a download.
 */
export function exportToGpx(name, points) {
  const safeName = (name || 'OpenTopoMap-Tour').trim();
  const trkpts = points
    .map((pt) => {
      const eleLine =
        typeof pt.ele === 'number' && Number.isFinite(pt.ele)
          ? `\n        <ele>${pt.ele.toFixed(1)}</ele>`
          : '';
      return `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}">${eleLine}\n      </trkpt>`;
    })
    .join('\n');

  const gpxContent = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="OpenTopoMap 3D Viewer" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(safeName)}</name>
    <time>${new Date().toISOString()}</time>
  </metadata>
  <trk>
    <name>${escapeXml(safeName)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;

  const slug = safeName
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/g, '-')
    .replace(/^-|-$/g, '') || 'opentopomap-route';

  const blob = new Blob([gpxContent], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${slug}.gpx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
