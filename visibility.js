// Pure logic for "can I see Fuji right now?". No DOM, no network: unit tested in Node.

import { FUJI } from "./fuji-math.js";

export const FUJI_HEIGHT_M = 3776;
export const ROUND_DEG = 0.1;            // position sent to the weather service: ~11 km grid
export const REFRESH_MS = 20 * 60 * 1000; // re-check the sky at most every 20 minutes in one place

/**
 * Farthest distance (km) Fuji's summit can be over the horizon, with standard
 * refraction: 3.86 * (sqrt(h1) + sqrt(h2)), heights in metres. ~237 km from sea level.
 */
export function maxSightKm(observerAltM = 0) {
  const h = Number.isFinite(observerAltM) && observerAltM > 0 ? observerAltM : 0;
  return 3.86 * (Math.sqrt(FUJI_HEIGHT_M) + Math.sqrt(h));
}

const round = (d) => Math.round(d / ROUND_DEG) * ROUND_DEG;
const fix = (d) => Number(d.toFixed(2));

/** Position rounded to the ~11 km grid; also the cache key for the sky check. */
export function roundPosition(lat, lon) {
  return { lat: fix(round(lat)), lon: fix(round(lon)) };
}

/** Where to ask about the weather: you (rounded), halfway, and the summit. */
export function samplePoints(lat, lon) {
  const you = roundPosition(lat, lon);
  const mid = { lat: fix((you.lat + FUJI.lat) / 2), lon: fix((you.lon + FUJI.lon) / 2) };
  return [you, mid, { lat: FUJI.lat, lon: FUJI.lon }];
}

/** True when the sky should be checked again: moved to another grid cell, or the result is old. */
export function needsRefresh(last, key, now) {
  if (!last) return true;
  if (last.key !== key) return true;
  return now - last.at >= REFRESH_MS;
}

// look: what little Fuji wears on the dial. "cloud" hat, "sun" behind him, "shades" in the dark, or none.
const LEVELS = {
  far:     { icon: "🔭", text: "Too far to see from here", look: null },
  dark:    { icon: "🌙", text: "Too dark to see Fuji now", look: "shades" },
  capped:  { icon: "☁️", text: "Fuji has its head in the clouds", look: "cloud" },
  hazy:    { icon: "🌫️", text: "Too hazy to see Fuji", look: null },
  cloudy:  { icon: "☁️", text: "Fuji is hiding in clouds", look: "cloud" },
  maybe:   { icon: "⛅", text: "Maybe visible, some clouds", look: null },
  likely:  { icon: "☀️", text: "Fuji is probably visible!", look: "sun" },
};

/**
 * Verdict from distance and the weather at [you, midpoint, summit].
 * sky: null (not checked) or { isDay, visibilityM, clouds: [{low, mid}, {low, mid}, {mid}], summitVisibilityM }
 * Returns { level, icon, text, look } or null when there's nothing to say yet.
 */
export function judgeVisibility({ km, altM = 0, sky }) {
  const out = (level) => ({ level, ...LEVELS[level] });
  if (km > maxSightKm(altM)) return out("far");
  if (!sky) return null;
  if (!sky.isDay) return out("dark");
  // The summit grid cell is ~3.7 km up: its "low cloud" is below the peak, so use fog at the summit.
  if (sky.summitVisibilityM < 1000) return out("capped");
  // Model visibility rarely exceeds a few tens of km, so only call real haze.
  if (sky.visibilityM < Math.min(km, 20) * 1000) return out("hazy");
  const [you, mid, top] = sky.clouds;
  const worst = Math.max(you.low, you.mid, mid.low, mid.mid, top.mid);
  if (worst > 70) return out("cloudy");
  if (worst >= 30) return out("maybe");
  return out("likely");
}
