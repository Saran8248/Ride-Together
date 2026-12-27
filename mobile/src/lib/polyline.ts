/**
 * Pure geometry helpers for road-hugging polylines (zero React Native imports).
 */

function perpendicularDistanceMeters(
  p: [number, number],
  a: [number, number],
  b: [number, number]
): number {
  const cosLat = Math.cos(((a[0] + b[0]) * Math.PI) / 360);
  const scaleLat = 111320;
  const scaleLng = 111320 * cosLat;

  const ax = a[1] * scaleLng;
  const ay = a[0] * scaleLat;
  const bx = b[1] * scaleLng;
  const by = b[0] * scaleLat;
  const px = p[1] * scaleLng;
  const py = p[0] * scaleLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Ramer–Douglas–Peucker road-geometry simplification.
 * Preserves sharp bends, intersections, left/right turns, and roundabouts
 * while dropping redundant collinear points along straight highway segments.
 */
export function simplifyRoadPolyline(
  points: Array<[number, number]>,
  toleranceMeters = 6,
  maxPoints = 1500
): Array<[number, number]> {
  if (points.length <= 2) return points;

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [startIdx, endIdx] = stack.pop()!;
    let maxDist = -1;
    let index = -1;

    const a = points[startIdx]!;
    const b = points[endIdx]!;
    for (let i = startIdx + 1; i < endIdx; i++) {
      const d = perpendicularDistanceMeters(points[i]!, a, b);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }

    if (maxDist > toleranceMeters && index !== -1) {
      keep[index] = 1;
      stack.push([startIdx, index]);
      stack.push([index, endIdx]);
    }
  }

  const simplified: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) simplified.push(points[i]!);
  }

  if (simplified.length <= maxPoints) return simplified;
  const step = (simplified.length - 1) / (maxPoints - 1);
  const capped: Array<[number, number]> = [];
  for (let i = 0; i < maxPoints; i++) {
    capped.push(simplified[Math.round(i * step)]!);
  }
  return capped;
}

/**
 * Decodes a Google Maps encoded polyline string into [[lat, lng], ...] pairs.
 */
export function decodeGooglePolyline(encoded: string): Array<[number, number]> {
  const poly: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    poly.push([Number((lat / 1e5).toFixed(6)), Number((lng / 1e5).toFixed(6))]);
  }
  return poly;
}
