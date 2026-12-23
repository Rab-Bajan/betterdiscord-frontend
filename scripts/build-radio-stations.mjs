// Builds public/radio/stations.json.gz. Run: npm run build:radio (needs network and the `unzip` command).
// UV_THREADPOOL_SIZE in that script matters: DNS lookups run there, and with the default 4 threads a few dead
// hostnames hold up every probe until live stations time out too.
// Sources: Radio Browser (public domain) for stations, GeoNames cities5000 (CC BY 4.0) for town names.
//
// Gzipped here because production serves public/ uncompressed.
// Output: { v: 1, countries: { HU: 'Magyarország' }, places: [[id, name, cc, lat, lon, stations]] }
// station: [id, name, urls, codec, bitrate, tags], trailing empty values cut,
// urls without the "https://" prefix. The reader is src/features/radio/lib/directory.ts.
// Klubrádió is left out on purpose: directory.ts always puts it first in Budapest.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const OUT = path.join(import.meta.dirname, '../public/radio/stations.json.gz');
const MIRRORS = ['de1', 'de2', 'fi1', 'all'];
const GEONAMES = 'https://download.geonames.org/export/dump/cities5000.zip';
const HEADERS = { 'User-Agent': 'generic-radio-client/1.0' };
const BUDAPEST = '3054643';
const MAX_PER_PLACE = 50; // Hungary is not capped
const MAX_URLS = 3;
/** Concurrent probes per pass: failures get calmer second and third tries, as a busy line makes live stations time out. */
const PROBE_PASSES = [150, 60, 60];
const PROBE_TIMEOUT_MS = 8_000;
const PLAYABLE = /^(MP3|AAC\+?|OGG|OPUS)$/i;
const PLAYLIST = /\.(m3u8?|pls|asx|xspf|ram|mpd|html?)($|[?;/])/i;
const KLUBRADIO = /(^|\.)klubradio\.hu(:|\/|$)|^a7\.asurahosting\.com:8160\//i;
const CACHE_BUSTER = /^(ver|nocache|_|t|type|\d+)$/i;

