// Weather for the sky check, from Open-Meteo (free, no key). Only rounded positions are sent.

const API = "https://api.open-meteo.com/v1/forecast";
const TIMEOUT_MS = 8000;

/** URL for current conditions at several points in one request. */
export function skyUrl(points) {
  const q = new URLSearchParams({
    latitude: points.map((p) => p.lat).join(","),
    longitude: points.map((p) => p.lon).join(","),
    current: "cloud_cover_low,cloud_cover_mid,visibility,is_day",
  });
  return `${API}?${q}`;
}

/** Open-Meteo reply for [you, midpoint, summit] -> the sky shape judgeVisibility() reads. */
export function parseSky(json) {
  if (!Array.isArray(json) || json.length !== 3) return null;
  const cur = json.map((r) => r && r.current);
  if (cur.some((c) => !c)) return null;
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const [you, mid, top] = cur;
  const sky = {
    isDay: you.is_day === 1,
    visibilityM: num(you.visibility),
    summitVisibilityM: num(top.visibility),
    clouds: [
      { low: num(you.cloud_cover_low), mid: num(you.cloud_cover_mid) },
      { low: num(mid.cloud_cover_low), mid: num(mid.cloud_cover_mid) },
      { mid: num(top.cloud_cover_mid) },
    ],
  };
  const values = [sky.visibilityM, sky.summitVisibilityM,
    ...sky.clouds.flatMap((c) => Object.values(c))];
  return values.includes(null) ? null : sky;
}

/** Fetches the sky at the given points. Resolves to null on any failure; never throws. */
export async function fetchSky(points) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(skyUrl(points), { signal: ctrl.signal });
    if (!res.ok) return null;
    return parseSky(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
