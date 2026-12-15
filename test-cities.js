// Test override: pretend to be somewhere else, read from localStorage (or ?test= / ?sky= in the URL).
//   localStorage.setItem("fuji-test-position", "London")        // a city below, or "lat,lon" / "lat,lon,altM"
//   localStorage.setItem("fuji-test-sky", "cloudy")             // optional: a sky below instead of real weather
//   ?test=London&sky=cloudy saves both; ?test=off clears both.

export const TEST_POSITION_KEY = "fuji-test-position";
export const TEST_SKY_KEY = "fuji-test-sky";

// Ten places: four in Japan and Korea around the edge of sight range, six far away on every continent.
export const TEST_CITIES = [
  { name: "Kawaguchiko", lat: 35.4986, lon: 138.7689, altM: 830 }, // at Fuji's foot, ~16 km
  { name: "Tokyo",       lat: 35.6812, lon: 139.7671, altM: 40 },  // ~100 km, classic view
  { name: "Osaka",       lat: 34.6937, lon: 135.5023, altM: 10 },  // ~300 km, just past sight range
  { name: "Seoul",       lat: 37.5665, lon: 126.9780, altM: 40 },  // ~1,150 km, compass correction region
  { name: "Sydney",      lat: -33.8688, lon: 151.2093, altM: 20 }, // southern hemisphere
  { name: "Honolulu",    lat: 21.3069, lon: -157.8583, altM: 10 }, // across the date line
  { name: "New York",    lat: 40.7128, lon: -74.0060, altM: 10 },  // over the pole, heading nearly north
  { name: "London",      lat: 51.5074, lon: -0.1278, altM: 20 },
  { name: "Cape Town",   lat: -33.9249, lon: 18.4241, altM: 20 },
  { name: "Buenos Aires", lat: -34.6037, lon: -58.3816, altM: 25 }, // near Fuji's antipode
];

// Sky results to force, in the shape parseSky() returns.
const sky = (over) => ({
  isDay: true, visibilityM: 40000, summitVisibilityM: 30000,
  clouds: [{ low: 5, mid: 0 }, { low: 5, mid: 0 }, { mid: 0 }], ...over,
});
export const TEST_SKIES = {
  clear: sky({}),
  maybe: sky({ clouds: [{ low: 40, mid: 10 }, { low: 20, mid: 0 }, { mid: 0 }] }),
  cloudy: sky({ clouds: [{ low: 90, mid: 80 }, { low: 85, mid: 60 }, { mid: 30 }] }),
  capped: sky({ summitVisibilityM: 100 }),
  hazy: sky({ visibilityM: 5000 }),
  dark: sky({ isDay: false }),
};

/** "London" (any case) or "lat,lon" / "lat,lon,altM" -> { name, lat, lon, altM }, else null. */
export function parseTestPosition(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  const city = TEST_CITIES.find((c) => c.name.toLowerCase() === v.toLowerCase());
  if (city) return { ...city };
  const nums = v.split(",").map((s) => Number(s.trim()));
  if (nums.length < 2 || nums.length > 3 || nums.some((n) => !Number.isFinite(n))) return null;
  const [lat, lon, altM = 0] = nums;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { name: `${lat}, ${lon}`, lat, lon, altM };
}

/** Applies ?test= and ?sky= from the URL to localStorage. */
export function saveTestParams(search, storage) {
  const q = new URLSearchParams(search);
  const test = q.get("test");
  if (test === null) return;
  if (test === "off") {
    storage.removeItem(TEST_POSITION_KEY);
    storage.removeItem(TEST_SKY_KEY);
    return;
  }
  storage.setItem(TEST_POSITION_KEY, test);
  const s = q.get("sky");
  if (s) storage.setItem(TEST_SKY_KEY, s);
  else storage.removeItem(TEST_SKY_KEY);
}
