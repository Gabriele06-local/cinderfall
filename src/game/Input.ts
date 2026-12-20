import type { WeaponId } from './config';

export interface InputCallbacks {
  onPauseRequest: () => void;
  onDashPressed: () => void;
  onJumpPressed: () => void;
  onReloadPressed: () => void;
  onWeaponSwitch: (target: WeaponId | 'cycle') => void;
  onLockLost: () => void;
}

export interface LookSettings {
  sensitivityX: number;
  sensitivityY: number;
  acceleration: boolean;
  invertY: boolean;
}

const KEY_FORWARD = new Set(['KeyW', 'ArrowUp']);
const KEY_BACK = new Set(['KeyS', 'ArrowDown']);
const KEY_LEFT = new Set(['KeyA', 'ArrowLeft']);
const KEY_RIGHT = new Set(['KeyD', 'ArrowRight']);

const TOUCH_LOOK_SCALE = 0.0054;
const MOUSE_LOOK_SCALE = 0.0022;

/**
 * Pure look-response model shared by mouse and touch: per-axis sensitivity, optional pointer
 * acceleration curve and Y inversion. No acceleration = strictly linear raw response.
 */
export function computeLookDelta(
  rawX: number,
  rawY: number,
  baseScale: number,
  cfg: LookSettings,
  aiming: boolean,
): { dx: number; dy: number } {
  const base = baseScale * (aiming ? 0.62 : 1);
  let rx = rawX;
  let ry = rawY;
  if (cfg.acceleration) {
    const mag = Math.hypot(rx, ry);
    if (mag > 0.0001) {
      const boost = 1 + Math.min(1.1, mag / 42) * 0.42;
      rx *= boost;
      ry *= boost;
    }
  }
  const sx = Math.max(0.2, Math.min(3, cfg.sensitivityX));
  const sy = Math.max(0.2, Math.min(3, cfg.sensitivityY));
  return {
    dx: rx * base * sx,
    dy: ry * base * sy * (cfg.invertY ? -1 : 1),
  };
}

interface TapBinding {
  id: string;
  fn: () => void;
  el: HTMLElement;
}

function findTouch(list: TouchList, id: number): Touch | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].identifier === id) return list[i];
  }
  return null;
}

/**
 * Unified input layer:
 * - Desktop: pointer-lock mouse look (raw movement when available) + button bitmask state.
 *   Firing and looking are completely independent event streams, so holding LMB never blocks
 *   camera rotation. A fallback drag-look mode covers browsers/iframes where pointer lock fails.
 * - Touch: native Touch Events track every finger by identifier. Joystick, look-drag, fire, aim
 *   and action buttons are separate channels: holding FUOCO with one finger while dragging the
 *   look area (or moving the stick) with others never interrupts shooting.
 */
export class Input {
  readonly touch: boolean;
  enabled = false;
  locked = false;
  /** Effective firing state (mouse LMB OR any touch fire finger). */
  firing = false;
  /** Effective aim state (mouse RMB OR touch MIRA finger). */
  aiming = false;
  private fallbackLook = false;
  private look: LookSettings = { sensitivityX: 1, sensitivityY: 1, acceleration: false, invertY: false };

  private readonly keys = new Set<string>();
  private lookDX = 0;
  private lookDY = 0;
  private stickX = 0;
  private stickZ = 0;

  // independent input sources
  private mouseFiring = false;
  private mouseAiming = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private hasLastMouse = false;

  // touch identifiers (null = inactive)
  private stickTouchId: number | null = null;
  private lookTouchId: number | null = null;
  private fireTouchId: number | null = null;
  private aimTouchId: number | null = null;
  private tapTouches = new Map<number, TapBinding>();
  private lastLookX = 0;
  private lastLookY = 0;

  // (legacy pointer fields removed — touch channels are tracked by touch/pointer identifiers above)

