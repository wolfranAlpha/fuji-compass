import {
  FUJI, angleDiff, bearingDeg, cardinal,
  createAngleSmoother, distanceKm, formatDistance, headingFromEvent, normalize,
} from "./fuji-math.js";
import { formatDeclination, magneticField } from "./magnetic.js";
import { judgeVisibility, maxSightKm, needsRefresh, roundPosition, samplePoints } from "./visibility.js";
import { fetchSky } from "./weather.js";
import {
  TEST_POSITION_KEY, TEST_SKIES, TEST_SKY_KEY, parseTestPosition, saveTestParams,
} from "./test-cities.js";

const FACING_ENTER = 5; // degrees: Fuji wakes up
const FACING_EXIT = 8;  // degrees: Fuji goes back to sleep (hysteresis, no flicker)
const NO_COMPASS_AFTER_MS = 2500;
const SKY_RETRY_MS = 2 * 60 * 1000; // after a failed weather request
const SKY_STORE = "fuji-sky";

const $ = (id) => document.getElementById(id);
const els = {
  start: $("start"), compass: $("compass"), error: $("error"),
  dial: $("dial"), pointer: $("pointer"), distance: $("distance"),
  bearing: $("bearing"), hint: $("hint"), errorMsg: $("error-msg"),
  sky: $("sky"), testBadge: $("test-badge"),
};

const state = {
  position: null,      // { lat, lon }
  bearing: null,       // true bearing to Fuji
  heading: null,       // smoothed true heading of the phone, or null without compass
  hasCompass: false,
  facing: false,
  compassTimedOut: false,
  orientationDenied: false,
  geoWatch: null,
  altM: 0,             // GPS altitude in metres, 0 when the phone doesn't give one
  magnetic: null,      // { key, D, zone, stale } World Magnetic Model result for here and today
  sky: loadSky(),      // { key, at, sky } last weather result, or null
  skyBusy: false,
  skyFailedAt: 0,
};

const smooth = createAngleSmoother(0.25);

// Test override (see test-cities.js): a fake position and, optionally, a forced sky.
const store = (() => { try { return window.localStorage; } catch { return null; } })();
if (store) saveTestParams(location.search, store);
const test = {
  position: store ? parseTestPosition(store.getItem(TEST_POSITION_KEY)) : null,
  sky: store ? TEST_SKIES[store.getItem(TEST_SKY_KEY)] || null : null,
};

function show(screen) {
  for (const s of [els.start, els.compass, els.error]) s.classList.toggle("active", s === screen);
}

function screenAngle() {
  if (screen.orientation && typeof screen.orientation.angle === "number") return screen.orientation.angle;
  if (typeof window.orientation === "number") return window.orientation;
  return 0;
}

// ---------- sensors ----------

async function askOrientationPermission() {
  // iOS 13+: must be called from a user gesture.
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === "function") {
    try {
      return (await DOE.requestPermission()) === "granted";
    } catch {
      return false;
    }
  }
  return true;
}

function onOrientation(e) {
  const magnetic = headingFromEvent(e, screenAngle());
  if (magnetic === null) return;
  state.hasCompass = true;
  const decl = state.magnetic ? state.magnetic.D : 0;
  state.heading = smooth(normalize(magnetic + decl));
  scheduleRender();
}

function startOrientation() {
  // Android Chrome fires deviceorientationabsolute; iOS fires deviceorientation with webkitCompassHeading.
  if ("ondeviceorientationabsolute" in window) {
    window.addEventListener("deviceorientationabsolute", onOrientation);
  } else {
    window.addEventListener("deviceorientation", onOrientation);
  }
}

