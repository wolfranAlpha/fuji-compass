import { test } from "node:test";
import assert from "node:assert/strict";
import { FUJI, distanceKm } from "../fuji-math.js";
import {
  REFRESH_MS, judgeVisibility, maxSightKm, needsRefresh, roundPosition, samplePoints,
} from "../visibility.js";
import { parseSky, skyUrl } from "../weather.js";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const clearSky = () => ({
  isDay: true, visibilityM: 40000, summitVisibilityM: 30000,
  clouds: [{ low: 5, mid: 0 }, { low: 10, mid: 5 }, { mid: 0 }],
});

test("sight range: ~237 km from sea level, farther from up high", () => {
  near(maxSightKm(0), 237, 1, "sea level");
  near(maxSightKm(null), 237, 1, "no altitude");
  near(maxSightKm(-20), 237, 1, "negative altitude");
  assert.ok(maxSightKm(1000) > 350, "from a 1000 m hill");
});

test("rounding to the ~11 km grid", () => {
  assert.deepEqual(roundPosition(35.6812, 139.7671), { lat: 35.7, lon: 139.8 });
  assert.deepEqual(roundPosition(-33.86, 151.21), { lat: -33.9, lon: 151.2 });
});

test("sample points: rounded you, midpoint, exact summit", () => {
  const [you, mid, top] = samplePoints(35.6812, 139.7671);
  assert.deepEqual(you, { lat: 35.7, lon: 139.8 });
  near(mid.lat, (35.7 + FUJI.lat) / 2, 0.01, "mid lat");
  near(mid.lon, (139.8 + FUJI.lon) / 2, 0.01, "mid lon");
  assert.deepEqual(top, { lat: FUJI.lat, lon: FUJI.lon });
});

test("refresh when moved to another cell or after 20 minutes", () => {
  const last = { key: "35.7,139.8", at: 1_000_000 };
  assert.equal(needsRefresh(null, "35.7,139.8", 0), true);
  assert.equal(needsRefresh(last, "35.7,139.8", last.at + REFRESH_MS - 1), false);
  assert.equal(needsRefresh(last, "35.7,139.8", last.at + REFRESH_MS), true);
  assert.equal(needsRefresh(last, "35.6,139.8", last.at + 1), true);
  assert.equal(REFRESH_MS, 20 * 60 * 1000);
});

test("verdicts", () => {
  const km = distanceKm(35.6812, 139.7671, FUJI.lat, FUJI.lon); // Tokyo, ~100 km
  const level = (sky, extra = {}) => judgeVisibility({ km, sky, ...extra })?.level;

  assert.equal(judgeVisibility({ km: 1070, sky: null }).level, "far"); // Seoul, no fetch needed
  assert.equal(judgeVisibility({ km: 300, altM: 1200, sky: clearSky() }).level, "likely");
  assert.equal(level(null), undefined); // in range, not checked yet: say nothing
  assert.equal(level(clearSky()), "likely");
  assert.equal(level({ ...clearSky(), isDay: false }), "dark");
  assert.equal(level({ ...clearSky(), summitVisibilityM: 100 }), "capped");
  assert.equal(level({ ...clearSky(), visibilityM: 8000 }), "hazy");
  assert.equal(level({ ...clearSky(), visibilityM: 24000 }), "likely"); // model cap isn't haze
  const withCloud = (i, c) => { const s = clearSky(); s.clouds[i] = { ...s.clouds[i], ...c }; return s; };
  assert.equal(level(withCloud(1, { low: 50 })), "maybe");
  assert.equal(level(withCloud(0, { mid: 90 })), "cloudy");
  assert.equal(level(withCloud(2, { mid: 80 })), "cloudy");
  const look = (sky) => judgeVisibility({ km, sky }).look;
  assert.equal(look(withCloud(0, { mid: 90 })), "cloud");
  assert.equal(look({ ...clearSky(), summitVisibilityM: 100 }), "cloud");
  assert.equal(look(clearSky()), "sun");
  assert.equal(look({ ...clearSky(), isDay: false }), "shades");
  assert.equal(look(withCloud(1, { low: 50 })), null);
  assert.equal(look({ ...clearSky(), visibilityM: 8000 }), null);
  assert.equal(judgeVisibility({ km: 1070, sky: null }).look, null);
});

test("weather URL asks for three points at once", () => {
  const url = new URL(skyUrl(samplePoints(35.6812, 139.7671)));
  assert.equal(url.hostname, "api.open-meteo.com");
  assert.equal(url.searchParams.get("latitude").split(",").length, 3);
  assert.match(url.searchParams.get("latitude"), /^35\.7,/); // rounded, not exact
  assert.match(url.searchParams.get("current"), /visibility/);
});

test("parse a weather reply, reject broken ones", () => {
  const cur = (low, mid, vis, day = 1) =>
    ({ current: { cloud_cover_low: low, cloud_cover_mid: mid, visibility: vis, is_day: day } });
  const sky = parseSky([cur(10, 21, 46660), cur(21, 0, 34320), cur(53, 0, 100)]);
  assert.deepEqual(sky, {
    isDay: true, visibilityM: 46660, summitVisibilityM: 100,
    clouds: [{ low: 10, mid: 21 }, { low: 21, mid: 0 }, { mid: 0 }],
  });
  assert.equal(parseSky(null), null);
  assert.equal(parseSky({ error: true }), null);
  assert.equal(parseSky([cur(1, 1, 1), cur(1, 1, 1)]), null);
  assert.equal(parseSky([cur(1, null, 1), cur(1, 1, 1), cur(1, 1, 1)]), null);
});
