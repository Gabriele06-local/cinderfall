import {
  CONTROL_LABELS, CONTROL_SHORT, TOUCH_CONTROL_IDS,
  applyPreset, cloneLayoutItems, controlSize, sanitizeLayout,
} from './layout';
import type { BuiltinLayoutPreset, LayoutConfig, LayoutItem, TouchControlId } from './layout';
import { loadLayout, saveLayout } from './storage';

export interface LayoutCallbacks {
  onSound?: () => void;
  onClose?: () => void;
}

const CONTROL_IDS: Record<TouchControlId, string> = {
  fire: 'btn-touch-fire',
  aim: 'btn-touch-aim',
  dash: 'btn-touch-dash',
  switch: 'btn-touch-switch',
  jump: 'btn-touch-jump',
  reload: 'btn-touch-reload',
  stick: 'stick-zone',
};

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing layout element #${id}`);
  return el as T;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Applies the saved touch layout to the real controls (normalized safe-area positions, per-control
 * size/opacity/visibility) and powers the WYSIWYG HUD editor (drag, presets, sliders, reset, autosave).
 */
export class LayoutController {
  private layout: LayoutConfig;
  private editing = false;
  private selected: TouchControlId = 'fire';
  private readonly els = {} as Record<TouchControlId, HTMLElement>;
  private readonly editor = $('layout-editor');
  private readonly itemsEl = $('layout-items');
  private readonly presetButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#layout-presets .chip-option'));
  private readonly sizeInput = $<HTMLInputElement>('layout-size');
  private readonly sizeVal = $<HTMLOutputElement>('layout-size-val');
  private readonly opacityInput = $<HTMLInputElement>('layout-opacity');
  private readonly opacityVal = $<HTMLOutputElement>('layout-opacity-val');
  private readonly hideBtn = $<HTMLButtonElement>('layout-hide');
  private readonly propName = $<HTMLElement>('layout-prop-name');
  private readonly hint = $<HTMLElement>('layout-editor-hint');
  private readonly probe = $('safe-probe');
  private readonly chips = new Map<TouchControlId, HTMLButtonElement>();
  private drag: { id: TouchControlId; pointerId: number; offX: number; offY: number; moved: boolean } | null = null;
  private saveTimer = 0;

  constructor(private readonly cb: LayoutCallbacks = {}) {
    for (const id of TOUCH_CONTROL_IDS) this.els[id] = $(CONTROL_IDS[id]);
    this.layout = loadLayout();
    this.buildChips();
    this.bindEditor();
    this.apply();
  }

  get isOpen(): boolean {
    return this.editing;
  }

  get current(): LayoutConfig {
    return this.layout;
  }

  getLayout(): LayoutConfig {
    return { version: 1, preset: this.layout.preset, items: cloneLayoutItems(this.layout.items) };
  }

  /** Replaces the active layout (sanitized) and persists it. */
  setLayout(next: LayoutConfig, persist = true): void {
    this.layout = sanitizeLayout(next);
    this.apply();
    if (this.editing) this.syncEditor();
    if (persist) this.persistNow();
  }

  private safeInsets(): { top: number; right: number; bottom: number; left: number } {
    const cs = getComputedStyle(this.probe);
    const n = (v: string) => {
      const f = parseFloat(v);
      return Number.isFinite(f) && f > 0 ? f : 0;
    };
    return { top: n(cs.paddingTop), right: n(cs.paddingRight), bottom: n(cs.paddingBottom), left: n(cs.paddingLeft) };
  }

  /** Safe-area box in CSS pixels. */
  private box(): { left: number; top: number; right: number; bottom: number } {
    const vw = Math.max(2, window.innerWidth);
    const vh = Math.max(2, window.innerHeight);
    const s = this.safeInsets();
    return { left: s.left, top: s.top, right: vw - s.right, bottom: vh - s.bottom };
  }

  private controlRect(id: TouchControlId): { cx: number; cy: number; w: number; h: number } {
    const vw = Math.max(2, window.innerWidth);
    const vh = Math.max(2, window.innerHeight);
    const box = this.box();
    const item = this.layout.items[id];
    const { w, h } = controlSize(id, vw, vh, item.scale);
    const bw = Math.max(0, box.right - box.left);
    const bh = Math.max(0, box.bottom - box.top);
    // Clamp the center so the whole control always stays inside the safe area.
    const minX = box.left + Math.min(w / 2, bw / 2);
    const maxX = box.right - Math.min(w / 2, bw / 2);
    const minY = box.top + Math.min(h / 2, bh / 2);
    const maxY = box.bottom - Math.min(h / 2, bh / 2);
    const cx = clamp(box.left + bw * item.x, minX, maxX);
    const cy = clamp(box.top + bh * item.y, minY, maxY);
    return { cx, cy, w, h };
  }

