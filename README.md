# Fuji Compass

A small, cute web app that points you toward Mount Fuji using your phone's GPS and compass.

**Live:** https://wolfranalpha.github.io/fuji-compass/

## How to use

1. Open the link on your phone and tap **Find Fuji-san**.
2. Allow location, and on iPhone also allow motion and orientation.
3. Hold the phone flat and turn until little Fuji reaches the notch at the top. He wakes up, smiles and the phone buzzes.
4. Under the compass, a chip says whether Fuji is probably visible right now. Little Fuji dresses for it: a sun rises behind him when he should be clearly visible, he wears a cloud hat when it's cloudy, and sunglasses when it's too dark.

Add it to your home screen (Share > Add to Home Screen) to open it like an app. After the first visit it also works offline; GPS needs no internet.

## How it works

- **Target:** Fuji summit, 35.3606 N, 138.7274 E.
- **Distance and direction:** haversine distance and initial great-circle bearing from your GPS position (`fuji-math.js`).
- **Heading:** iPhone `webkitCompassHeading` (after `DeviceOrientationEvent.requestPermission()` from the button tap); Android `deviceorientationabsolute`, heading = 360 - alpha. Both corrected for screen rotation and smoothed by averaging unit vectors, so the 359/0 crossover doesn't spin the dial.
- **Magnetic north:** phone compasses read magnetic north, so the app adds the local magnetic declination from the [World Magnetic Model](https://www.ncei.noaa.gov/products/world-magnetic-model) (WMM2025, valid 2025 to 2030) to get true north, anywhere on Earth (`magnetic.js`). The coefficients are built in, so it works offline. It's recomputed when you move about 11 km or the day changes, and shown under the distance ("compass corrected 7.9° W"). Near the magnetic poles, where a compass is unreliable, it says so; in the blackout zone right next to them (horizontal field under 2,000 nT) the dial goes north-up like a phone with no compass.
- **Facing Fuji:** within 5 degrees (and back to sleep past 8, so it doesn't flicker).
- **No compass** (desktop, or permission denied): the dial shows north up and the bearing in degrees.

### Can I see Fuji right now?

- **Range:** Fuji (3,776 m) can be over the horizon up to `3.86 × (√3776 + √your altitude)` km, about 237 km from sea level. Farther than that: "Too far to see from here", and no weather request is made.
- **Weather:** within range, one request to [Open-Meteo](https://open-meteo.com) (free, no key) gets current low and mid cloud cover at three points: you, halfway, and the summit, plus visibility and day or night.
- **Verdict** (`visibility.js`), in order: night → too dark; fog at the summit (visibility under 1 km) → head in the clouds; visibility under min(distance, 20 km) → too hazy; then the cloudiest point along the way: over 70% hiding in clouds, 30 to 70% maybe, under 30% probably visible. It's always "probably": hills and buildings in the way aren't known.
- **When:** re-checked when you move to another ~11 km grid cell, or after 20 minutes. The last result is kept on the phone, so reopening the app in the same place doesn't ask again. Offline or on error the chip just stays hidden; the compass never waits for it.

### Privacy

Your position stays on the phone, except for the sky check: your position **rounded to 0.1° (about 11 km)** is sent to Open-Meteo, and only when you're within sight range of Fuji. Nothing else is sent.

Plain HTML, CSS and JS. No build step, no dependencies.

## Files

| File | What |
|---|---|
| `index.html` | Screens and the Fuji SVG |
| `style.css` | Look and animations |
| `app.js` | Sensors, state and rendering |
| `fuji-math.js` | Pure math: distance, bearing, smoothing |
| `magnetic.js` | World Magnetic Model: declination and field anywhere, any date |
| `wmm2025.js` | WMM2025 coefficients, generated from NOAA's `WMM.COF` by `tools/cof-to-js.mjs` |
| `visibility.js` | Pure logic for the sky check: sight range, rounding, refresh rule, verdict |
| `weather.js` | Open-Meteo request and reply parsing |
| `test-cities.js` | Test override: ten cities and forced skies, read from localStorage |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline and home-screen install |
| `test/` | Unit tests (the magnetic model against NOAA's official test values in `test/fixtures/`), and `cities.e2e.cjs`, a browser check from the ten test cities |

## Development

```sh
npm test                    # unit tests (Node 18+)
python3 -m http.server      # then open http://localhost:8000
node test/cities.e2e.cjs    # browser check from the 10 test cities (needs Playwright and the server above)
```

The magnetic model expires at the end of 2029. When NOAA publishes WMM2030, download its `WMM.COF`, run `node tools/cof-to-js.mjs WMM.COF > wmm2030.js`, point `magnetic.js` at it, replace the test values in `test/fixtures/`, and bump the cache name in `sw.js`. Until then the app keeps working and says "magnetic model out of date" next to the correction.

Phone sensors need HTTPS, so test on a real phone through GitHub Pages (or any HTTPS tunnel). Hosted on GitHub Pages from `main`, root folder.

### Pretend to be somewhere else

The app reads a test position from `localStorage`, so you can try any city without travelling. A red "Test" badge shows while it's on, and GPS isn't used.

| How | What |
|---|---|
| `?test=London` | Use a test city (any case) or `lat,lon` / `lat,lon,altM`. Saved, so it stays on. |
| `?test=Tokyo&sky=cloudy` | Also force the sky: `clear`, `maybe`, `cloudy`, `capped`, `hazy` or `dark`. Without `sky`, real weather is used. |
| `?test=off` | Back to GPS and real weather. |
| Console | `localStorage.setItem("fuji-test-position", "Sydney")`, `localStorage.setItem("fuji-test-sky", "dark")` |

Test cities: Kawaguchiko (16 km, at Fuji's foot), Tokyo (101 km), Osaka (303 km, just past sight range), Seoul (about 9° W declination), Sydney (southern hemisphere), Honolulu (across the date line), New York (over the pole), London, Cape Town, Buenos Aires (near Fuji's antipode).

## v2 ideas

Left out of v1 on purpose:

- **Best time today:** use the hourly forecast to say when Fuji is most likely to show.
- **Hills in the way:** check the line of sight against elevation data.
- **Other mountains and landmarks:** pick a target (Tokyo Skytree, a hotel, home).
- **Camera view:** a "point the camera" mode that overlays Fuji's direction on the live view.
