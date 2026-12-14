# Fuji Compass

A small, cute web app that points you toward Mount Fuji using your phone's GPS and compass.

**Live:** https://wolfranalpha.github.io/fuji-compass/

## How to use

1. Open the link on your phone and tap **Find Fuji-san**.
2. Allow location, and on iPhone also allow motion and orientation.
3. Hold the phone flat and turn until little Fuji reaches the notch at the top. He wakes up, smiles and the phone buzzes.

Add it to your home screen (Share > Add to Home Screen) to open it like an app. After the first visit it also works offline; GPS needs no internet.

## How it works

- **Target:** Fuji summit, 35.3606 N, 138.7274 E.
- **Distance and direction:** haversine distance and initial great-circle bearing from your GPS position (`fuji-math.js`).
- **Heading:** iPhone `webkitCompassHeading` (after `DeviceOrientationEvent.requestPermission()` from the button tap); Android `deviceorientationabsolute`, heading = 360 - alpha. Both corrected for screen rotation and smoothed by averaging unit vectors, so the 359/0 crossover doesn't spin the dial.
- **Magnetic north:** phone compasses read magnetic north. A rough correction is applied in Japan and Korea (about 7 to 9 degrees west, by latitude). Elsewhere no correction is applied.
- **Facing Fuji:** within 5 degrees (and back to sleep past 8, so it doesn't flicker).
- **No compass** (desktop, or permission denied): the dial shows north up and the bearing in degrees.

Plain HTML, CSS and JS. No build step, no dependencies, no data leaves the device.

## Files

| File | What |
|---|---|
| `index.html` | Screens and the Fuji SVG |
| `style.css` | Look and animations |
| `app.js` | Sensors, state and rendering |
| `fuji-math.js` | Pure math: distance, bearing, declination, smoothing |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline and home-screen install |
| `test/` | Unit tests for the math |

## Development

```sh
npm test                  # unit tests (Node 18+)
python3 -m http.server    # then open http://localhost:8000
```

Phone sensors need HTTPS, so test on a real phone through GitHub Pages (or any HTTPS tunnel). Hosted on GitHub Pages from `main`, root folder.

## v2 ideas

Left out of v1 on purpose:

- **"Fuji is probably visible" hint:** combine distance (visible from roughly 100 to 200 km on clear days) with a cloud-cover forecast for the line of sight.
- **Full magnetic model:** replace the rough Japan/Korea correction with the World Magnetic Model, so the compass is accurate anywhere.
- **Other mountains and landmarks:** pick a target (Tokyo Skytree, a hotel, home).
- **Camera view:** a "point the camera" mode that overlays Fuji's direction on the live view.