  /** Applies positions, sizes, opacity and visibility to every touch control. */
  apply(): void {
    for (const id of TOUCH_CONTROL_IDS) {
      const el = this.els[id];
      const item = this.layout.items[id];
      const { cx, cy, w, h } = this.controlRect(id);
      const hidden = item.hidden;
      el.style.left = `${cx.toFixed(1)}px`;
      el.style.top = `${cy.toFixed(1)}px`;
      el.style.width = `${w.toFixed(1)}px`;
      el.style.height = `${h.toFixed(1)}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.transform = 'translate(-50%, -50%)';
      el.style.opacity = String(this.editing && hidden ? Math.max(item.opacity, 0.42) : item.opacity);
      el.style.visibility = hidden && !this.editing ? 'hidden' : 'visible';
      el.style.pointerEvents = hidden && !this.editing ? 'none' : 'auto';
      el.style.zIndex = this.editing ? '52' : '';
      el.classList.toggle('is-layout-hidden', hidden);
      el.classList.toggle('is-selected', this.editing && this.selected === id);
      if (id !== 'stick') {
        const fs = clamp(h * 0.12, 7, 12);
        el.style.fontSize = `${fs.toFixed(1)}px`;
      }
    }
  }

  private persist(): void {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.persistNow(), 120);
  }

  private persistNow(): void {
    window.clearTimeout(this.saveTimer);
    saveLayout(this.layout);
  }

  private markCustom(): void {
    if (this.layout.preset !== 'custom') {
      this.layout.preset = 'custom';
      this.syncPresets();
    }
  }

  // ============================================================ editor
  private buildChips(): void {
    this.itemsEl.innerHTML = '';
    for (const id of TOUCH_CONTROL_IDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-option layout-chip';
      btn.dataset.control = id;
      btn.textContent = CONTROL_SHORT[id];
      btn.addEventListener('click', () => {
        this.select(id);
        this.cb.onSound?.();
      });
      this.itemsEl.appendChild(btn);
      this.chips.set(id, btn);
    }
  }

  private bindEditor(): void {
    for (const id of TOUCH_CONTROL_IDS) {
      const el = this.els[id];
      el.addEventListener('pointerdown', (e) => {
        if (!this.editing) return;
        if ((e.target as HTMLElement).closest('#layout-editor')) return;
        e.preventDefault();
        e.stopPropagation();
        this.select(id);
        const r = el.getBoundingClientRect();
        this.drag = { id, pointerId: e.pointerId, offX: e.clientX - (r.left + r.width / 2), offY: e.clientY - (r.top + r.height / 2), moved: false };
        try { el.setPointerCapture(e.pointerId); } catch { /* noop */ }
      });
      el.addEventListener('pointermove', (e) => {
        const d = this.drag;
        if (!d || d.id !== id || d.pointerId !== e.pointerId) return;
        e.preventDefault();
        const box = this.box();
        const bw = Math.max(1, box.right - box.left);
        const bh = Math.max(1, box.bottom - box.top);
        const rect = this.controlRect(id);
        const minX = box.left + Math.min(rect.w / 2, bw / 2);
        const maxX = box.right - Math.min(rect.w / 2, bw / 2);
        // While editing, keep dragged controls inside the stage between the top and bottom toolbars.
        const topBar = this.editor.querySelector<HTMLElement>('.layout-editor__top');
        const bottomBar = this.editor.querySelector<HTMLElement>('.layout-editor__bottom');
        const stageTop = topBar ? topBar.getBoundingClientRect().bottom + 4 : box.top;
        const stageBottom = bottomBar ? bottomBar.getBoundingClientRect().top - 4 : box.bottom;
        const minY = Math.min(Math.max(box.top, stageTop) + rect.h / 2, box.bottom - rect.h / 2);
        const maxY = Math.max(Math.min(box.bottom, stageBottom) - rect.h / 2, minY);
        const cx = clamp(e.clientX - d.offX, minX, maxX);
        const cy = clamp(e.clientY - d.offY, minY, maxY);
        const item = this.layout.items[id];
        item.x = clamp((cx - box.left) / bw, 0, 1);
        item.y = clamp((cy - box.top) / bh, 0, 1);
        d.moved = true;
        this.markCustom();
        this.apply();
      });
      const endDrag = (e: PointerEvent) => {
        const d = this.drag;
        if (!d || d.id !== id || d.pointerId !== e.pointerId) return;
        this.drag = null;
        if (d.moved) {
          this.cb.onSound?.();
          this.persist();
        }
      };
      el.addEventListener('pointerup', endDrag);
      el.addEventListener('pointercancel', endDrag);
    }

    for (const btn of this.presetButtons) {
      btn.addEventListener('click', () => {
        const p = btn.dataset.preset as BuiltinLayoutPreset | 'custom';
        if (p === 'custom') return;
        applyPreset(this.layout, p);
        this.apply();
        this.syncEditor();
        this.persistNow();
        this.cb.onSound?.();
      });
    }
    $('btn-layout-reset').addEventListener('click', () => {
      applyPreset(this.layout, 'default');
      this.selected = 'fire';
      this.apply();
      this.syncEditor();
      this.persistNow();
      this.cb.onSound?.();
    });
    $('btn-layout-done').addEventListener('click', () => this.close());

    this.sizeInput.addEventListener('input', () => {
      const v = parseFloat(this.sizeInput.value);
      if (!Number.isFinite(v)) return;
      this.layout.items[this.selected].scale = clamp(v, 0.6, 1.6);
      this.markCustom();
      this.apply();
      this.syncProps();
      this.persist();
    });
    this.opacityInput.addEventListener('input', () => {
      const v = parseFloat(this.opacityInput.value);
      if (!Number.isFinite(v)) return;
      this.layout.items[this.selected].opacity = clamp(v, 0.25, 1);
      this.markCustom();
      this.apply();
      this.syncProps();
      this.persist();
    });
    this.hideBtn.addEventListener('click', () => {
      const item = this.layout.items[this.selected];
      item.hidden = !item.hidden;
      this.markCustom();
      this.apply();
      this.syncProps();
      this.persistNow();
      this.cb.onSound?.();
    });
  }

  private select(id: TouchControlId): void {
    this.selected = id;
    this.apply();
    this.syncProps();
    this.syncChips();
  }

  private syncPresets(): void {
    for (const btn of this.presetButtons) {
      const p = btn.dataset.preset;
      btn.classList.toggle('is-active', p === this.layout.preset);
      btn.setAttribute('aria-pressed', String(p === this.layout.preset));
    }
  }

  private syncChips(): void {
    for (const id of TOUCH_CONTROL_IDS) {
      const chip = this.chips.get(id);
      if (!chip) continue;
      chip.classList.toggle('is-active', id === this.selected);
      chip.classList.toggle('is-hidden-control', this.layout.items[id].hidden);
      chip.setAttribute('aria-pressed', String(id === this.selected));
    }
  }

  private syncProps(): void {
    const item: LayoutItem = this.layout.items[this.selected];
    this.propName.textContent = CONTROL_LABELS[this.selected];
    this.sizeInput.value = String(item.scale);
    this.sizeVal.textContent = `${item.scale.toFixed(2)}×`;
    this.opacityInput.value = String(item.opacity);
    this.opacityVal.textContent = `${Math.round(item.opacity * 100)}%`;
    this.hideBtn.textContent = item.hidden ? 'MOSTRA' : 'NASCONDI';
    this.hideBtn.setAttribute('aria-pressed', String(item.hidden));
    this.hideBtn.classList.toggle('is-active', item.hidden);
  }

  private syncEditor(): void {
    this.syncPresets();
    this.syncChips();
    this.syncProps();
  }

  /** Opens the WYSIWYG editor over the current backdrop (menu or pause). Input must already be disabled. */
  open(): void {
    if (this.editing) return;
    this.editing = true;
    document.body.classList.add('is-layout-editing');
    this.editor.hidden = false;
    // Selecting a visible control by default feels better than editing a hidden one.
    if (this.layout.items[this.selected].hidden) {
      const firstVisible = TOUCH_CONTROL_IDS.find((id) => !this.layout.items[id].hidden);
      if (firstVisible) this.selected = firstVisible;
    }
    this.hint.textContent = 'Trascina un controllo per spostarlo · toccalo per selezionarlo · usa i cursori per dimensione e trasparenza.';
    this.apply();
    this.syncEditor();
    this.cb.onSound?.();
  }

  close(): void {
    if (!this.editing) return;
    this.editing = false;
    this.drag = null;
    document.body.classList.remove('is-layout-editing');
    this.editor.hidden = true;
    this.persistNow();
    this.apply();
    this.cb.onClose?.();
  }

  /** Used by tests/debug: quick preset switch while closed. */
  setPreset(preset: BuiltinLayoutPreset): void {
    applyPreset(this.layout, preset);
    this.apply();
    if (this.editing) this.syncEditor();
    this.persistNow();
  }
}