function startGeolocation() {
  if (!("geolocation" in navigator)) {
    showError("This browser has no location support.");
    return;
  }
  if (state.geoWatch !== null) navigator.geolocation.clearWatch(state.geoWatch);
  state.geoWatch = navigator.geolocation.watchPosition(
    (pos) => onPosition(pos.coords.latitude, pos.coords.longitude, pos.coords.altitude),
    (err) => {
      const msg = err.code === 1
        ? "Location permission was denied. Allow it in your browser settings, then try again."
        : "Couldn't get a GPS fix. Step outside or wait a moment, then try again.";
      if (!state.position) showError(msg);
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
  );
}

function onPosition(lat, lon, altM) {
  state.position = { lat, lon };
  if (Number.isFinite(altM)) state.altM = altM;
  state.bearing = bearingDeg(lat, lon, FUJI.lat, FUJI.lon);
  state.km = distanceKm(lat, lon, FUJI.lat, FUJI.lon);
  updateMagnetic();
  show(els.compass);
  scheduleRender();
  refreshSky();
}

/**
 * Declination from the World Magnetic Model, recomputed when you move to another ~11 km
 * cell or the day changes (it drifts a few hundredths of a degree a year), not per sensor event.
 */
function updateMagnetic() {
  const now = new Date();
  const key = `${skyKey(state.position)},${now.toISOString().slice(0, 10)}`;
  if (state.magnetic && state.magnetic.key === key) return;
  const { lat, lon } = state.position;
  const f = magneticField(lat, lon, state.altM / 1000, now);
  state.magnetic = { key, D: f.D, zone: f.zone, stale: f.stale };
}

/** Compass usable here? Not in the WMM blackout zone around the magnetic poles. */
function compassUsable() {
  return state.hasCompass && !(state.magnetic && state.magnetic.zone === "blackout");
}

function showError(msg) {
  els.errorMsg.textContent = msg;
  show(els.error);
}

// ---------- sky check ----------

function loadSky() {
  try {
    const v = JSON.parse(localStorage.getItem(SKY_STORE));
    return v && typeof v.key === "string" && typeof v.at === "number" && v.sky ? v : null;
  } catch {
    return null;
  }
}

function skyKey(pos) {
  const r = roundPosition(pos.lat, pos.lon);
  return `${r.lat},${r.lon}`;
}

/** Re-checks the weather when you've moved to another ~11 km cell or the last check is 20+ min old. */
async function refreshSky() {
  if (!state.position || state.skyBusy || test.sky) return;
  if (state.km > maxSightKm(state.altM)) return; // out of sight range: nothing to ask
  const key = skyKey(state.position);
  const now = Date.now();
  if (!needsRefresh(state.sky, key, now)) return;
  if (now - state.skyFailedAt < SKY_RETRY_MS) return;

  state.skyBusy = true;
  const { lat, lon } = state.position;
  const sky = await fetchSky(samplePoints(lat, lon));
  state.skyBusy = false;
  if (!sky) {
    state.skyFailedAt = Date.now();
    return;
  }
  state.sky = { key, at: Date.now(), sky };
  try { localStorage.setItem(SKY_STORE, JSON.stringify(state.sky)); } catch {}
  scheduleRender();
}

/** The weather result for where you are now, or null if it's for elsewhere or stale. */
function currentSky() {
  if (test.sky) return test.sky;
  if (!state.sky || !state.position) return null;
  const fresh = !needsRefresh(state.sky, skyKey(state.position), Date.now());
  return fresh ? state.sky.sky : null;
}

function renderSky() {
  const v = judgeVisibility({ km: state.km, altM: state.altM, sky: currentSky() });
  els.sky.hidden = !v;
  els.sky.textContent = v ? `${v.icon} ${v.text}` : "";
  const look = v ? v.look : null;
  els.compass.classList.toggle("cloudy", look === "cloud");
  els.compass.classList.toggle("sunny", look === "sun");
  els.compass.classList.toggle("shades", look === "shades");
}

// ---------- render ----------

let frame = 0;
function scheduleRender() {
  if (!frame) frame = requestAnimationFrame(render);
}

function render() {
  frame = 0;
  if (state.bearing === null) return;

  const usable = compassUsable();
  const heading = usable ? state.heading : 0; // no compass: north up
  const rel = normalize(state.bearing - heading);

  els.dial.style.transform = `rotate(${-heading}deg)`;
  els.pointer.style.transform = `rotate(${rel}deg)`;
  els.pointer.style.setProperty("--upright", `${-rel}deg`);

  els.distance.textContent = `${formatDistance(state.km)} to Fuji-san`;
  els.bearing.textContent = `${cardinal(state.bearing)} ${Math.round(state.bearing)}°${magneticNote()}`;
  renderSky();

  if (!usable) {
    setFacing(false);
    const fromNorth = `Fuji is ${Math.round(state.bearing)}° from north.`;
    if (state.hasCompass) els.hint.textContent = `Too close to the magnetic pole for a compass. ${fromNorth}`;
    else if (!state.compassTimedOut) els.hint.textContent = "Hold your phone flat…";
    else if (state.orientationDenied) els.hint.textContent = `Compass access was denied. ${fromNorth}`;
    else els.hint.textContent = `No compass here. ${fromNorth}`;
    return;
  }

  const off = Math.abs(angleDiff(state.bearing, heading));
  setFacing(state.facing ? off < FACING_EXIT : off < FACING_ENTER);
  if (state.km < 0.3) {
    els.hint.textContent = "You're on Fuji-san! Look down!";
  } else if (state.facing) {
    els.hint.textContent = "That way! Fuji-san is right in front of you";
  } else {
    const side = angleDiff(state.bearing, heading) > 0 ? "right" : "left";
    els.hint.textContent = `Turn ${side} ${Math.round(off)}°`;
  }
}

/** " · compass corrected 7.6° W", with a warning near the magnetic poles or when the model is out of date. */
function magneticNote() {
  const m = state.magnetic;
  if (!m || !state.hasCompass || m.zone === "blackout") return "";
  let note = ` · compass corrected ${formatDeclination(m.D)}`;
  if (m.zone === "caution") note += " (shaky near the magnetic pole)";
  else if (m.stale) note += " (magnetic model out of date)";
  return note;
}

function setFacing(facing) {
  if (facing === state.facing) return;
  state.facing = facing;
  els.compass.classList.toggle("happy", facing);
  if (facing && navigator.vibrate) navigator.vibrate([60, 40, 60]);
}

// ---------- start ----------

async function start() {
  // Listen even if the permission call says no: some browsers answer "denied"
  // and still deliver events, and a granted iOS prompt can resolve late.
  state.orientationDenied = !(await askOrientationPermission());
  startOrientation();
  if (test.position) {
    const { lat, lon, altM, name } = test.position;
    els.testBadge.textContent = `Test: ${name}${store.getItem(TEST_SKY_KEY) ? `, ${store.getItem(TEST_SKY_KEY)} sky` : ""}`;
    els.testBadge.hidden = false;
    onPosition(lat, lon, altM);
  } else {
    startGeolocation();
  }
  setTimeout(() => { state.compassTimedOut = true; scheduleRender(); }, NO_COMPASS_AFTER_MS);
  // GPS only reports when you move, so also re-check the sky on a timer and when the app comes back.
  setInterval(() => { refreshSky(); scheduleRender(); }, 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") { refreshSky(); scheduleRender(); }
  });
}

$("start-btn").addEventListener("click", start);
$("retry-btn").addEventListener("click", () => { show(els.start); });

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
