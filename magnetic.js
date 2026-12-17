// World Magnetic Model (WMM) evaluation. Pure math, no DOM, so it can be unit tested in Node.
// Follows "The US/UK World Magnetic Model for 2025-2030: Technical Report", section 1.2:
// geodetic -> geocentric spherical, spherical harmonic sum to degree 12 with secular variation,
// then rotate the field back to the geodetic frame.

import { WMM } from "./wmm2025.js";

const A_WGS84 = 6378.137;               // km, WGS84 semi-major axis
const F_WGS84 = 1 / 298.257223563;
const E2 = F_WGS84 * (2 - F_WGS84);     // first eccentricity squared
const A_REF = 6371.2;                   // km, geomagnetic reference radius
const BLACKOUT_NT = 2000;               // H below this: compass unusable (WMM "blackout zone")
const CAUTION_NT = 6000;                // H below this: compass unreliable ("caution zone")
const MAX_LAT = 89.99999;               // avoid dividing by cos(lat) = 0 at the poles

const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

/** Date -> decimal year, e.g. 2025-07-02T12:00Z -> ~2025.5. */
export function decimalYear(date) {
  const y = date.getUTCFullYear();
  const start = Date.UTC(y, 0, 1);
  const end = Date.UTC(y + 1, 0, 1);
  return y + (date.getTime() - start) / (end - start);
}

/** Decimal year -> Date, the inverse of decimalYear. */
export function dateFromDecimalYear(t) {
  const y = Math.floor(t);
  const start = Date.UTC(y, 0, 1);
  const end = Date.UTC(y + 1, 0, 1);
  return new Date(start + (t - y) * (end - start));
}

/** Geodetic (WGS84) latitude, height in km -> geocentric latitude (deg) and radius (km). */
export function geodeticToSpherical(lat, altKm) {
  const phi = toRad(lat);
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const rc = A_WGS84 / Math.sqrt(1 - E2 * sin * sin);
  const p = (rc + altKm) * cos;
  const z = (rc * (1 - E2) + altKm) * sin;
  const r = Math.hypot(p, z);
  return { latC: toDeg(Math.asin(z / r)), r };
}

// Coefficients by degree n and order m, filled once from WMM.coeffs.
const N_MAX = Math.max(...WMM.coeffs.map((c) => c[0]));
const CG = [], CH = [], CGD = [], CHD = [];
for (let n = 0; n <= N_MAX; n++) {
  CG.push(new Array(n + 1).fill(0)); CH.push(new Array(n + 1).fill(0));
  CGD.push(new Array(n + 1).fill(0)); CHD.push(new Array(n + 1).fill(0));
}
for (const [n, m, g, h, gd, hd] of WMM.coeffs) {
  CG[n][m] = g; CH[n][m] = h; CGD[n][m] = gd; CHD[n][m] = hd;
}

/**
 * Schmidt semi-normalised associated Legendre functions P[n][m](cos theta) and their
 * derivatives with respect to colatitude theta. x = cos(theta) = sin(geocentric lat),
 * s = sin(theta) = cos(geocentric lat).
 */
export function legendre(nMax, x, s) {
  const P = [[1]];
  const dP = [[0]];
  for (let n = 1; n <= nMax; n++) {
    P.push(new Array(n + 1).fill(0));
    dP.push(new Array(n + 1).fill(0));
    // Diagonal: P(n,n) from P(n-1,n-1). n = 1 is special because P(0,0) carries no sqrt(2).
    const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n));
    P[n][n] = k * s * P[n - 1][n - 1];
    dP[n][n] = k * (x * P[n - 1][n - 1] + s * dP[n - 1][n - 1]);
    // Below the diagonal: three-term recursion in n.
    for (let m = 0; m < n; m++) {
      const a = 2 * n - 1;
      const b = n - 2 >= m ? Math.sqrt((n - 1) ** 2 - m * m) : 0;
      const c = Math.sqrt(n * n - m * m);
      const p2 = n - 2 >= m ? P[n - 2][m] : 0;
      const dp2 = n - 2 >= m ? dP[n - 2][m] : 0;
      P[n][m] = (a * x * P[n - 1][m] - b * p2) / c;
      dP[n][m] = (a * (x * dP[n - 1][m] - s * P[n - 1][m]) - b * dp2) / c;
    }
  }
  return { P, dP };
}

/**
 * Magnetic field at a place and time.
 * lat, lon in degrees (geodetic WGS84), altKm above the ellipsoid, date a Date.
 * Returns components in nT (X north, Y east, Z down, H horizontal, F total),
 * D declination and I inclination in degrees (east and down positive), plus
 * `zone` ("ok" | "caution" | "blackout") and `stale` (date outside the model's 5 years).
 */
export function magneticField(lat, lon, altKm, date) {
  const t = decimalYear(date);
  const dt = t - WMM.epoch;
  const latG = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const { latC, r } = geodeticToSpherical(latG, altKm);
  const phiC = toRad(latC);
  const lam = toRad(lon);
  const { P, dP } = legendre(N_MAX, Math.sin(phiC), Math.cos(phiC));

  let Xs = 0, Ys = 0, Zs = 0;
  for (let n = 1; n <= N_MAX; n++) {
    const ar = (A_REF / r) ** (n + 2);
    for (let m = 0; m <= n; m++) {
      const g = CG[n][m] + dt * CGD[n][m];
      const h = CH[n][m] + dt * CHD[n][m];
      const cos = Math.cos(m * lam);
      const sin = Math.sin(m * lam);
      const gc = g * cos + h * sin;
      Xs += ar * gc * dP[n][m];
      Ys += ar * m * (g * sin - h * cos) * P[n][m];
      Zs -= ar * (n + 1) * gc * P[n][m];
    }
  }
  Ys /= Math.cos(phiC);

  // Rotate from geocentric to geodetic frame.
  const psi = phiC - toRad(latG);
  const X = Xs * Math.cos(psi) - Zs * Math.sin(psi);
  const Y = Ys;
  const Z = Xs * Math.sin(psi) + Zs * Math.cos(psi);
  const H = Math.hypot(X, Y);
  const F = Math.hypot(H, Z);
  const D = toDeg(Math.atan2(Y, X));
  const I = toDeg(Math.atan2(Z, H));
  const zone = H < BLACKOUT_NT ? "blackout" : H < CAUTION_NT ? "caution" : "ok";
  const stale = t < WMM.epoch || t >= WMM.epoch + 5;
  return { X, Y, Z, H, F, D, I, zone, stale };
}

/** Declination in degrees, east positive: true heading = magnetic heading + declination. */
export function declination(lat, lon, altKm = 0, date = new Date()) {
  return magneticField(lat, lon, altKm, date).D;
}

/** "7.6° W", "0.3° E" */
export function formatDeclination(d) {
  return `${Math.abs(d).toFixed(1)}° ${d < 0 ? "W" : "E"}`;
}
