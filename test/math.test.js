import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FUJI, angleDiff, approxDeclination, bearingDeg, cardinal,
  createAngleSmoother, distanceKm, formatDistance, headingFromEvent, normalize,
} from "../fuji-math.js";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("normalize and angleDiff wrap correctly", () => {
  assert.equal(normalize(-10), 350);
  assert.equal(normalize(720), 0);
  assert.equal(angleDiff(10, 350), 20);
  assert.equal(angleDiff(350, 10), -20);
  assert.equal(angleDiff(180, 0), 180);
});

test("distance and bearing from Tokyo Station", () => {
  const [lat, lon] = [35.6812, 139.7671];
  near(distanceKm(lat, lon, FUJI.lat, FUJI.lon), 100, 5, "km");
  near(bearingDeg(lat, lon, FUJI.lat, FUJI.lon), 249, 3, "bearing WSW");
});

test("distance and bearing from Seoul City Hall", () => {
  const [lat, lon] = [37.5663, 126.9779];
  near(distanceKm(lat, lon, FUJI.lat, FUJI.lon), 1070, 40, "km");
  near(bearingDeg(lat, lon, FUJI.lat, FUJI.lon), 100, 2, "bearing E");
});

test("from Kawaguchiko Fuji is south", () => {
  near(bearingDeg(35.5, 138.76, FUJI.lat, FUJI.lon), 190, 10, "bearing S");
});

test("cardinal names", () => {
  assert.equal(cardinal(0), "N");
  assert.equal(cardinal(359), "N");
  assert.equal(cardinal(107), "ESE");
  assert.equal(cardinal(249), "WSW");
});

test("formatDistance", () => {
  assert.equal(formatDistance(0.25), "250 m");
  assert.equal(formatDistance(8.43), "8.4 km");
  assert.equal(formatDistance(1152.4), "1,152 km");
});

test("declination: Japan/Korea west, elsewhere 0", () => {
  near(approxDeclination(35.68, 139.77), -7.8, 0.6, "Tokyo");
  near(approxDeclination(37.57, 126.98), -8.4, 0.8, "Seoul");
  assert.equal(approxDeclination(32.08, 34.78), 0); // Tel Aviv: outside the region
});

test("smoother does not swing through 180 at the 359/0 seam", () => {
  const s = createAngleSmoother(0.5);
  s(355);
  const out = s(5);
  assert.ok(out > 355 || out < 5, `got ${out}`);
});

test("headingFromEvent: iOS, Android, unusable", () => {
  assert.equal(headingFromEvent({ webkitCompassHeading: 90 }), 90);
  assert.equal(headingFromEvent({ webkitCompassHeading: 90 }, 90), 180);
  assert.equal(headingFromEvent({ absolute: true, alpha: 90 }), 270);
  assert.equal(headingFromEvent({ absolute: false, alpha: 90 }), null);
});
