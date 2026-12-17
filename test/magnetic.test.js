import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  dateFromDecimalYear, decimalYear, declination, formatDeclination, legendre, magneticField,
} from "../magnetic.js";
import { WMM } from "../wmm2025.js";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const at = (t) => dateFromDecimalYear(t);

// NOAA's official WMM2025 test values (fixtures/WMM2025_TEST_VALUES.txt, from ncei.noaa.gov).
const rows = readFileSync(new URL("./fixtures/WMM2025_TEST_VALUES.txt", import.meta.url), "utf8")
  .split("\n").filter((l) => l.trim() && !l.startsWith("#"))
  .map((l) => l.trim().split(/\s+/).map(Number));

test("fixture has the 12 official test points", () => {
  assert.equal(rows.length, 12);
});

for (const [t, alt, lat, lon, X, Y, Z, H, F, I, D] of rows) {
  test(`WMM2025 official test value ${t} ${alt} km ${lat},${lon}`, () => {
    const f = magneticField(lat, lon, alt, at(t));
    // The file prints 0.1 nT and 0.01 deg, so allow rounding plus a hair.
    for (const [k, got, want] of [["X", f.X, X], ["Y", f.Y, Y], ["Z", f.Z, Z], ["H", f.H, H], ["F", f.F, F]]) {
      near(got, want, 0.1, k);
    }
    near(f.I, I, 0.01, "I");
    near(f.D, D, 0.01, "D");
  });
}

test("coefficients: 90 rows of degree 1..12, each (n, m) once, dipole g10 about -29,350 nT", () => {
  assert.equal(WMM.model, "WMM-2025");
  assert.equal(WMM.epoch, 2025);
  assert.equal(WMM.coeffs.length, 90);
  const seen = new Set();
  for (const [n, m] of WMM.coeffs) {
    assert.ok(n >= 1 && n <= 12 && m >= 0 && m <= n, `${n},${m}`);
    seen.add(`${n},${m}`);
  }
  assert.equal(seen.size, 90);
  near(WMM.coeffs[0][2], -29351.8, 0.01, "g10");
});

test("legendre: low degrees match closed forms, derivative matches finite difference", () => {
  const th = 0.7;
  const { P, dP } = legendre(12, Math.cos(th), Math.sin(th));
  near(P[1][0], Math.cos(th), 1e-12, "P10");
  near(P[1][1], Math.sin(th), 1e-12, "P11");
  near(P[2][0], (3 * Math.cos(th) ** 2 - 1) / 2, 1e-12, "P20");
  near(P[2][1], Math.sqrt(3) * Math.cos(th) * Math.sin(th), 1e-12, "P21");
  near(P[2][2], (Math.sqrt(3) / 2) * Math.sin(th) ** 2, 1e-12, "P22");
  const h = 1e-6;
  const up = legendre(12, Math.cos(th + h), Math.sin(th + h)).P;
  const dn = legendre(12, Math.cos(th - h), Math.sin(th - h)).P;
  for (const [n, m] of [[3, 1], [7, 4], [12, 0], [12, 12]]) {
    near(dP[n][m], (up[n][m] - dn[n][m]) / (2 * h), 1e-6, `dP${n}${m}`);
  }
});

test("decimalYear round trips and handles leap years", () => {
  assert.equal(decimalYear(new Date(Date.UTC(2025, 0, 1))), 2025);
  near(decimalYear(new Date(Date.UTC(2028, 6, 2))), 2028.5, 0.002, "mid 2028 (leap)");
  near(decimalYear(at(2027.5)), 2027.5, 1e-9, "round trip");
});

test("poles and the date line give finite, continuous values", () => {
  const d = at(2026);
  for (const lat of [90, -90, 89.9999, -89.9999]) {
    const f = magneticField(lat, 45, 0, d);
    assert.ok([f.X, f.Y, f.Z, f.D].every(Number.isFinite), `lat ${lat}`);
  }
  near(declination(21.3, 180, 0, d), declination(21.3, -180, 0, d), 1e-9, "±180");
  // Small steps never jump by more than a fraction of a degree (away from the magnetic poles).
  for (let lon = -180; lon < 180; lon += 1) {
    const a = declination(35, lon, 0, d);
    const b = declination(35, lon + 0.1, 0, d);
    assert.ok(Math.abs(a - b) < 0.2, `jump at lon ${lon}: ${a} -> ${b}`);
  }
});

test("zones: blackout near the north magnetic pole, ok in Tokyo", () => {
  const d = at(2026);
  assert.equal(magneticField(86, 140, 0, d).zone, "blackout");
  assert.equal(magneticField(35.68, 139.77, 0, d).zone, "ok");
});

test("stale outside 2025.0 .. 2030.0", () => {
  assert.equal(magneticField(35, 139, 0, at(2024.9)).stale, true);
  assert.equal(magneticField(35, 139, 0, at(2026.9)).stale, false);
  assert.equal(magneticField(35, 139, 0, at(2030.1)).stale, true);
});

test("Japan and Korea agree with the old rough fit (within 1 degree)", () => {
  const d = at(2026.9);
  near(declination(26.21, 127.68, 0, d), -5, 1, "Naha");
  near(declination(35.68, 139.77, 0, d), -7.6, 1, "Tokyo");
  near(declination(37.57, 126.98, 0, d), -8.9, 1, "Seoul");
  near(declination(43.06, 141.35, 0, d), -9.5, 1, "Sapporo");
});

test("formatDeclination", () => {
  assert.equal(formatDeclination(-7.64), "7.6° W");
  assert.equal(formatDeclination(12.96), "13.0° E");
});