async function radioBrowser(query) {
  let last;
  for (const host of MIRRORS) {
    try {
      const res = await fetch(`https://${host}.api.radio-browser.info/json/stations/search?${query}`, {
        headers: HEADERS, signal: AbortSignal.timeout(120_000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      last = e;
      console.warn(`${host}: ${e.message}`);
    }
  }
  throw last;
}

async function loadCities() {
  const res = await fetch(GEONAMES, { headers: HEADERS, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`GeoNames HTTP ${res.status}`);
  const dir = mkdtempSync(path.join(tmpdir(), 'geonames-'));
  try {
    const zip = path.join(dir, 'cities.zip');
    writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
    const text = execFileSync('unzip', ['-p', zip, 'cities5000.txt'], { maxBuffer: 1 << 28, encoding: 'utf8' });
    return text.split('\n').map((l) => l.split('\t'))
      // PPLX is a city district, PPLH/PPLQ/PPLW no longer exist
      .filter((c) => c.length > 14 && !/^PPL[XHQW]$/.test(c[7]))
      .map((c) => ({ id: c[0], name: c[1], lat: +c[4], lon: +c[5], cc: c[8], pop: +c[14], folded: fold(c[1]) }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const clean = (s) => (s ?? '').replace(/&amp;/g, '&').replace(/[\s\p{C}\uFFFD]+/gu, ' ').trim();

function km(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2
    + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Station URL without "https://", or null when a browser <audio> on an https page cannot play it. */
function streamUrl(s) {
  // url_resolved can hold an expiring session token; the original URL then stays valid for longer.
  const expiring = /[?&][^=]*(tok|sig|sess|expire|sabc)[^=]*=/i.test(s.url_resolved);
  for (const u of expiring ? [s.url, s.url_resolved] : [s.url_resolved, s.url]) {
    if (!URL.canParse(u) || /\s/.test(u) || PLAYLIST.test(u)) continue;
    const { protocol, username, password } = new URL(u);
    if (protocol === 'https:' && !username && !password) return u.slice('https://'.length);
  }
  return null;
}

function urlKey(url) {
  const u = new URL(`https://${url}`);
  for (const k of [...u.searchParams.keys()]) if (CACHE_BUSTER.test(k)) u.searchParams.delete(k);
  return (u.host + u.pathname.replace(/[/;]+$/, '') + u.search).toLowerCase();
}

/** "BDPST ROCK - 320 kbit/s" and "BDPST ROCK", or "Petőfi" and "Petőfi Rádió", are the same station within one town. */
function nameKey(name, town) {
  const full = fold(name).replace(/\b\d+ ?k(bps|bit s|bits)?\b|\b(mp3|aac|ogg|hq|live)\b|^mr\d /g, '');
  const bare = (s) => s.replace(/ +/g, '');
  const short = bare(` ${full} `.replace(` ${fold(town)} `, ' ').replace(/ radio (?!\d)/, ' '));
  return short.length >= 4 ? short : bare(full) || fold(name);
}

/** True when audio bytes really arrive over https. */
async function isLive(url) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: abort.signal });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !res.url.startsWith('https:') || !/^(audio\/|application\/(ogg|octet-stream))/i.test(type) || /mpegurl|scpls/i.test(type)) return false;
    const { value } = await res.body.getReader().read();
    return value?.length > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    abort.abort();
  }
}

/** The stations that play. http-only entries are kept if the same URL works over https. */
async function onlyLive(stations) {
  const live = [];
  // Ids are random, so this order spreads the load of the big stream hosts.
  let queue = [...stations].sort((a, b) => a.stationuuid.localeCompare(b.stationuuid));
  for (const atOnce of PROBE_PASSES) {
    const failed = [];
    await Promise.all(Array.from({ length: atOnce }, async () => {
      for (let s = queue.pop(); s; s = queue.pop()) {
        const url = streamUrl(s);
        if (url) (await isLive(`https://${url}`) ? live : failed).push(s);
      }
    }));
    queue = failed;
    console.log(`Probed ${atOnce} at a time: ${live.length} live, ${failed.length} failed`);
  }
  return live;
}

function createLocator(cities, stations) {
  const byCountry = Map.groupBy(cities, (c) => c.cc);
  const grid = Map.groupBy(cities, (c) => `${Math.floor(c.lat)},${Math.floor(c.lon)}`);
  const budapest = cities.find((c) => c.id === BUDAPEST);
  const shared = Map.groupBy(stations, (s) => `${s.geo_lat},${s.geo_long}`);

  const nearest = (list, lat, lon) => {
    let best, bestScore = Infinity;
    for (const c of list) {
      const dist = km(lat, lon, c.lat, c.lon);
      // A big city reaches further than a village, so suburbs join it.
      const score = dist - Math.min(20, Math.sqrt(c.pop) / 100);
      if (score < bestScore) { bestScore = score; best = { city: c, dist }; }
    }
    return best;
  };
  const around = (lat, lon) => {
    const list = [];
    const span = Math.min(6, Math.ceil(1 / Math.max(0.1, Math.cos((lat * Math.PI) / 180))));
    for (let y = -1; y <= 1; y++) {
      for (let x = -span; x <= span; x++) {
        const cx = ((Math.floor(lon) + x + 540) % 360) - 180;
        list.push(...(grid.get(`${Math.floor(lat) + y},${cx}`) ?? []));
      }
    }
    return list;
  };
  const place = (c) => ({ id: c.id, name: c.name, cc: c.cc, lat: c.lat, lon: c.lon });
  const area = (s, name) => {
    const lat = Math.round(s.geo_lat * 2) / 2, lon = Math.round(s.geo_long * 2) / 2;
    return { id: `${s.countrycode}_${lat}_${lon}`, name, cc: s.countrycode, lat: s.geo_lat, lon: s.geo_long };
  };

  /** The town named in the station name or state ("Best FM - Eger"). */
  const fromName = (s) => {
    const minPop = s.countrycode === 'HU' ? 0 : 100_000;
    const candidates = (byCountry.get(s.countrycode) ?? []).filter((c) => c.pop >= minPop && c.folded.length > 2
      && (s.countrycode === 'HU' || !s.state || km(s.geo_lat, s.geo_long, c.lat, c.lon) < 500));
    for (const text of [s.name, s.state ?? '']) {
      const padded = ` ${fold(text)} `;
      const hit = candidates.filter((c) => padded.includes(` ${c.folded} `))
        .sort((a, b) => b.folded.length - a.folded.length || b.pop - a.pop)[0];
      if (hit) return hit;
    }
    return undefined;
  };

  return (s) => {
    const { geo_lat: lat, geo_long: lon, countrycode: cc } = s;
    const located = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
      && !(Math.abs(lat) < 0.01 && Math.abs(lon) < 0.01);
    const near = located ? around(lat, lon) : [];
    // Many entries sit on the centre point of their country or state, which is not a town.
    const vague = !located || (shared.get(`${lat},${lon}`).length >= 8
      && !near.some((c) => c.pop >= 50_000 && km(lat, lon, c.lat, c.lon) < 4));
    if (vague) {
      const named = fromName(s);
      if (named) return place(named);
      if (cc === 'HU') return place(budapest);
      return located ? area(s, clean(s.state) || 'Országos') : null;
    }
    const own = nearest(near.filter((c) => c.cc === cc), lat, lon);
    if (own && own.dist <= 60) return place(own.city);
    if (cc === 'HU') return place(fromName(s) ?? budapest);
    const inCountry = byCountry.get(cc) ?? [];
    const any = nearest(near, lat, lon);
    const home = nearest(inCountry, lat, lon);
    // In another country, or too far from every town of its own (mostly in the sea). Arctic Canada really is that empty.
    const wrong = !home || (any && any.dist <= 60) || home.dist > (cc === 'CA' ? 1000 : 450);
    if (wrong) {
      // A forgotten minus sign is a common mistake; anything else is dropped.
      for (const [y, x] of [[lat, -lon], [-lat, lon], [-lat, -lon]]) {
        const flipped = nearest(inCountry, y, x);
        if (flipped && flipped.dist <= 60) return place(flipped.city);
      }
      return null;
    }
    return area(s, clean(s.state) || 'Vidék');
  };
}

const [world, hungarian, cities] = await Promise.all([
  radioBrowser('has_geo_info=true&hidebroken=true&is_https=true&order=clickcount&reverse=true&limit=25000'),
  radioBrowser('countrycode=HU&hidebroken=true&limit=5000'),
  loadCities()
]);
const overHttps = (u) => (u ?? '').replace(/^http:/i, 'https:');
const candidates = [
  ...hungarian.filter((s) => !s.hls).map((s) => ({ ...s, url: overHttps(s.url), url_resolved: overHttps(s.url_resolved) })),
  ...world.filter((s) => s.countrycode !== 'HU' && /^[A-Z]{2}$/.test(s.countrycode) && !s.hls && PLAYABLE.test(s.codec))
];
const live = await onlyLive(candidates);
console.log(`${live.length} of ${candidates.length} stations answer with audio over https`);
const input = live.sort((a, b) => b.clickcount - a.clickcount || a.stationuuid.localeCompare(b.stationuuid));
const locate = createLocator(cities, input);

const places = new Map();
const seenUrls = new Set();
const seenIds = new Set();
for (const s of input) {
  const url = streamUrl(s);
  const name = clean(s.name).slice(0, 80);
  if (!url || !name || s.name.includes('\uFFFD') || KLUBRADIO.test(url) || seenUrls.has(urlKey(url))) continue;
  const where = locate(s);
  if (!where) continue;
  seenUrls.add(urlKey(url));

  let p = places.get(where.id);
  if (!p) places.set(where.id, p = { ...where, stations: new Map() });
  const key = nameKey(name, p.name);
  const twin = p.stations.get(key);
  if (twin) {
    if (twin.urls.length < MAX_URLS) twin.urls.push(url);
    continue;
  }
  if (p.cc !== 'HU' && p.stations.size >= MAX_PER_PLACE) continue;
  let id = s.stationuuid.slice(0, 8);
  if (seenIds.has(id)) id = s.stationuuid;
  seenIds.add(id);
  p.stations.set(key, {
    id, name, urls: [url],
    codec: PLAYABLE.test(s.codec) ? s.codec.toUpperCase() : '',
    bitrate: s.bitrate > 0 && s.bitrate <= 1500 ? s.bitrate : 0,
    tags: (s.tags ?? '').split(',').map(clean).filter((t) => t && t.length <= 24).slice(0, 3)
  });
}

const countryName = new Intl.DisplayNames('hu', { type: 'region' });
const round = (n) => Math.round(n * 1000) / 1000;
const list = [...places.values()].sort((a, b) => b.stations.size - a.stations.size || a.id.localeCompare(b.id));
const count = (cc) => list.reduce((n, p) => n + (!cc || p.cc === cc ? p.stations.size : 0), 0);
// A half-dead mirror or no network must not overwrite a good file.
if (count() < 8000 || count('HU') < 80) throw new Error(`Too few stations: ${count()} (HU ${count('HU')})`);

const json = JSON.stringify({
  v: 1,
  countries: Object.fromEntries([...new Set(list.map((p) => p.cc))].sort().map((cc) => [cc, countryName.of(cc)])),
  places: list.map((p) => [p.id, p.name, p.cc, round(p.lat), round(p.lon), [...p.stations.values()].map((s) => {
    const row = [s.id, s.name, s.urls, s.codec, s.bitrate, s.tags];
    while (row.at(-1) === '' || row.at(-1) === 0 || row.at(-1)?.length === 0) row.pop();
    return row;
  })])
});
mkdirSync(path.dirname(OUT), { recursive: true });
const packed = gzipSync(json, { level: 9 });
writeFileSync(OUT, packed);
console.log(`${count()} stations, ${list.length} places, ${count('HU')} Hungarian, ${(packed.length / 1e6).toFixed(2)} MB (${(Buffer.byteLength(json) / 1e6).toFixed(2)} MB unpacked)`);
