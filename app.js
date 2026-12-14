import {
  FUJI, angleDiff, approxDeclination, bearingDeg, cardinal,
  createAngleSmoother, distanceKm, formatDistance, headingFromEvent, normalize,
} from "./fuji-math.js";

const FACING_ENTER = 5; // degrees: Fuji wakes up
const FACING_EXIT = 8;  // degrees: Fuji goes back to sleep (hysteresis, no flicker)
const NO_COMPASS_AFTER_MS = 2500;

const $ = (id) => document.getElementById(id);
const els = {
  start: $("start"), compass: $("compass"), error: $("error"),
  dial: $("dial"), pointer: $("pointer"), distance: $("distance"),
  bearing: $("bearing"), hint: $("hint"), errorMsg: $("error-msg"),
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
};

const smooth = createAngleSmoother(0.25);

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
  const decl = state.position ? approxDeclination(state.position.lat, state.position.lon) : 0;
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
    (pos) => {
      const { latitude: lat, longitude: lon } = pos.coords;
      state.position = { lat, lon };
      state.bearing = bearingDeg(lat, lon, FUJI.lat, FUJI.lon);
      state.km = distanceKm(lat, lon, FUJI.lat, FUJI.lon);
      show(els.compass);
      scheduleRender();
    },
    (err) => {
      const msg = err.code === 1
        ? "Location permission was denied. Allow it in your browser settings, then try again."
        : "Couldn't get a GPS fix. Step outside or wait a moment, then try again.";
      if (!state.position) showError(msg);
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
  );
}

function showError(msg) {
  els.errorMsg.textContent = msg;
  show(els.error);
}

// ---------- render ----------

let frame = 0;
function scheduleRender() {
  if (!frame) frame = requestAnimationFrame(render);
}

function render() {
  frame = 0;
  if (state.bearing === null) return;

  const heading = state.hasCompass ? state.heading : 0; // no compass: north up
  const rel = normalize(state.bearing - heading);

  els.dial.style.transform = `rotate(${-heading}deg)`;
  els.pointer.style.transform = `rotate(${rel}deg)`;
  els.pointer.style.setProperty("--upright", `${-rel}deg`);

  els.distance.textContent = `${formatDistance(state.km)} to Fuji-san`;
  els.bearing.textContent = `${cardinal(state.bearing)} ${Math.round(state.bearing)}°`;

  if (!state.hasCompass) {
    setFacing(false);
    const fromNorth = `Fuji is ${Math.round(state.bearing)}° from north.`;
    if (!state.compassTimedOut) els.hint.textContent = "Hold your phone flat…";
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
  startGeolocation();
  setTimeout(() => { state.compassTimedOut = true; scheduleRender(); }, NO_COMPASS_AFTER_MS);
}

$("start-btn").addEventListener("click", start);
$("retry-btn").addEventListener("click", () => { show(els.start); });

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
