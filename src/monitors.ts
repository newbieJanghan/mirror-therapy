import {
  availableMonitors,
  cursorPosition,
  primaryMonitor,
  type Monitor,
} from "@tauri-apps/api/window";

/** Settings value meaning "the monitor the mouse cursor is on". */
export const CURSOR_MONITOR = "cursor";

const nameOf = (m: Monitor) => m.name ?? "Display";

/**
 * Stable-ish identifier for a monitor. The name survives rearranging displays; the
 * desktop position is appended only when two connected monitors share the same name.
 */
export function monitorKey(m: Monitor, all: Monitor[]): string {
  const dup = all.filter((o) => nameOf(o) === nameOf(m)).length > 1;
  return dup ? `${nameOf(m)} @ ${m.position.x},${m.position.y}` : nameOf(m);
}

export function monitorLabel(m: Monitor): string {
  const s = m.scaleFactor;
  return `${nameOf(m)} (${Math.round(m.size.width / s)}×${Math.round(m.size.height / s)})`;
}

export interface MonitorInfo {
  key: string;
  label: string;
  monitor: Monitor;
}

export async function listMonitors(): Promise<MonitorInfo[]> {
  const all = await availableMonitors();
  return all.map((m) => ({ key: monitorKey(m, all), label: monitorLabel(m), monitor: m }));
}

/**
 * The monitor containing a physical desktop point, else the nearest one.
 * Not `monitorFromPoint`: on macOS it expects logical points, so physical coordinates on a
 * Retina screen miss every monitor once they pass the logical width.
 */
function monitorAt(all: Monitor[], x: number, y: number): Monitor | null {
  let best: Monitor | null = null;
  let bestDist = Infinity;
  for (const m of all) {
    const dx = Math.max(m.position.x - x, 0, x - (m.position.x + m.size.width));
    const dy = Math.max(m.position.y - y, 0, y - (m.position.y + m.size.height));
    const dist = Math.hypot(dx, dy);
    if (dist < bestDist) {
      best = m;
      bestDist = dist;
    }
  }
  return best;
}

/** Key of the monitor containing a physical desktop point. */
export async function keyOfMonitorAt(x: number, y: number): Promise<MonitorInfo | null> {
  const all = await availableMonitors();
  const m = monitorAt(all, x, y);
  if (!m) return null;
  return { key: monitorKey(m, all), label: monitorLabel(m), monitor: m };
}

export interface Target extends MonitorInfo {
  cursor: { x: number; y: number } | null;
}

/**
 * The monitor the mirror should appear on: the chosen one if it is connected, otherwise the
 * one under the cursor, otherwise the primary monitor.
 */
export async function resolveTargetMonitor(choice: string): Promise<Target | null> {
  const all = await availableMonitors();
  let cursor: Target["cursor"] = null;
  try {
    cursor = await cursorPosition();
  } catch {
    /* ignore */
  }

  let m: Monitor | null | undefined =
    choice === CURSOR_MONITOR ? null : all.find((o) => monitorKey(o, all) === choice);
  if (!m && cursor) m = monitorAt(all, cursor.x, cursor.y);
  m ??= (await primaryMonitor()) ?? all[0];
  if (!m) return null;
  return { key: monitorKey(m, all), label: monitorLabel(m), monitor: m, cursor };
}
