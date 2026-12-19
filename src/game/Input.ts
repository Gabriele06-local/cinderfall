import type { WeaponId } from './config';

export interface InputCallbacks {
  onPauseRequest: () => void;
  onDashPressed: () => void;
  onJumpPressed: () => void;
  onReloadPressed: () => void;
  onWeaponSwitch: (target: WeaponId | 'cycle') => void;
  onLockLost: () => void;
}

const KEY_FORWARD = new Set(['KeyW', 'ArrowUp']);
const KEY_BACK = new Set(['KeyS', 'ArrowDown']);
const KEY_LEFT = new Set(['KeyA', 'ArrowLeft']);
const KEY_RIGHT = new Set(['KeyD', 'ArrowRight']);

export class Input {
  readonly touch: boolean;
  enabled = false;
  locked = false;
  firing = false;
  /** Mouse (RMB) aim state. Touch aim is tracked separately so both can coexist. */
  aiming = false;
  private fallbackLook = false;
  private sensitivity = 1;
  private touchAiming = false;
  private aimPointer: number | null = null;

  isAiming(): boolean {
    return this.aiming || this.touchAiming;
  }

  private readonly keys = new Set<string>();
  private lookDX = 0;
  private lookDY = 0;
  private stickX = 0;
  private stickZ = 0;

  // touch pointers
  private stickPointer: number | null = null;
  private lookPointer: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private firePointer: number | null = null;

