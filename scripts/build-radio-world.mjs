// Builds public/radio/world.json (globe outlines) from Natural Earth 1:50m, which is public domain.
// Run: node scripts/build-radio-world.mjs   (Node >= 22.18, because it imports a .ts file)
import { mkdir, writeFile } from 'node:fs/promises';
import { encodeLine, simplify } from '../src/features/radio/lib/globe/world.ts';

const SOURCE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/';
const OUT = new URL('../public/radio/world.json', import.meta.url);
const SCALE = 100; // 0.01 degree, about 1 km
const TOLERANCE = 0.01;

async function features(name) {
  const response = await fetch(`${SOURCE}${name}.geojson`);
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return (await response.json()).features;
}

/** Every ring or line of a feature as a flat list of [lon, lat] lines. */
function lines({ geometry: { type, coordinates } }) {
  if (type === 'LineString') return [coordinates];
  if (type === 'MultiLineString' || type === 'Polygon') return coordinates;
  if (type === 'MultiPolygon') return coordinates.flat();
  throw new Error(`Unexpected geometry ${type}`);
}

const encode = (list, tolerance, minNumbers) =>
  list.map((line) => encodeLine(simplify(line, tolerance), SCALE)).filter((data) => data.length >= minNumbers);

const [land, borders, countries] = await Promise.all(
  ['ne_50m_land', 'ne_50m_admin_0_boundary_lines_land', 'ne_50m_admin_0_countries'].map(features)
);
const hungary = countries.find((f) => f.properties.ADM0_A3 === 'HUN');
if (!hungary) throw new Error('Hungary is missing from the source data');

const world = {
  scale: SCALE,
  land: encode(land.flatMap(lines), TOLERANCE, 8), // a closed ring needs 4 points
  borders: encode(borders.flatMap(lines), TOLERANCE, 4),
  home: encode(lines(hungary), 0, 8)
};

const json = JSON.stringify(world);
await mkdir(new URL('.', OUT), { recursive: true });
await writeFile(OUT, json);
const points = (list) => list.reduce((sum, data) => sum + data.length / 2, 0);
console.log(`world.json ${(json.length / 1024).toFixed(0)} KB: land ${points(world.land)}, borders ${points(world.borders)}, home ${points(world.home)} points`);
