import { systemLanguage, type Language } from "./i18n";

export type MirrorShape = "rounded" | "circle";
export type SizeMode = "auto" | "custom";
export type Placement = "random" | "saved";

/** Bounds for the mirror window edge length, in logical pixels. */
export const MIN_SIZE = 160;
export const MAX_SIZE = 600;

export interface Settings {
  /** Random interval range between popups, in minutes. */
  minIntervalMin: number;
  maxIntervalMin: number;
  /** Random display duration range, in seconds. */
  minDurationSec: number;
  maxDurationSec: number;
  shape: MirrorShape;
  dismissOnHover: boolean;
  /** "auto" sizes the mirror relative to the screen it appears on. */
  sizeMode: SizeMode;
  /** Window edge length in logical pixels when sizeMode is "custom". */
  customSize: number;
  /** Dashed head-and-shoulders posture guide over the video. */
  showGuide: boolean;
  /** Which monitor: "cursor" (monitor with the mouse) or a monitor key from monitors.ts. */
  monitor: string;
  /** Random spot, or the position remembered from the last drag on that monitor. */
  placement: Placement;
  /** UI language (settings window, adjust label, tray menu). */
  language: Language;
}

export const DEFAULT_SETTINGS: Settings = {
  minIntervalMin: 15,
  maxIntervalMin: 45,
  minDurationSec: 5,
  maxDurationSec: 8,
  shape: "rounded",
  dismissOnHover: true,
  sizeMode: "auto",
  customSize: 300,
  showGuide: true,
  monitor: "cursor",
  placement: "random",
  language: "en",
};

export const SETTINGS_CHANGED_EVENT = "settings-changed";
const STORAGE_KEY = "mirror.settings.v1";
const WELCOMED_KEY = "mirror.welcomed.v1";

const clamp = (n: number, lo: number, hi: number) =>
  Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;

export function sanitize(s: Partial<Settings>): Settings {
  const m = { ...DEFAULT_SETTINGS, ...s };
  const minIntervalMin = clamp(Number(m.minIntervalMin), 1, 24 * 60);
  const minDurationSec = clamp(Number(m.minDurationSec), 2, 60);
  return {
    minIntervalMin,
    maxIntervalMin: clamp(Number(m.maxIntervalMin), minIntervalMin, 24 * 60),
    minDurationSec,
    maxDurationSec: clamp(Number(m.maxDurationSec), minDurationSec, 60),
    shape: m.shape === "circle" ? "circle" : "rounded",
    dismissOnHover: Boolean(m.dismissOnHover),
    sizeMode: m.sizeMode === "custom" ? "custom" : "auto",
    customSize: Math.round(clamp(Number(m.customSize), MIN_SIZE, MAX_SIZE)),
    showGuide: Boolean(m.showGuide),
    monitor: typeof m.monitor === "string" && m.monitor ? m.monitor : "cursor",
    placement: m.placement === "saved" ? "saved" : "random",
    // Settings saved before the language option existed: follow the system language.
    language: s.language === "ko" || s.language === "en" ? s.language : systemLanguage(),
  };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return sanitize(raw ? JSON.parse(raw) : {});
  } catch {
    return sanitize({});
  }
}

export function saveSettings(s: Settings): Settings {
  const clean = sanitize(s);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  return clean;
}

/** Never launched before: settings were neither shown automatically nor saved. */
export const isFirstRun = () =>
  localStorage.getItem(WELCOMED_KEY) === null && localStorage.getItem(STORAGE_KEY) === null;

export const markWelcomed = () => localStorage.setItem(WELCOMED_KEY, "1");

export const randomBetween = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

/** Auto size: ~28% of the shorter work-area side, so it scales with the display. */
export function resolveSize(s: Settings, workAreaLogical: { width: number; height: number }): number {
  const size =
    s.sizeMode === "custom"
      ? s.customSize
      : Math.round(Math.min(workAreaLogical.width, workAreaLogical.height) * 0.28);
  // Never larger than the screen allows.
  const fit = Math.min(workAreaLogical.width, workAreaLogical.height) - 48;
  return Math.max(MIN_SIZE, Math.min(MAX_SIZE, size, fit));
}
