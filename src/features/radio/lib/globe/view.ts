// Camera model shared by picking and the shaders: a pinhole camera above (lat, lon), looking at the globe centre, north up.
import { RAD, clamp, dot, latLonToVec, type Vec3 } from './geo';

export const MIN_ZOOM = 0.75;
export const MAX_ZOOM = 60;
export const MAX_LAT = 85;

const TAN_HALF_FOV = Math.tan(15 * RAD);
/** Globe radius at zoom 1 as a fraction of the shorter container side. */
const BASE_RADIUS = 0.4;

export interface View {
  width: number;
  height: number;
  /** Unit vector from the globe centre towards the camera. */
  center: Vec3;
  right: Vec3;
  up: Vec3;
  /** Camera distance from the globe centre; the globe radius is 1. */
  distance: number;
  /** Focal length in CSS px. */
  focal: number;
}

export function createView(lat: number, lon: number, zoom: number, width: number, height: number): View {
  const focal = height / 2 / TAN_HALF_FOV;
  const baseAltitude = Math.hypot(focal / (BASE_RADIUS * Math.min(width, height)), 1) - 1;
  const sinLat = Math.sin(lat * RAD);
  const sinLon = Math.sin(lon * RAD);
  const cosLon = Math.cos(lon * RAD);
  return {
    width,
    height,
    center: latLonToVec(lat, lon),
    right: [cosLon, 0, -sinLon],
    up: [-sinLat * sinLon, Math.cos(lat * RAD), -sinLat * cosLon],
    distance: 1 + baseAltitude / clamp(zoom, MIN_ZOOM, MAX_ZOOM),
    focal
  };
}

/** Container px of a surface point, or null when it is on the far side. */
export function project(view: View, p: Vec3): { x: number; y: number } | null {
  const facing = dot(p, view.center);
  if (facing * view.distance <= 1) return null;
  const scale = view.focal / (view.distance - facing);
  return { x: view.width / 2 + dot(p, view.right) * scale, y: view.height / 2 - dot(p, view.up) * scale };
}

/** Degrees of surface under one CSS px at the centre of the view. */
export const degreesPerPixel = (view: View) => (view.distance - 1) / view.focal / RAD;

/** Index of the visible dot nearest to (x, y) within `radius` px, or -1. `positions` is a flat xyz array. */
export function pickNearest(positions: Float32Array, view: View, x: number, y: number, radius: number): number {
  let best = -1;
  let bestSquared = radius * radius;
  for (let i = 0; i < positions.length; i += 3) {
    const screen = project(view, [positions[i]!, positions[i + 1]!, positions[i + 2]!]);
    if (!screen) continue;
    const squared = (screen.x - x) ** 2 + (screen.y - y) ** 2;
    if (squared <= bestSquared) {
      bestSquared = squared;
      best = i / 3;
    }
  }
  return best;
}

/** How far (in ln zoom) a flight of `angle` radians pulls back midway so that the trip stays readable. */
export function flightDip(angle: number, fromZoom: number, toZoom: number): number {
  const readable = Math.max(1, 1.6 / Math.max(angle, 1e-6));
  return Math.max(0, (Math.log(fromZoom) + Math.log(toZoom)) / 2 - Math.log(readable));
}