  private readonly stickZone = document.getElementById('stick-zone')!;
  private readonly stickBase = document.getElementById('stick-base')!;
  private readonly stickKnob = document.getElementById('stick-knob')!;
  private readonly lookZone = document.getElementById('look-zone')!;
  private readonly touchFire = document.getElementById('btn-touch-fire')!;
  private readonly touchDash = document.getElementById('btn-touch-dash')!;
  private readonly touchSwitch = document.getElementById('btn-touch-switch')!;
  private readonly touchAim = document.getElementById('btn-touch-aim')!;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, touch: boolean, private readonly cb: InputCallbacks) {
    this.canvas = canvas;
    this.touch = touch;
    this.bindKeyboard();
    this.bindMouse();
    this.bindZoomGuards();
    this.bindTouch();
  }

  setSensitivity(v: number): void {
    this.sensitivity = Math.max(0.2, Math.min(3, v));
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }

  releaseAll(): void {
    this.keys.clear();
    this.firing = false;
    this.aiming = false;
    this.touchAiming = false;
    this.aimPointer = null;
    this.touchAim.classList.remove('is-pressed');
    this.lookDX = 0;
    this.lookDY = 0;
    this.resetStick();
    this.releaseFire();
    this.lookPointer = null;
  }

  requestPointerLock(): void {
    if (this.touch) return;
    try {
      const res = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        res.catch(() => { this.fallbackLook = true; });
      }
    } catch {
      this.fallbackLook = true;
    }
    // Some embedded browsers / automation contexts never resolve the lock request.
    window.setTimeout(() => {
      if (!this.locked && this.enabled) this.fallbackLook = true;
    }, 450);
  }

  releasePointerLock(): void {
    if (this.touch) return;
    if (document.pointerLockElement === this.canvas) {
      try {
        document.exitPointerLock();
      } catch {
        /* ignore */
      }
    }
    this.locked = false;
  }

  /** Returns normalized movement: x = strafe right, z = forward. */
  getMove(): { x: number; z: number } {
    let kx = 0;
    let kz = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kz += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kz -= 1;
    let x = kx + this.stickX;
    let z = kz + this.stickZ;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  /** Returns accumulated look delta already scaled to radians. */
  consumeLook(): { dx: number; dy: number } {
    const scale = (this.touch ? 0.0054 : 0.0022) * this.sensitivity * (this.isAiming() ? 0.62 : 1);
    const dx = this.lookDX * scale;
    const dy = this.lookDY * scale;
    this.lookDX = 0;
    this.lookDY = 0;
    return { dx, dy };
  }

  /** Test / debug helper. */
  addLookPixels(dx: number, dy: number): void {
    this.lookDX += dx;
    this.lookDY += dy;
  }

  setVirtualStick(x: number, z: number): void {
    this.stickX = Math.max(-1, Math.min(1, x));
    this.stickZ = Math.max(-1, Math.min(1, z));
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.cb.onPauseRequest();
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (!e.repeat) this.cb.onDashPressed();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.cb.onJumpPressed();
        return;
      }
      if (e.code === 'KeyR') {
        if (!e.repeat) this.cb.onReloadPressed();
        return;
      }
      if (e.code === 'Digit1') {
        if (!e.repeat) this.cb.onWeaponSwitch('assault');
        return;
      }
      if (e.code === 'Digit2') {
        if (!e.repeat) this.cb.onWeaponSwitch('shotgun');
        return;
      }
      if (e.code === 'Digit3') {
        if (!e.repeat) this.cb.onWeaponSwitch('sniper');
        return;
      }
      if (e.code === 'KeyQ') {
        if (!e.repeat) this.cb.onWeaponSwitch('cycle');
        return;
      }
      if (KEY_FORWARD.has(e.code) || KEY_BACK.has(e.code) || KEY_LEFT.has(e.code) || KEY_RIGHT.has(e.code)) {
        this.keys.add(e.code);
        if (e.code.startsWith('Arrow')) e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.firing = false;
      this.aiming = false;
      this.resetStick();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.keys.clear();
        this.firing = false;
        this.aiming = false;
        this.resetStick();
      }
    });
  }

  private bindMouse(): void {
    if (this.touch) return;
    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (this.locked) {
        this.fallbackLook = false;
      } else if (wasLocked) {
        this.firing = false;
        this.aiming = false;
        if (this.enabled) {
          this.cb.onLockLost();
        }
      }
    });
    document.addEventListener('pointerlockerror', () => {
      this.fallbackLook = true;
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (!this.locked && !this.fallbackLook) return;
      this.lookDX += e.movementX;
      this.lookDY += e.movementY;
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked && !this.fallbackLook) return;
      if (e.button === 0) {
        this.firing = true;
        e.preventDefault();
      } else if (e.button === 2) {
        this.aiming = true;
        e.preventDefault();
      }
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.firing = false;
      else if (e.button === 2) this.aiming = false;
    });
    document.addEventListener('contextmenu', (e) => {
      if (this.enabled) e.preventDefault();
    });
  }

  /**
   * Blocks accidental browser zoom (double tap/click, pinch, Safari gesture events, multi-touch, wheel)
   * ONLY while gameplay is active (or over game surfaces). Menus keep their native accessibility zoom.
   */
  private bindZoomGuards(): void {
    const shouldBlockGesture = (target: EventTarget | null): boolean => {
      if (this.enabled) return true;
      const el = target as Element | null;
      return !!el && typeof el.closest === 'function' && !!el.closest('#game-canvas, #hud, #touch-controls');
    };
    const blockZoomGesture = (e: Event) => {
      if (e.cancelable && shouldBlockGesture(e.target)) e.preventDefault();
    };
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      document.addEventListener(type, blockZoomGesture, { passive: false });
    }
    document.addEventListener('dblclick', blockZoomGesture, { passive: false });
    // Multi-touch gestures on Safari/iOS over gameplay surfaces must not zoom the page.
    const blockTouchZoom = (e: TouchEvent) => {
      if (e.cancelable && e.touches.length > 1 && shouldBlockGesture(e.target)) e.preventDefault();
    };
    document.addEventListener('touchmove', blockTouchZoom, { passive: false });
    // In-game: wheel never scrolls/zooms the page (also blocks Ctrl+wheel pinch zoom).
    // Desktop only: wheel cycles weapons; hybrid touch devices only block zoom.
    const wheel = (e: WheelEvent) => {
      if (!this.enabled) return;
      e.preventDefault();
      if (!this.touch && !e.ctrlKey && e.deltaY !== 0) this.cb.onWeaponSwitch('cycle');
    };
    window.addEventListener('wheel', wheel, { passive: false });
  }

  private bindTouch(): void {
    if (!this.touch) return;

    // ---- movement stick
    const stickDown = (e: PointerEvent) => {
      if (!this.enabled || this.stickPointer !== null) return;
      e.preventDefault();
      this.stickPointer = e.pointerId;
      try { this.stickZone.setPointerCapture(e.pointerId); } catch { /* noop */ }
      this.stickZone.classList.add('is-active');
      this.updateStick(e.clientX, e.clientY);
    };
    const stickMove = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointer) return;
      e.preventDefault();
      this.updateStick(e.clientX, e.clientY);
    };
    const stickUp = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointer) return;
      e.preventDefault();
      this.resetStick();
    };
    this.stickZone.addEventListener('pointerdown', stickDown);
    this.stickZone.addEventListener('pointermove', stickMove);
    this.stickZone.addEventListener('pointerup', stickUp);
    this.stickZone.addEventListener('pointercancel', stickUp);
    this.stickZone.addEventListener('lostpointercapture', stickUp);

    // ---- look zone
    this.lookZone.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.lookPointer !== null) return;
      e.preventDefault();
      this.lookPointer = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      try { this.lookZone.setPointerCapture(e.pointerId); } catch { /* noop */ }
    });
    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointer) return;
      e.preventDefault();
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      // gentle smoothing: cap huge jumps from touch sampling
      this.lookDX += Math.max(-120, Math.min(120, dx));
      this.lookDY += Math.max(-120, Math.min(120, dy));
    });
    const lookUp = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointer) return;
      this.lookPointer = null;
    };
    this.lookZone.addEventListener('pointerup', lookUp);
    this.lookZone.addEventListener('pointercancel', lookUp);
    this.lookZone.addEventListener('lostpointercapture', lookUp);

    // ---- fire button
    const fireDown = (e: PointerEvent) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.firePointer = e.pointerId;
      this.firing = true;
      this.touchFire.classList.add('is-pressed');
      try { this.touchFire.setPointerCapture(e.pointerId); } catch { /* noop */ }
    };
    const fireUp = (e: PointerEvent) => {
      if (this.firePointer !== null && e.pointerId !== this.firePointer) return;
      this.releaseFire();
    };
    this.touchFire.addEventListener('pointerdown', fireDown);
    this.touchFire.addEventListener('pointerup', fireUp);
    this.touchFire.addEventListener('pointercancel', fireUp);
    this.touchFire.addEventListener('lostpointercapture', fireUp);

    // ---- dash & switch buttons
    const tap = (el: HTMLElement, fn: () => void) => {
      el.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        el.classList.add('is-pressed');
        try { el.setPointerCapture(e.pointerId); } catch { /* noop */ }
        fn();
      });
      const up = () => el.classList.remove('is-pressed');
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
    };
    tap(this.touchDash, () => this.cb.onDashPressed());
    tap(this.touchSwitch, () => this.cb.onWeaponSwitch('cycle'));

    // ---- hold-to-aim button (sniper scope / spread tightening)
    const aimDown = (e: PointerEvent) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.aimPointer = e.pointerId;
      this.touchAiming = true;
      this.touchAim.classList.add('is-pressed');
      try { this.touchAim.setPointerCapture(e.pointerId); } catch { /* noop */ }
    };
    const aimUp = (e: PointerEvent) => {
      if (this.aimPointer !== null && e.pointerId !== this.aimPointer) return;
      this.aimPointer = null;
      this.touchAiming = false;
      this.touchAim.classList.remove('is-pressed');
    };
    this.touchAim.addEventListener('pointerdown', aimDown);
    this.touchAim.addEventListener('pointerup', aimUp);
    this.touchAim.addEventListener('pointercancel', aimUp);
    this.touchAim.addEventListener('lostpointercapture', aimUp);
  }

  private updateStick(cx: number, cy: number): void {
    const rect = this.stickBase.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    let dx = cx - centerX;
    let dy = cy - centerY;
    const max = rect.width * 0.36;
    const len = Math.hypot(dx, dy);
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    const nx = dx / max;
    const ny = dy / max;
    // small dead zone
    const dead = 0.12;
    const mag = Math.hypot(nx, ny);
    this.stickX = mag < dead ? 0 : nx;
    this.stickZ = mag < dead ? 0 : -ny;
    this.stickKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  }

  private resetStick(): void {
    this.stickPointer = null;
    this.stickX = 0;
    this.stickZ = 0;
    this.stickZone.classList.remove('is-active');
    this.stickKnob.style.transform = 'translate3d(0px, 0px, 0)';
  }

  private releaseFire(): void {
    this.firePointer = null;
    this.firing = false;
    this.touchFire.classList.remove('is-pressed');
  }
}
