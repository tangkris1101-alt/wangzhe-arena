import * as THREE from 'three';
import type { Vec2 } from '../sim/types';
import { clamp } from '../sim/math';

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export interface ViewBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Isometric follow camera. The camera sits south of the focus point looking
 * north, so +X is screen-right and -Z is screen-up. This matches the map's
 * minimap orientation (blue base bottom-left, red base top-right).
 */
export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  readonly target = new THREE.Vector3();
  zoom = 1;
  minZoom = 0.72;
  maxZoom = 1.38;
  private desired = new THREE.Vector3();
  private width = 1;
  private height = 1;
  private shakeTime = 0;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private tmp = new THREE.Vector3();
  private lookAhead = new THREE.Vector2();
  private baseOffset = new THREE.Vector3(0, 50, 43);
  private lookHeight = 0.8;

  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 500);
    this.camera.position.set(0, 50, 43);
    this.camera.lookAt(0, 0.8, 0);
  }

  setViewport(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  snapTo(pos: Vec2): void {
    this.target.set(pos.x, 0, pos.z);
    this.desired.copy(this.target);
    this.applyCamera(0);
  }

  zoomBy(delta: number): void {
    this.zoom = clamp(this.zoom + delta, this.minZoom, this.maxZoom);
  }

  update(dt: number, focus: Vec2, shake = 0, mouseNdc?: { x: number; y: number }): void {
    const lookX = mouseNdc ? clamp(mouseNdc.x, -1, 1) * 2.2 : 0;
    const lookZ = mouseNdc ? clamp(mouseNdc.y, -1, 1) * 1.6 : 0;
    this.lookAhead.x += (lookX - this.lookAhead.x) * Math.min(1, dt * 3.5);
    this.lookAhead.y += (lookZ - this.lookAhead.y) * Math.min(1, dt * 3.5);
    this.desired.set(
      clamp(focus.x + this.lookAhead.x, -68, 68),
      0,
      clamp(focus.z + this.lookAhead.y, -68, 68),
    );
    const smooth = 1 - Math.exp(-dt * 7.5);
    this.target.lerp(this.desired, smooth);
    this.shakeTime += dt;
    this.applyCamera(shake);
  }

  private applyCamera(shake: number): void {
    const offset = this.tmp.copy(this.baseOffset).multiplyScalar(this.zoom);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    if (shake > 0.001) {
      const t = this.shakeTime;
      sx = Math.sin(t * 53.1) * shake * 0.55 + Math.sin(t * 31.7) * shake * 0.3;
      sy = Math.sin(t * 47.3 + 1.2) * shake * 0.35;
      sz = Math.cos(t * 41.9) * shake * 0.45;
    }
    this.camera.position.set(this.target.x + offset.x + sx, offset.y + sy, this.target.z + offset.z + sz);
    this.camera.lookAt(this.target.x + sx * 0.35, this.lookHeight, this.target.z + sz * 0.35);
    this.camera.updateMatrixWorld();
  }

  worldToScreen(pos: Vec2, y = 1.2): ScreenPoint {
    this.tmp.set(pos.x, y, pos.z).project(this.camera);
    const x = (this.tmp.x * 0.5 + 0.5) * this.width;
    const yPx = (-this.tmp.y * 0.5 + 0.5) * this.height;
    return { x, y: yPx, visible: this.tmp.z > -1 && this.tmp.z < 1 };
  }

  screenToWorld(screenX: number, screenY: number, planeY = 0): Vec2 {
    const ndc = new THREE.Vector2((screenX / this.width) * 2 - 1, -(screenY / this.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    this.groundPlane.constant = -planeY;
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return { x: hit.x, z: hit.z };
    }
    return { x: this.target.x, z: this.target.z };
  }

  getViewBounds(): ViewBounds {
    const distance = this.baseOffset.length() * this.zoom;
    const halfHeight = Math.tan((this.camera.fov * Math.PI) / 360) * distance;
    const halfWidth = halfHeight * this.camera.aspect;
    return {
      minX: this.target.x - halfWidth * 0.92,
      maxX: this.target.x + halfWidth * 0.92,
      minZ: this.target.z - halfHeight * 0.92,
      maxZ: this.target.z + halfHeight * 0.92,
    };
  }

  getViewInfo(): { target: Vec2; zoom: number; width: number; height: number } {
    return { target: { x: this.target.x, z: this.target.z }, zoom: this.zoom, width: this.width, height: this.height };
  }
}
