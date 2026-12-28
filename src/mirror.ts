import {
  cursorPosition,
  getCurrentWindow,
  LogicalSize,
  PhysicalPosition,
  type Monitor,
} from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { keyOfMonitorAt, resolveTargetMonitor } from "./monitors";
import { rememberPosition, savedPositionFor } from "./positions";
import { NATIVE_SHAPE } from "./platform";
import { randomBetween, resolveSize, type Settings } from "./settings";

/** Logical gap kept between the popup and the work-area edges. */
const EDGE_MARGIN = 24;
/** Logical inset of the visible mirror inside the window (room for the CSS shadow; see App.css). */
const CONTENT_INSET = NATIVE_SHAPE ? 0 : 14;
/** Window corner radii (NATIVE_SHAPE): normal rounded mirror, and the frame in adjust mode. */
const ROUNDED_RADIUS = 16;
const ADJUST_RADIUS = 8;
const FIRST_FRAME_TIMEOUT_MS = 5000;
/** How often the cursor is checked for hover-dismiss while the mirror is visible. */
const HOVER_POLL_MS = 80;
/** Pointer travel (CSS px) that turns a click into a drag. */
const DRAG_THRESHOLD = 4;
/** Adjust-position mode closes itself after this long, to never leave the camera on. */
const ADJUST_MAX_MS = 60_000;


interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const contains = (r: Rect, x: number, y: number) =>
  x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Free area for the window's top-left corner inside a monitor's work area (physical px). */
function freeArea(monitor: Monitor, windowPx: number) {
  const { position, size } = monitor.workArea;
  const margin = EDGE_MARGIN * monitor.scaleFactor;
  return {
    left: position.x + margin,
    top: position.y + margin,
    spanX: Math.max(0, size.width - windowPx - 2 * margin),
    spanY: Math.max(0, size.height - windowPx - 2 * margin),
  };
}

export type Phase = "idle" | "warming" | "visible";

export interface RunOptions {
  /**
   * Adjust-position mode (opened from Settings): the window takes focus so the drag cursor
   * shows, no hover-dismiss, stays until clicked (max 60 s).
   */
  adjust?: boolean;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
  target: { x: number; y: number } | null;
  frame: number;
}

/**
 * One popup cycle: camera on → wait for the first real frame → reveal → auto-dismiss → camera off.
 *
 * The OS window is shown (invisible and click-through) while the camera warms up,
 * because WebKit may refuse or freeze capture in a hidden window. The user sees nothing until
 * the first frame has rendered, so no black frame is ever visible.
 *
 * While visible: click closes it, dragging moves it and remembers the spot for that monitor.
 */
