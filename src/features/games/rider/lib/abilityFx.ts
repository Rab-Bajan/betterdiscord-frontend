// What the super abilities look like: a ring running out from the hooves, sparks and the fire trail.
import * as THREE from 'three';
import { createSparks } from './weapons';
import { disposeTree } from './world/geometry';

const RING_SECONDS = 0.6;
const FLAMES = ['#fff1b8', '#ffb02e', '#ff5a1f'].map((c) => new THREE.Color(c).multiplyScalar(1.6)); // bright enough to bloom
const Z = new THREE.Vector3(0, 0, 1), STILL = new THREE.Vector3();

export function createAbilityFx(scene: THREE.Scene) {
  const root = new THREE.Group();
  root.name = 'rider-abilities';
  scene.add(root);
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), mat);
  ring.visible = false;
  root.add(ring);
  const sparks = createSparks(root);
  let t = 0, radius = 0, detail = 1;

  const flame = (at: THREE.Vector3, spread: number, size: number, vel: THREE.Vector3): void => {
    sparks.add({
      p: new THREE.Vector3().randomDirection().multiplyScalar(spread).setY(0.2).add(at), v: vel.clone().setY(vel.y + 2 + Math.random() * 2.5),
      color: FLAMES[Math.floor(Math.random() * FLAMES.length)]!, size, life: 0.4 + Math.random() * 0.3, fall: 0, drag: 0,
    });
  };

  return {
    /** A ring growing to `size` m on the surface whose normal is `up`. */
    burst(feet: THREE.Vector3, up: THREE.Vector3, size: number, color: string): void {
      t = 0;
      radius = size;
      mat.color.set(color).multiplyScalar(1.5);
      ring.position.copy(feet).addScaledVector(up, 0.25); // over the kerbs
      ring.quaternion.setFromUnitVectors(Z, up);
      ring.scale.setScalar(0.01);
      ring.visible = true;
      for (let i = 0; i < 90 * detail; i++) {
        const v = new THREE.Vector3().randomDirection().projectOnPlane(up).normalize().multiplyScalar(size * (1 + Math.random())).addScaledVector(up, 1 + Math.random() * 4);
        sparks.add({ p: ring.position.clone(), v, color: mat.color, size: 0.35, life: 0.5 + Math.random() * 0.4, fall: 6, drag: 2 });
      }
    },
    /** The trail, and flames around the hooves at `feet` that travel along at `vel`: the trail itself is behind the rider's back. */
    burn(dt: number, fires: readonly { readonly pos: THREE.Vector3 }[], hooves: { feet: THREE.Vector3; vel: THREE.Vector3 } | null): void {
      for (const { pos } of fires) if (Math.random() < 22 * dt * detail) flame(pos, 1.1, 1.1, STILL);
      if (hooves) for (let i = 0; i < 120 * dt * detail; i++) flame(hooves.feet, 2.2, 0.6, hooves.vel);
    },
    update(dt: number): void {
      if (ring.visible) {
        t += dt / RING_SECONDS;
        ring.scale.setScalar(radius * (1 - (1 - Math.min(t, 1)) ** 2) + 0.01);
        mat.opacity = Math.max(0, 1 - t);
        ring.visible = t < 1;
      }
      sparks.update(dt);
    },
    setDetail(high: boolean): void { detail = high ? 1 : 0.35; },
    dispose(): void { disposeTree(root); sparks.dispose(); },
  };
}
