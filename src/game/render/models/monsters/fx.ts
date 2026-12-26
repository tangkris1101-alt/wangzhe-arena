/**
 * Lightweight instanced particle helper used by monster auras, embers, frost
 * shards and crystal motes. One draw call per swarm, zero per-frame allocation.
 */
import * as THREE from 'three';

export class Swarm {
  readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, name = 'swarm') {
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.name = name;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, this.dummy.matrix);
  }

  /** Set instance i to a full TRS transform. */
  set(i: number, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0): void {
    const d = this.dummy;
    d.position.set(x, y, z);
    d.rotation.set(rx, ry, rz);
    d.scale.set(sx, sy, sz);
    d.updateMatrix();
    this.mesh.setMatrixAt(i, d.matrix);
  }

  /** Commit instance matrices after a frame of updates. */
  commit(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Hide all instances. */
  hideAll(count: number): void {
    this.dummy.position.set(0, 0, 0);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A small diamond-ish glow mote geometry shared by swarms. */
export function moteGeo(radius = 0.07): THREE.BufferGeometry {
  return new THREE.OctahedronGeometry(radius, 0);
}

/** A small shard geometry for orbiting crystal / ice fragments. */
export function shardGeo(radius = 0.09, height = 0.32): THREE.BufferGeometry {
  return new THREE.ConeGeometry(radius, height, 4, 1);
}
