/**
 * Touch HUD / controls layout model. Positions are normalized centers (0..1) inside the
 * safe-area box, so the same layout adapts to any screen size, notch and orientation.
 */
export type TouchControlId = 'fire' | 'aim' | 'dash' | 'switch' | 'jump' | 'reload' | 'stick';
export const TOUCH_CONTROL_IDS: TouchControlId[] = ['fire', 'aim', 'dash', 'switch', 'jump', 'reload', 'stick'];
export type LayoutPreset = 'default' | 'claw' | 'minimal' | 'custom';
export type BuiltinLayoutPreset = Exclude<LayoutPreset, 'custom'>;

export interface LayoutItem {
  /** Normalized center X inside the safe-area box (0..1). */
  x: number;
  /** Normalized center Y inside the safe-area box (0..1). */
  y: number;
  /** Size multiplier (0.6..1.6). */
  scale: number;
  /** Opacity (0.25..1). */
  opacity: number;
  hidden: boolean;
}

export interface LayoutConfig {
  version: 1;
  preset: LayoutPreset;
  items: Record<TouchControlId, LayoutItem>;
}

export const CONTROL_LABELS: Record<TouchControlId, string> = {
  fire: 'FUOCO',
  aim: 'MIRA',
  dash: 'SCATTO',
  switch: 'CAMBIA ARMA',
  jump: 'SALTO',
  reload: 'RICARICA',
  stick: 'JOYSTICK',
};

/** Short names used by the compact item selector in the layout editor. */
export const CONTROL_SHORT: Record<TouchControlId, string> = {
  fire: 'FUOCO',
  aim: 'MIRA',
  dash: 'SCATTO',
  switch: 'ARMA',
  jump: 'SALTO',
  reload: 'RICARICA',
  stick: 'STICK',
};

function item(x: number, y: number, scale = 1, opacity = 1, hidden = false): LayoutItem {
  return { x, y, scale, opacity, hidden };
}

/** Built-in presets. Custom is produced whenever the player edits any value. */
export const LAYOUT_PRESETS: Record<BuiltinLayoutPreset, Record<TouchControlId, LayoutItem>> = {
  default: {
    fire: item(0.90, 0.76, 1, 1),
    aim: item(0.775, 0.63, 1, 1),
    dash: item(0.74, 0.82, 0.95, 1),
    switch: item(0.895, 0.455, 1, 1),
    jump: item(0.66, 0.61, 0.95, 1),
    reload: item(0.615, 0.80, 0.95, 1),
    stick: item(0.135, 0.70, 1, 0.95),
  },
  claw: {
    fire: item(0.86, 0.31, 1.05, 1),
    aim: item(0.72, 0.22, 0.95, 1),
    dash: item(0.56, 0.82, 0.95, 1),
    switch: item(0.93, 0.52, 1, 1),
    jump: item(0.43, 0.82, 0.95, 1),
    reload: item(0.30, 0.86, 0.95, 1),
    stick: item(0.145, 0.72, 1, 0.95),
  },
  minimal: {
    fire: item(0.90, 0.77, 1.05, 1),
    aim: item(0.775, 0.63, 1, 1, true),
    dash: item(0.77, 0.82, 0.95, 1),
    switch: item(0.895, 0.455, 1, 1, true),
    jump: item(0.66, 0.61, 0.95, 1, true),
    reload: item(0.615, 0.80, 0.95, 1, true),
    stick: item(0.14, 0.70, 1, 0.9),
  },
};

export function cloneLayoutItems(
  src: Record<TouchControlId, LayoutItem>,
): Record<TouchControlId, LayoutItem> {
  const out = {} as Record<TouchControlId, LayoutItem>;
  for (const id of TOUCH_CONTROL_IDS) out[id] = { ...src[id] };
  return out;
}

export function createLayout(preset: BuiltinLayoutPreset = 'default'): LayoutConfig {
  return { version: 1, preset, items: cloneLayoutItems(LAYOUT_PRESETS[preset]) };
}

export function applyPreset(layout: LayoutConfig, preset: BuiltinLayoutPreset): LayoutConfig {
  layout.preset = preset;
  layout.items = cloneLayoutItems(LAYOUT_PRESETS[preset]);
  return layout;
}

export function resetLayout(layout: LayoutConfig): LayoutConfig {
  return applyPreset(layout, 'default');
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function sanitizeLayout(raw: unknown): LayoutConfig {
  const out = createLayout('default');
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<LayoutConfig>;
  const preset: LayoutPreset =
    r.preset === 'default' || r.preset === 'claw' || r.preset === 'minimal' || r.preset === 'custom'
      ? r.preset
      : 'custom';
  out.preset = preset;
  const items = r.items as Partial<Record<TouchControlId, Partial<LayoutItem>>> | undefined;
  if (!items || typeof items !== 'object') {
    return preset === 'custom' ? out : createLayout(preset);
  }
  for (const id of TOUCH_CONTROL_IDS) {
    const base = out.items[id];
    const it = items[id];
    if (!it || typeof it !== 'object') continue;
    const num = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
    out.items[id] = {
      x: clamp(num(it.x, base.x), 0, 1),
      y: clamp(num(it.y, base.y), 0, 1),
      scale: clamp(num(it.scale, base.scale), 0.6, 1.6),
      opacity: clamp(num(it.opacity, base.opacity), 0.25, 1),
      hidden: typeof it.hidden === 'boolean' ? it.hidden : base.hidden,
    };
  }
  return out;
}

/** Per-control base size factors (multiplied by min(viewport w, h), then clamped) and aspect ratios. */
export interface ControlGeometry {
  factor: number;
  min: number;
  max: number;
  aspect: number; // width / height
}

export const CONTROL_GEOMETRY: Record<TouchControlId, ControlGeometry> = {
  fire: { factor: 0.215, min: 62, max: 104, aspect: 1 },
  aim: { factor: 0.14, min: 42, max: 66, aspect: 1 },
  dash: { factor: 0.155, min: 46, max: 72, aspect: 1 },
  switch: { factor: 0.15, min: 44, max: 66, aspect: 1.25 },
  jump: { factor: 0.13, min: 38, max: 58, aspect: 1 },
  reload: { factor: 0.13, min: 38, max: 58, aspect: 1 },
  stick: { factor: 0.37, min: 104, max: 170, aspect: 1 },
};

export function controlSize(id: TouchControlId, vw: number, vh: number, scale: number): { w: number; h: number } {
  const g = CONTROL_GEOMETRY[id];
  const base = clamp(Math.min(vw, vh) * g.factor, g.min, g.max) * scale;
  const h = base;
  return { w: base * g.aspect, h };
}
