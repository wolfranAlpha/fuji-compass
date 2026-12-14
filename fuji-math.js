// Pure math for Fuji Compass. No DOM here, so it can be unit tested in Node.

export const FUJI = { lat: 35.3606, lon: 138.7274, name: "Fuji-san" };

const EARTH_RADIUS_KM = 6371.0088;
const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

/** Wrap any angle into [0, 360). */
export function normalize(deg) {
  return ((deg % 360) + 360) % 360;
}

/** Signed smallest difference a - b, in (-180, 180]. */
export function angleDiff(a, b) {
  const d = normalize(a - b);
  return d > 180 ? d - 360 : d;
}

/** Great-circle distance in km (haversine). */
export function distanceKm(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Initial great-circle bearing from point 1 to point 2, degrees from true north. */
export function bearingDeg(lat1, lon1, lat2, lon2) {
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLon);
  return normalize(toDeg(Math.atan2(y, x)));
}

/**
 * Rough magnetic declination (degrees, east positive) for Japan and Korea.
 * Phone compasses point to magnetic north; true = magnetic + declination.
 * Linear fit by latitude: Naha ~-5, Tokyo ~-7.6, Seoul ~-8.9, Sapporo ~-9.5.
 * Outside the region we return 0 (error there is the price of no full model).
 */
export function approxDeclination(lat, lon) {
  if (lat < 20 || lat > 50 || lon < 120 || lon > 155) return 0;
  const d = -7.6 - 0.3 * (lat - 35);
  return Math.max(-10.5, Math.min(-4, d));
}

const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

/** 16-point compass name for a bearing. */
export function cardinal(deg) {
  return POINTS[Math.round(normalize(deg) / 22.5) % 16];
}

/** "8.4 km", "112 km", "1,152 km" */
export function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString("en-US")} km`;
}

/**
 * Smooths angles without the 359 -> 0 jump: averages unit vectors.
 * factor = weight of the new reading (0..1).
 */
export function createAngleSmoother(factor = 0.2) {
  let x = null;
  let y = null;
  return function push(deg) {
    const r = toRad(deg);
    if (x === null) {
      x = Math.cos(r);
      y = Math.sin(r);
    } else {
      x = x + factor * (Math.cos(r) - x);
      y = y + factor * (Math.sin(r) - y);
    }
    return normalize(toDeg(Math.atan2(y, x)));
  };
}

/**
 * Converts a raw orientation event into a compass heading (degrees, magnetic,
 * direction the top of the screen points). Returns null when unusable.
 */
export function headingFromEvent(e, screenAngle = 0) {
  if (typeof e.webkitCompassHeading === "number" && !Number.isNaN(e.webkitCompassHeading)) {
    return normalize(e.webkitCompassHeading + screenAngle);
  }
  if (e.absolute && typeof e.alpha === "number") {
    return normalize(360 - e.alpha + screenAngle);
  }
  return null;
}
