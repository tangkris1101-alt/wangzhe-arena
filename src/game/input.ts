/**
 * Keyboard + mouse input for the action-MOBA control scheme:
 *   WASD / arrows  — move
 *   mouse          — aim
 *   left button    — basic attack (hold to keep attacking)
 *   right button   — move to point / attack enemy under cursor
 *   Q E R F        — four hero skills (slots 0-3)
 *   1 2 3 4        — aliases for skills
 *   hold skill key — show aim preview; release casts; right-click cancels
 *   G              — request gather ping at the cursor
 *   B              — recall
 *   P              — shop
 *   Tab            — scoreboard
 *   Esc            — pause / close
 *   Space          — center camera
 *   Ctrl + skill   — level up that skill (when auto-level is off)
 */

export const SKILL_KEYS = ['KeyQ', 'KeyE', 'KeyR', 'KeyF'] as const;
export const SKILL_ALIASES: readonly (readonly string[])[] = [
  ['KeyQ', 'Digit1'],
  ['KeyE', 'Digit2'],
  ['KeyR', 'Digit3'],
  ['KeyF', 'Digit4'],
];

export interface MouseState {
  x: number;
  y: number;
  ndcX: number;
  ndcY: number;
  left: boolean;
  right: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private released = new Set<string>();
  private mousePressed = new Set<number>();
  private mouse: MouseState = { x: 0, y: 0, ndcX: 0, ndcY: 0, left: false, right: false };
  private wheel = 0;
  private canvas: HTMLCanvasElement | null = null;
  private enabled = true;
  private bound = false;
  onGesture: (() => void) | null = null;

  private onKeyDown = (e: KeyboardEvent): void => {
    this.onGesture?.();
    if (!this.enabled) return;
    if (e.repeat) {
      if (this.isGameKey(e.code) && this.enabled) e.preventDefault();
      return;
    }
    this.keys.add(e.code);
    this.pressed.add(e.code);
    if (this.enabled && this.isGameKey(e.code)) e.preventDefault();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (this.keys.has(e.code)) this.released.add(e.code);
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent): void => {
    this.updateMouse(e);
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.onGesture?.();
    if (!this.enabled) return;
    this.updateMouse(e);
    // Only clicks on the game canvas are combat/move inputs. Clicks on HUD
    // buttons must never fire a basic attack or move order.
    if (this.canvas && e.target !== this.canvas) return;
    if (e.button === 0) this.mouse.left = true;
    if (e.button === 2) this.mouse.right = true;
    this.mousePressed.add(e.button);
    if (this.enabled && this.canvas && e.target === this.canvas) e.preventDefault();
  };

  private onMouseUp = (e: MouseEvent): void => {
    this.updateMouse(e);
    if (e.button === 0) this.mouse.left = false;
    if (e.button === 2) this.mouse.right = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.enabled) return;
    this.wheel += e.deltaY;
    e.preventDefault();
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.pressed.clear();
    this.released.clear();
    this.mouse.left = false;
    this.mouse.right = false;
    this.mousePressed.clear();
  };

  private isGameKey(code: string): boolean {
    return (
      code === 'Tab' ||
      code === 'Space' ||
      code === 'Escape' ||
      code.startsWith('Arrow') ||
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'KeyQ' ||
      code === 'KeyE' ||
      code === 'KeyR' ||
      code === 'KeyF' ||
      code === 'KeyB' ||
      code === 'KeyP' ||
      code === 'KeyG' ||
      code === 'Digit1' ||
      code === 'Digit2' ||
      code === 'Digit3' ||
      code === 'Digit4'
    );
  }

  private updateMouse(e: MouseEvent): void {
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;
    if (this.canvas) {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        this.mouse.ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      }
    }
  }

  attach(canvas: HTMLCanvasElement): void {
    this.detach();
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    this.bound = true;
  }

  detach(): void {
    if (!this.bound) return;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('blur', this.onBlur);
    this.canvas?.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas = null;
    this.bound = false;
    this.onBlur();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.pressed.clear();
      this.released.clear();
      this.mouse.left = false;
      this.mouse.right = false;
      this.mousePressed.clear();
      this.wheel = 0;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** Edge-triggered key press; consumes the press. */
  consumeKey(code: string): boolean {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  consumeSkillSlot(): number | null {
    for (let slot = 0; slot < SKILL_ALIASES.length; slot++) {
      for (const code of SKILL_ALIASES[slot]) {
        if (this.pressed.has(code)) {
          this.pressed.delete(code);
          return slot;
        }
      }
    }
    return null;
  }

  /** Edge-triggered skill keydown (slot 0-3), alias-aware. */
  consumeSkillPress(): number | null {
    return this.consumeFrom(this.pressed);
  }

  /** Edge-triggered skill keyup (slot 0-3), alias-aware. */
  consumeSkillRelease(): number | null {
    return this.consumeFrom(this.released);
  }

  /** True while any key/alias bound to the skill slot is held down. */
  isSkillDown(slot: number): boolean {
    const codes = SKILL_ALIASES[slot];
    if (!codes) return false;
    for (const code of codes) if (this.keys.has(code)) return true;
    return false;
  }

  private consumeFrom(set: Set<string>): number | null {
    for (let slot = 0; slot < SKILL_ALIASES.length; slot++) {
      for (const code of SKILL_ALIASES[slot]) {
        if (set.has(code)) {
          set.delete(code);
          return slot;
        }
      }
    }
    return null;
  }

  isCtrlDown(): boolean {
    return this.keys.has('ControlLeft') || this.keys.has('ControlRight');
  }

  consumeMousePressed(button: number): boolean {
    if (this.mousePressed.has(button)) {
      this.mousePressed.delete(button);
      return true;
    }
    return false;
  }

  isMouseDown(button: number): boolean {
    return button === 0 ? this.mouse.left : button === 2 ? this.mouse.right : false;
  }

  getMouse(): MouseState {
    return this.mouse;
  }

  getMoveVector(): { x: number; z: number } {
    let x = 0;
    let z = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    const len = Math.hypot(x, z);
    if (len > 0) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  consumeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  endFrame(): void {
    this.pressed.clear();
    this.mousePressed.clear();
    this.released.clear();
  }
}