  private readonly stickZone = document.getElementById('stick-zone')!;
  private readonly stickBase = document.getElementById('stick-base')!;
  private readonly stickKnob = document.getElementById('stick-knob')!;
  private readonly lookZone = document.getElementById('look-zone')!;
  private readonly touchFire = document.getElementById('btn-touch-fire')!;
  private readonly touchAim = document.getElementById('btn-touch-aim')!;
  private readonly tapBindings: TapBinding[] = [
    { id: 'btn-touch-dash', fn: () => this.cb.onDashPressed(), el: document.getElementById('btn-touch-dash')! },
    { id: 'btn-touch-switch', fn: () => this.cb.onWeaponSwitch('cycle'), el: document.getElementById('btn-touch-switch')! },
    { id: 'btn-touch-jump', fn: () => this.cb.onJumpPressed(), el: document.getElementById('btn-touch-jump')! },
    { id: 'btn-touch-reload', fn: () => this.cb.onReloadPressed(), el: document.getElementById('btn-touch-reload')! },
  ];
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, touch: boolean, private readonly cb: InputCallbacks) {
    this.canvas = canvas;
    this.touch = touch;
    this.bindKeyboard();
    this.bindMouse();
    this.bindZoomGuards();
    this.bindTouch();
  }

  setLookSettings(cfg: LookSettings): void {
    this.look = {
      sensitivityX: Math.max(0.2, Math.min(3, cfg.sensitivityX)),
      sensitivityY: Math.max(0.2, Math.min(3, cfg.sensitivityY)),
      acceleration: cfg.acceleration,
      invertY: cfg.invertY,
    };
  }

  /** Backwards-compatible helper (sets both axes). */
  setSensitivity(v: number): void {
    this.look.sensitivityX = Math.max(0.2, Math.min(3, v));
    this.look.sensitivityY = Math.max(0.2, Math.min(3, v));
  }

  isAiming(): boolean {
    return this.aiming;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }

  releaseAll(): void {
    this.keys.clear();
    this.mouseFiring = false;
    this.mouseAiming = false;
    this.fireTouchId = null;
    this.aimTouchId = null;
    this.stickTouchId = null;
    this.lookTouchId = null;
    this.tapTouches.clear();
    this.touchAim.classList.remove('is-pressed');
    this.touchFire.classList.remove('is-pressed');
    for (const b of this.tapBindings) b.el.classList.remove('is-pressed');
    this.syncFiring();
    this.syncAiming();
    this.lookDX = 0;
    this.lookDY = 0;
    this.resetStick();
  }

  requestPointerLock(): void {
    if (this.touch) return;
    const el = this.canvas as HTMLCanvasElement & {
      requestPointerLock(opts?: { unadjustedMovement?: boolean }): Promise<void> | void;
    };
    const plainLock = () => {
      try {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => { this.fallbackLook = true; });
      } catch {
        this.fallbackLook = true;
      }
    };
    try {
      // Prefer raw, unaccelerated motion when the browser supports it; otherwise fall back silently.
      const res = el.requestPointerLock({ unadjustedMovement: true }) as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        res.catch(() => { if (!this.locked && this.enabled) plainLock(); });
      }
    } catch {
      plainLock();
    }
    // Some embedded browsers / automation contexts never resolve the lock request.
    window.setTimeout(() => {
      if (!this.locked && this.enabled) this.fallbackLook = true;
    }, 450);
  }

  /** Mouse-look without pointer lock (used by the interactive tutorial so UI buttons stay clickable). */
  enableFallbackLook(): void {
    if (this.touch) return;
    this.fallbackLook = true;
    this.hasLastMouse = false;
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
    this.mouseFiring = false;
    this.mouseAiming = false;
    this.syncFiring();
    this.syncAiming();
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
    const base = this.touch ? TOUCH_LOOK_SCALE : MOUSE_LOOK_SCALE;
    const out = computeLookDelta(this.lookDX, this.lookDY, base, this.look, this.isAiming());
    this.lookDX = 0;
    this.lookDY = 0;
    return out;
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

  private syncFiring(): void {
    this.firing = this.mouseFiring || this.fireTouchId !== null;
  }

  private syncAiming(): void {
    this.aiming = this.mouseAiming || this.aimTouchId !== null;
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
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
      this.mouseFiring = false;
      this.mouseAiming = false;
      this.syncFiring();
      this.syncAiming();
      this.resetStick();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.keys.clear();
        this.mouseFiring = false;
        this.mouseAiming = false;
        this.syncFiring();
        this.syncAiming();
        this.resetStick();
      }
    });
  }

  private isUiTarget(target: EventTarget | null): boolean {
    const el = target as Element | null;
    if (!el || typeof el.closest !== 'function') return false;
    return !!el.closest('button, input, select, textarea, label, a, .screen, .panel, #controls-panel, #layout-editor, #settings-panel, #tutorial-overlay');
  }

  private bindMouse(): void {
    if (this.touch) return;
    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (this.locked) {
        this.fallbackLook = false;
        this.hasLastMouse = false;
      } else if (wasLocked) {
        this.mouseFiring = false;
        this.mouseAiming = false;
        this.syncFiring();
        this.syncAiming();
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
      // Safety net: if a mouseup was lost (window switch, OS overlay), the first move with no
      // buttons pressed must never leave firing latched.
      if (this.mouseFiring && e.buttons !== undefined && (e.buttons & 1) === 0) {
        this.mouseFiring = false;
        this.syncFiring();
      }
      if (this.mouseAiming && e.buttons !== undefined && (e.buttons & 2) === 0) {
        this.mouseAiming = false;
        this.syncAiming();
      }
      let dx = e.movementX || 0;
      let dy = e.movementY || 0;
      if (!this.locked) {
        // Fallback when pointer lock is unavailable: some browsers report 0 movementX while unlocked.
        if (dx === 0 && dy === 0 && this.hasLastMouse) {
          dx = e.clientX - this.lastMouseX;
          dy = e.clientY - this.lastMouseY;
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.hasLastMouse = true;
      }
      this.lookDX += dx;
      this.lookDY += dy;
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked && !this.fallbackLook) return;
      if (!this.locked && this.isUiTarget(e.target)) return;
      if (e.button === 0) {
        this.mouseFiring = true;
        this.syncFiring();
        e.preventDefault();
      } else if (e.button === 2) {
        this.mouseAiming = true;
        this.syncAiming();
        e.preventDefault();
      }
    });
    const releaseButton = (e: MouseEvent) => {
      if (e.button === 0) {
        this.mouseFiring = false;
        this.syncFiring();
      } else if (e.button === 2) {
        this.mouseAiming = false;
        this.syncAiming();
      }
    };
    window.addEventListener('mouseup', releaseButton, true);
    document.addEventListener('pointerup', (e) => {
      if (e.button === 0) {
        this.mouseFiring = false;
        this.syncFiring();
      } else if (e.button === 2) {
        this.mouseAiming = false;
        this.syncAiming();
      }
    }, true);
    // Releasing outside the window / alt-tab must never leave firing or aiming latched.
    window.addEventListener('blur', () => {
      this.mouseFiring = false;
      this.mouseAiming = false;
      this.syncFiring();
      this.syncAiming();
    });
  }

  /**
   * Blocks accidental browser zoom (double tap/click, pinch, Safari gesture events, multi-touch, wheel),
   * text selection drags and context menus ONLY while gameplay is active (or over game surfaces).
   * Menus keep their native accessibility zoom and interactions.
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
    const blockTouchZoom = (e: TouchEvent) => {
      if (e.cancelable && e.touches.length > 1 && shouldBlockGesture(e.target)) e.preventDefault();
    };
    document.addEventListener('touchmove', blockTouchZoom, { passive: false });
    // No context menus, drag ghosts or text selection during gameplay.
    document.addEventListener('contextmenu', (e) => {
      if (this.enabled) e.preventDefault();
    });
    document.addEventListener('dragstart', (e) => {
      if (this.enabled) e.preventDefault();
    });
    document.addEventListener('selectstart', (e) => {
      if (this.enabled) e.preventDefault();
    });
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
    if (typeof window.TouchEvent !== 'undefined') this.bindTouchEvents();
    else this.bindTouchPointers();
  }

  /**
   * Native Touch Events path (Chrome Android, Safari iOS, Firefox Android, touch laptops).
   * Every finger is tracked by its identifier; no pointer capture is used, so adding/removing
   * other fingers can never cancel an active fire/aim/look/stick touch.
   */
  private bindTouchEvents(): void {
    const isOurs = (id: number): boolean =>
      id === this.stickTouchId || id === this.lookTouchId || id === this.fireTouchId || id === this.aimTouchId || this.tapTouches.has(id);

    // ---- movement stick
    this.stickZone.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.stickTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      this.stickTouchId = t.identifier;
      this.stickZone.classList.add('is-active');
      this.updateStick(t.clientX, t.clientY);
    }, { passive: false });
    this.stickZone.addEventListener('touchmove', (e) => {
      if (this.stickTouchId === null) return;
      const t = findTouch(e.changedTouches, this.stickTouchId);
      if (!t) return;
      e.preventDefault();
      this.updateStick(t.clientX, t.clientY);
    }, { passive: false });

    // ---- look zone
    this.lookZone.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      if (this.lookTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      this.lookTouchId = t.identifier;
      this.lastLookX = t.clientX;
      this.lastLookY = t.clientY;
    }, { passive: false });
    this.lookZone.addEventListener('touchmove', (e) => {
      if (this.lookTouchId === null) return;
      const t = findTouch(e.changedTouches, this.lookTouchId);
      if (!t) return;
      e.preventDefault();
      const dx = t.clientX - this.lastLookX;
      const dy = t.clientY - this.lastLookY;
      this.lastLookX = t.clientX;
      this.lastLookY = t.clientY;
      this.lookDX += Math.max(-120, Math.min(120, dx));
      this.lookDY += Math.max(-120, Math.min(120, dy));
    }, { passive: false });

    // ---- hold-to-fire button
    this.touchFire.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.fireTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      this.fireTouchId = t.identifier;
      this.syncFiring();
      this.touchFire.classList.add('is-pressed');
    }, { passive: false });
    this.touchFire.addEventListener('touchmove', (e) => {
      if (this.fireTouchId !== null && findTouch(e.changedTouches, this.fireTouchId)) e.preventDefault();
    }, { passive: false });

    // ---- hold-to-aim button
    this.touchAim.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.aimTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      this.aimTouchId = t.identifier;
      this.syncAiming();
      this.touchAim.classList.add('is-pressed');
    }, { passive: false });
    this.touchAim.addEventListener('touchmove', (e) => {
      if (this.aimTouchId !== null && findTouch(e.changedTouches, this.aimTouchId)) e.preventDefault();
    }, { passive: false });

    // ---- action buttons (tap)
    for (const binding of this.tapBindings) {
      binding.el.addEventListener('touchstart', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        const t = e.changedTouches[0];
        if (!t || this.tapTouches.has(t.identifier)) return;
        this.tapTouches.set(t.identifier, binding);
        binding.el.classList.add('is-pressed');
        binding.fn();
      }, { passive: false });
    }

    // ---- global release: each finger only releases the channel it owns
    const endHandler = (e: TouchEvent) => {
      let handled = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const id = e.changedTouches[i].identifier;
        if (!isOurs(id)) continue;
        handled = true;
        if (id === this.stickTouchId) this.resetStick();
        else if (id === this.lookTouchId) this.lookTouchId = null;
        else if (id === this.fireTouchId) {
          this.fireTouchId = null;
          this.syncFiring();
          this.touchFire.classList.remove('is-pressed');
        } else if (id === this.aimTouchId) {
          this.aimTouchId = null;
          this.syncAiming();
          this.touchAim.classList.remove('is-pressed');
        } else {
          const b = this.tapTouches.get(id);
          if (b) {
            b.el.classList.remove('is-pressed');
            this.tapTouches.delete(id);
          }
        }
      }
      if (handled && e.cancelable) e.preventDefault();
    };
    window.addEventListener('touchend', endHandler, { passive: false });
    window.addEventListener('touchcancel', endHandler, { passive: false });
  }

  /** Pointer Events fallback for browsers without TouchEvent (rare). */
  private bindTouchPointers(): void {
    const stickDown = (e: PointerEvent) => {
      if (!this.enabled || this.stickTouchId !== null) return;
      e.preventDefault();
      this.stickTouchId = e.pointerId;
      this.stickZone.classList.add('is-active');
      this.updateStick(e.clientX, e.clientY);
    };
    const stickMove = (e: PointerEvent) => {
      if (e.pointerId !== this.stickTouchId) return;
      e.preventDefault();
      this.updateStick(e.clientX, e.clientY);
    };
    const stickUp = (e: PointerEvent) => {
      if (e.pointerId !== this.stickTouchId) return;
      e.preventDefault();
      this.resetStick();
    };
    this.stickZone.addEventListener('pointerdown', stickDown);
    this.stickZone.addEventListener('pointermove', stickMove);
    this.stickZone.addEventListener('pointerup', stickUp);
    this.stickZone.addEventListener('pointercancel', stickUp);

    this.lookZone.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.lookTouchId !== null) return;
      e.preventDefault();
      this.lookTouchId = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      try { this.lookZone.setPointerCapture(e.pointerId); } catch { /* noop */ }
    });
    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookTouchId) return;
      e.preventDefault();
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.lookDX += Math.max(-120, Math.min(120, dx));
      this.lookDY += Math.max(-120, Math.min(120, dy));
    });
    const lookUp = (e: PointerEvent) => {
      if (e.pointerId !== this.lookTouchId) return;
      this.lookTouchId = null;
    };
    this.lookZone.addEventListener('pointerup', lookUp);
    this.lookZone.addEventListener('pointercancel', lookUp);

    this.touchFire.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.fireTouchId !== null) return;
      e.preventDefault();
      this.fireTouchId = e.pointerId;
      this.syncFiring();
      this.touchFire.classList.add('is-pressed');
    });
    const fireUp = (e: PointerEvent) => {
      if (e.pointerId !== this.fireTouchId) return;
      this.fireTouchId = null;
      this.syncFiring();
      this.touchFire.classList.remove('is-pressed');
    };
    this.touchFire.addEventListener('pointerup', fireUp);
    this.touchFire.addEventListener('pointercancel', fireUp);

    this.touchAim.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.aimTouchId !== null) return;
      e.preventDefault();
      this.aimTouchId = e.pointerId;
      this.syncAiming();
      this.touchAim.classList.add('is-pressed');
    });
    const aimUp = (e: PointerEvent) => {
      if (e.pointerId !== this.aimTouchId) return;
      this.aimTouchId = null;
      this.syncAiming();
      this.touchAim.classList.remove('is-pressed');
    };
    this.touchAim.addEventListener('pointerup', aimUp);
    this.touchAim.addEventListener('pointercancel', aimUp);

    for (const binding of this.tapBindings) {
      binding.el.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const id = e.pointerId;
        this.tapTouches.set(id, binding);
        binding.el.classList.add('is-pressed');
        binding.fn();
      });
      const up = (e: PointerEvent) => {
        const b = this.tapTouches.get(e.pointerId);
        if (!b) return;
        b.el.classList.remove('is-pressed');
        this.tapTouches.delete(e.pointerId);
      };
      binding.el.addEventListener('pointerup', up);
      binding.el.addEventListener('pointercancel', up);
    }
  }

  private updateStick(cx: number, cy: number): void {
    const rect = this.stickBase.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    let dx = cx - centerX;
    let dy = cy - centerY;
    const max = Math.max(12, rect.width * 0.36);
    const len = Math.hypot(dx, dy);
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    const nx = dx / max;
    const ny = dy / max;
    const dead = 0.12;
    const mag = Math.hypot(nx, ny);
    this.stickX = mag < dead ? 0 : nx;
    this.stickZ = mag < dead ? 0 : -ny;
    this.stickKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  }

  private resetStick(): void {
    this.stickTouchId = null;
    this.stickX = 0;
    this.stickZ = 0;
    this.stickZone.classList.remove('is-active');
    this.stickKnob.style.transform = 'translate3d(0px, 0px, 0)';
  }
}
