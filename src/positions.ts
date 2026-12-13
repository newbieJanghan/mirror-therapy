/**
 * Remembered mirror positions, per monitor, stored as fractions (0–1) of the free space
 * inside that monitor's work area so they survive resolution and scaling changes.
 *
 * Kept apart from Settings: only the mirror window writes here (on drag), so the settings
 * window can never overwrite a fresh position with a stale copy.
 */
export interface RelativePosition {
  fx: number;
  fy: number;
}

interface Store {
  byMonitor: Record<string, RelativePosition>;
  /** Most recent drag on any monitor; used for monitors without their own position. */
  last?: RelativePosition;
}

const KEY = "mirror.positions.v1";

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as Store) : null;
    return s && typeof s.byMonitor === "object" ? s : { byMonitor: {} };
  } catch {
    return { byMonitor: {} };
  }
}

export function savedPositionFor(monitorKey: string): RelativePosition | null {
  const s = load();
  return s.byMonitor[monitorKey] ?? s.last ?? null;
}

export function hasSavedPositions(): boolean {
  return Object.keys(load().byMonitor).length > 0;
}

export function rememberPosition(monitorKey: string, pos: RelativePosition) {
  const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0.5));
  const p = { fx: clamp01(pos.fx), fy: clamp01(pos.fy) };
  const s = load();
  s.byMonitor[monitorKey] = p;
  s.last = p;
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function clearPositions() {
  localStorage.removeItem(KEY);
}
