const { chromium } = require('playwright');
const fs = require('fs');
// Plays the app from ten cities through the localStorage test override, checks distance and bearing
// against the WGS84 ellipsoid (GeographicLib), every forced sky, and saves screenshots.
//   node test/cities.e2e.cjs [base URL] [screenshot dir]
// Needs Playwright. Default base: http://localhost:8000/ (python3 -m http.server).
const [,, base = 'http://localhost:8000/', S = 'test-screens'] = process.argv;
fs.mkdirSync(S + '/cities', { recursive: true });
// Fuji-bound distance (km) and initial bearing from each city, from GeographicLib on WGS84.
const expected = {
  "Kawaguchiko": { km: 15.8, bearing: 193.8 },
  "Tokyo": { km: 100.8, bearing: 249.6 },
  "Osaka": { km: 303.5, bearing: 75.0 },
  "Seoul": { km: 1080.4, bearing: 99.5 },
  "Sydney": { km: 7773.2, bearing: 349.1 },
  "Honolulu": { km: 6304.7, bearing: 299.1 },
  "New York": { km: 10942.6, bearing: 333.6 },
  "London": { km: 9580.1, bearing: 32.5 },
  "Cape Town": { km: 14635.2, bearing: 70.6 },
  "Buenos Aires": { km: 18463.8, bearing: 277.9 },
};
const runs = [
  ...Object.keys(expected).map((c) => ({ city: c })),
  ...['clear', 'maybe', 'cloudy', 'capped', 'hazy', 'dark'].map((sky) => ({ city: 'Tokyo', sky })),
  { city: 'Kawaguchiko', sky: 'cloudy' },
  { city: '35.0,138.5,0', label: 'custom lat,lon' },
];
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  for (const r of runs) {
    // No geolocation permission granted: proves the override doesn't touch GPS.
    const ctx = await b.newContext({ viewport: { width: 390, height: 760 }, serviceWorkers: 'block' });
    let weather = 0;
    await ctx.route('**/api.open-meteo.com/**', (rt) => { weather++;
      const c = { current: { cloud_cover_low: 10, cloud_cover_mid: 10, visibility: 40000, is_day: 1 } };
      rt.fulfill({ json: [c, c, c] }); });
    await ctx.addInitScript(([city, sky]) => {
      localStorage.setItem('fuji-test-position', city);
      if (sky) localStorage.setItem('fuji-test-sky', sky); else localStorage.removeItem('fuji-test-sky');
    }, [r.city, r.sky]);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(base); await p.click('#start-btn'); await p.waitForTimeout(800);
    const t = async (id) => (await p.textContent(id)).trim();
    const dist = await t('#distance'), brg = await t('#bearing'), sky = await t('#sky'), badge = await t('#test-badge');
    const look = await p.evaluate(() => ['cloudy', 'sunny', 'shades']
      .filter((c) => document.getElementById('compass').classList.contains(c)).join('+') || '-');
    const name = r.city + (r.sky ? `+${r.sky}` : '');
    await p.screenshot({ path: `${S}/cities/${name.replace(/[^\w+]/g, '_')}.png` });
    let check = '';
    const e = expected[r.city];
    if (e && !r.sky) {
      const km = Number(dist.replace(/[^\d.]/g, '')) * (dist.includes(' m ') ? 0.001 : 1);
      const deg = Number(brg.match(/(\d+)°/)[1]);
      const dKm = Math.abs(km - e.km) / e.km * 100, roundingOk = Math.abs(km - e.km) <= 0.5;
      const dDeg = Math.abs(((deg - e.bearing + 540) % 360) - 180);
      const ok = (dKm < 0.6 || roundingOk) && dDeg < 1.5;
      if (!ok) bad++;
      check = `${ok ? 'OK ' : 'BAD'} vs ellipsoid: ${e.km.toFixed(0)} km ${e.bearing.toFixed(1)}° (off ${dKm.toFixed(2)}%, ${dDeg.toFixed(1)}°)`;
    }
    const wantLook = { clear: 'sunny', cloudy: 'cloudy', capped: 'cloudy', dark: 'shades' }[r.sky] || (r.sky ? '-' : null);
    if (wantLook && look !== wantLook) { bad++; check += ` BAD look, want ${wantLook}`; }
    if (errs.length) { bad++; check += ' ERRORS: ' + errs.join('; '); }
    console.log(`${name.padEnd(20)} | ${dist.padEnd(24)} | ${brg.padEnd(9)} | ${sky.padEnd(34)} | look:${look.padEnd(6)} | weather req:${weather} | ${badge} | ${check}`);
    await ctx.close();
  }
  await b.close();
  console.log(bad ? `${bad} problem(s)` : 'all good');
  process.exitCode = bad ? 1 : 0;
})();