export class MirrorController {
  private stream: MediaStream | null = null;
  private dismissTimer: number | undefined;
  private hoverTimer: number | undefined;
  private phase: Phase = "idle";
  private adjust = false;
  private settings: Settings | null = null;
  /** Physical-pixel rect of the window, and the scale factor of its monitor. */
  private windowRect: Rect | null = null;
  private scale = 1;
  /** null = not yet known; false = cursor started inside, wait for it to leave first. */
  private hoverArmed: boolean | null = null;
  private drag: DragState | null = null;
  /**
   * Bumped by every run() and dismiss(). An async step that resumes with a different id
   * belongs to a popup that was dismissed meanwhile and must back out (e.g. stop a camera
   * stream that only arrived after the dismiss).
   */
  private runId = 0;
  /** Bumped by clearTimers() so an in-flight hover tick can't start a second poll loop. */
  private hoverGen = 0;
  private readonly win = getCurrentWindow();

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onPhase: (p: Phase, adjust: boolean) => void,
    /** Called after a drag with the monitor the mirror was dropped on. */
    private readonly onPositionSaved: (monitorKey: string) => void,
  ) {}

  get busy() {
    return this.phase !== "idle";
  }

  async run(settings: Settings, opts: RunOptions = {}): Promise<void> {
    if (this.busy) {
      // Adjust requested while a normal popup is up: just switch it to adjust mode.
      if (opts.adjust && this.phase === "visible") {
        this.adjust = true;
        this.settings = settings;
        if (!(await this.takeFocus(this.runId))) return; // dismissed meanwhile
        if (this.windowRect) await this.shapeWindow(settings, this.windowRect.w / this.scale);
        this.armTimers();
        this.onPhase(this.phase, true);
      }
      return;
    }
    const id = ++this.runId;
    const stale = () => this.runId !== id;
    this.adjust = Boolean(opts.adjust);
    this.settings = settings;
    this.setPhase("warming");
    try {
      await this.placeWindow(settings);
      if (stale()) return; // dismissed before the window was shown: nothing to undo
      await this.win.setIgnoreCursorEvents(true);
      await invoke("pin_mirror"); // float over full-screen Spaces (macOS)
      await this.win.show();
      if (stale()) return void this.hideIfIdle(); // dismiss() hid it before our show()

      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      if (stale()) {
        // dismiss() ran while the camera was starting: it had no stream to stop yet.
        stream.getTracks().forEach((t) => t.stop());
        return void this.hideIfIdle();
      }
      this.stream = stream;
      this.video.srcObject = stream;
      await waitForFirstFrame(this.video);
      if (stale()) return; // dismissed while warming up (dismiss() stopped this.stream)

      await this.win.setIgnoreCursorEvents(false);
      if (stale()) return;
      if (this.adjust && !(await this.takeFocus(id))) return;
      this.setPhase("visible");
      this.armTimers();
      await invoke("reveal_mirror");
    } catch (err) {
      if (stale()) return; // failure of a popup that is already gone; don't touch the new one
      console.error("[mirror] popup failed:", err);
      await this.dismiss();
    }
  }

  /** A stale run's show() may land after dismiss()'s hide(); hide again unless a new run took over. */
  private async hideIfIdle() {
    if (this.phase !== "idle") return;
    try {
      await this.win.hide();
    } catch (err) {
      console.error("[mirror] hide failed:", err);
    }
  }

  async dismiss(): Promise<void> {
    this.runId++;
    this.clearTimers();
    if (this.drag) cancelAnimationFrame(this.drag.frame);
    this.drag = null;
    this.windowRect = null;
    this.stopCamera(); // first, so the camera LED goes off immediately
    const wasAdjusting = this.adjust;
    this.adjust = false;
    this.setPhase("idle");
    try {
      await this.win.hide();
      // Back to never stealing focus for normal popups.
      if (wasAdjusting) await invoke("set_mirror_focusable", { focusable: false });
    } catch (err) {
      console.error("[mirror] hide failed:", err);
    }
  }

  stopCamera() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  /**
   * macOS only shows CSS cursors (move/grabbing) in a focused window, so adjust mode
   * temporarily makes the popup focusable. The user asked for it, so taking focus is fine.
   *
   * Returns false if popup `id` was dismissed meanwhile. Focusable is then switched off again,
   * because our "true" may have landed after dismiss()'s "false".
   */
  private async takeFocus(id: number): Promise<boolean> {
    try {
      await invoke("set_mirror_focusable", { focusable: true });
      if (this.runId === id) await this.win.setFocus();
    } catch (err) {
      console.warn("[mirror] could not focus for adjust mode:", err);
    }
    if (this.runId === id) return true;
    if (!this.adjust) {
      // (a newer adjust-mode popup still needs it)
      try {
        await invoke("set_mirror_focusable", { focusable: false });
      } catch (err) {
        console.error("[mirror] could not reset focusable:", err);
      }
    }
    await this.hideIfIdle();
    return false;
  }

  // ---------- click vs. drag ----------

  pointerDown(e: PointerEvent) {
    if (this.phase !== "visible" || e.button !== 0 || !this.windowRect) return;
    this.drag = {
      pointerId: e.pointerId,
      startX: e.screenX,
      startY: e.screenY,
      moved: false,
      target: null,
      frame: 0,
    };
  }

  pointerMove(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId || !this.windowRect) return;
    const dx = e.screenX - d.startX;
    const dy = e.screenY - d.startY;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      d.moved = true;
      this.clearTimers(); // don't vanish mid-drag
    }
    // screenX/Y are logical points; the window position is physical.
    d.target = {
      x: Math.round(this.windowRect.x + dx * this.scale),
      y: Math.round(this.windowRect.y + dy * this.scale),
    };
    if (!d.frame) {
      d.frame = requestAnimationFrame(() => {
        d.frame = 0;
        if (d.target && this.drag === d) {
          void this.win.setPosition(new PhysicalPosition(d.target.x, d.target.y));
        }
      });
    }
  }

  /** `cancelled` (pointercancel): the OS took the pointer away; that is not a click. */
  async pointerUp(e: PointerEvent, cancelled = false) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    this.drag = null;
    cancelAnimationFrame(d.frame);
    if (!d.moved) {
      if (!cancelled) {
        await this.dismiss(); // plain click
      } else if (this.phase === "visible") {
        this.hoverArmed = false; // cursor is on the mirror right now
        this.armTimers(); // the hover watch stops while a pointer is down
      }
      return;
    }
    if (d.target) await this.win.setPosition(new PhysicalPosition(d.target.x, d.target.y));
    try {
      await this.saveCurrentPosition();
    } catch (err) {
      console.error("[mirror] saving position failed:", err);
    }
    if (this.phase === "visible") {
      this.hoverArmed = false; // cursor is on the mirror right now
      this.armTimers();
    }
  }

  /** Store where the mirror now is, relative to the monitor it was dropped on. */
  private async saveCurrentPosition() {
    const [pos, size] = await Promise.all([this.win.outerPosition(), this.win.outerSize()]);
    const target = await keyOfMonitorAt(pos.x + size.width / 2, pos.y + size.height / 2);
    if (!target) return;
    const area = freeArea(target.monitor, size.width);
    rememberPosition(target.key, {
      fx: area.spanX ? (pos.x - area.left) / area.spanX : 0.5,
      fy: area.spanY ? (pos.y - area.top) / area.spanY : 0.5,
    });
    this.scale = target.monitor.scaleFactor;
    this.windowRect = { x: pos.x, y: pos.y, w: size.width, h: size.height };
    this.onPositionSaved(target.key);
  }

  // ---------- timers ----------

  private armTimers() {
    this.clearTimers();
    const s = this.settings;
    if (!s) return;
    const ms = this.adjust
      ? ADJUST_MAX_MS
      : randomBetween(s.minDurationSec, s.maxDurationSec) * 1000;
    this.dismissTimer = window.setTimeout(() => void this.dismiss(), ms);
    if (s.dismissOnHover && !this.adjust) this.startHoverWatch();
  }

  private clearTimers() {
    window.clearTimeout(this.dismissTimer);
    window.clearTimeout(this.hoverTimer);
    this.hoverGen++;
  }

  /**
   * The popup is non-focusable, so macOS does not deliver mouseenter to it.
   * Poll the global cursor position instead. If the cursor is already on the mirror,
   * only dismiss after it has left once and comes back.
   */
  private startHoverWatch() {
    const gen = this.hoverGen;
    const tick = async () => {
      if (gen !== this.hoverGen) return;
      if (this.phase !== "visible" || this.adjust || this.drag) return;
      const content = this.contentRect();
      if (!content) return;
      try {
        const c = await cursorPosition();
        if (gen !== this.hoverGen) return; // timers were cleared/re-armed while awaiting
        const inside = contains(content, c.x, c.y);
        if (this.hoverArmed === null) this.hoverArmed = !inside;
        else if (!inside) this.hoverArmed = true;
        if (inside && this.hoverArmed && this.phase === "visible" && !this.drag) {
          void this.dismiss();
          return;
        }
      } catch {
        return; // permission/platform issue: fall back to click-to-dismiss
      }
      this.hoverTimer = window.setTimeout(tick, HOVER_POLL_MS);
    };
    this.hoverTimer = window.setTimeout(tick, HOVER_POLL_MS);
  }

  private contentRect(): Rect | null {
    const r = this.windowRect;
    if (!r) return null;
    const inset = CONTENT_INSET * this.scale;
    return { x: r.x + inset, y: r.y + inset, w: r.w - 2 * inset, h: r.h - 2 * inset };
  }

  private setPhase(p: Phase) {
    this.phase = p;
    if (p !== "visible") this.hoverArmed = null;
    this.onPhase(p, this.adjust);
  }

  // ---------- placement ----------

  /** The window itself is the mirror's outline; in adjust mode it is the frame around it. */
  private async shapeWindow(settings: Settings, logicalSize: number) {
    if (!NATIVE_SHAPE) return;
    const radius = this.adjust
      ? ADJUST_RADIUS
      : settings.shape === "circle"
        ? logicalSize / 2
        : ROUNDED_RADIUS;
    await invoke("shape_mirror", { radius });
  }

  /**
   * Size the window for the target monitor, then place it at the remembered spot for that
   * monitor (placement "saved") or at a random spot that avoids the cursor.
   */
  private async placeWindow(settings: Settings) {
    const target = await resolveTargetMonitor(settings.monitor);
    if (!target) return;
    const { monitor, cursor } = target;
    const scale = monitor.scaleFactor;

    const logicalSize = resolveSize(settings, {
      width: monitor.workArea.size.width / scale,
      height: monitor.workArea.size.height / scale,
    });
    await this.win.setSize(new LogicalSize(logicalSize, logicalSize));
    await this.shapeWindow(settings, logicalSize);
    const px = Math.round(logicalSize * scale);
    const area = freeArea(monitor, px);

    const saved = settings.placement === "saved" ? savedPositionFor(target.key) : null;
    let rect: Rect = { x: area.left, y: area.top, w: px, h: px };
    if (saved) {
      rect.x = Math.round(area.left + saved.fx * area.spanX);
      rect.y = Math.round(area.top + saved.fy * area.spanY);
    } else {
      for (let attempt = 0; attempt < 12; attempt++) {
        rect = {
          x: Math.round(area.left + Math.random() * area.spanX),
          y: Math.round(area.top + Math.random() * area.spanY),
          w: px,
          h: px,
        };
        if (!cursor || !contains(rect, cursor.x, cursor.y)) break;
      }
    }
    await this.win.setPosition(new PhysicalPosition(rect.x, rect.y));
    this.windowRect = rect;
    this.scale = scale;
  }
}

/**
 * Resolve once the video has actually painted a frame (not just received metadata).
 *
 * Swiping between macOS Spaces briefly marks the page hidden; WebKit then pauses the video and
 * a pending play() rejects with AbortError. That is not a camera failure: keep waiting and
 * play again when the page is visible (the timeout still covers a camera that never delivers).
 */
function waitForFirstFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      video.removeEventListener("loadeddata", afterData);
      document.removeEventListener("visibilitychange", onVisibility);
      if (err) reject(err);
      else resolve();
    };
    const timeout = window.setTimeout(
      () => finish(new Error("camera did not produce a frame in time")),
      FIRST_FRAME_TIMEOUT_MS,
    );
    function afterData() {
      if ("requestVideoFrameCallback" in video) {
        video.requestVideoFrameCallback(() => finish());
      } else {
        requestAnimationFrame(() => requestAnimationFrame(() => finish()));
      }
    }
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) afterData();
    else video.addEventListener("loadeddata", afterData, { once: true });
    const play = () =>
      video.play().catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        finish(err ?? new Error("video.play() failed"));
      });
    function onVisibility() {
      if (document.visibilityState === "visible") void play();
    }
    document.addEventListener("visibilitychange", onVisibility);
    void play();
  });
}
