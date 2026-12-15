import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TEST_CITIES, TEST_POSITION_KEY, TEST_SKIES, TEST_SKY_KEY, parseTestPosition, saveTestParams,
} from "../test-cities.js";
import { parseSky } from "../weather.js";
import { judgeVisibility } from "../visibility.js";

const memStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test("ten test cities, valid coordinates, unique names", () => {
  assert.equal(TEST_CITIES.length, 10);
  assert.equal(new Set(TEST_CITIES.map((c) => c.name.toLowerCase())).size, 10);
  for (const c of TEST_CITIES) assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180, c.name);
});

test("parse a test position: city name or lat,lon[,alt]", () => {
  assert.equal(parseTestPosition("london").name, "London");
  assert.deepEqual(parseTestPosition(" 35.0, 138.5 "), { name: "35, 138.5", lat: 35, lon: 138.5, altM: 0 });
  assert.equal(parseTestPosition("35,138,900").altM, 900);
  for (const bad of [null, "", "Atlantis", "91,0", "0,181", "1,2,3,4", "a,b"]) {
    assert.equal(parseTestPosition(bad), null, String(bad));
  }
});

test("forced skies give the verdict they're named after", () => {
  const expect = { clear: "likely", maybe: "maybe", cloudy: "cloudy", capped: "capped", hazy: "hazy", dark: "dark" };
  for (const [name, sky] of Object.entries(TEST_SKIES)) {
    assert.equal(judgeVisibility({ km: 100, sky }).level, expect[name], name);
  }
});

test("URL params save and clear the override", () => {
  const s = memStore();
  saveTestParams("?test=Sydney&sky=cloudy", s);
  assert.equal(s.getItem(TEST_POSITION_KEY), "Sydney");
  assert.equal(s.getItem(TEST_SKY_KEY), "cloudy");
  saveTestParams("?test=Tokyo", s);
  assert.equal(s.getItem(TEST_SKY_KEY), null); // no sky given: real weather
  saveTestParams("", s);
  assert.equal(s.getItem(TEST_POSITION_KEY), "Tokyo"); // no param: untouched
  saveTestParams("?test=off", s);
  assert.equal(s.getItem(TEST_POSITION_KEY), null);
});
