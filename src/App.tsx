import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { LANGUAGES, strings, type Language } from "./i18n";
import { MirrorController, type Phase } from "./mirror";
import { CURSOR_MONITOR, listMonitors, type MonitorInfo } from "./monitors";
import { clearPositions, hasSavedPositions } from "./positions";
import {
  DEFAULT_SETTINGS,
  MAX_SIZE,
  MIN_SIZE,
  SETTINGS_CHANGED_EVENT,
  isFirstRun,
  loadSettings,
  markWelcomed,
  saveSettings,
  sanitize,
  type Settings,
} from "./settings";
import "./App.css";

/** Settings window → mirror window: show the mirror in adjust-position mode. */
const ADJUST_EVENT = "adjust-mirror";

const pushSchedule = (s: Settings) =>
  invoke("update_schedule", { minMinutes: s.minIntervalMin, maxMinutes: s.maxIntervalMin });

/** Tray menu labels live in Rust. */
const pushLanguage = (lang: Language) => invoke("set_language", { lang });

/** The floating webcam popup (window label "main"). */
export function MirrorView() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controllerRef = useRef<MirrorController | null>(null);
  const settingsRef = useRef<Settings>(loadSettings());
  const [phase, setPhase] = useState<Phase>("idle");
  const [adjusting, setAdjusting] = useState(false);
  const [shape, setShape] = useState(settingsRef.current.shape);
  const [showGuide, setShowGuide] = useState(settingsRef.current.showGuide);
  const [lang, setLang] = useState(settingsRef.current.language);
  const t = strings(lang);

  useEffect(() => {
    const controller = new MirrorController(
      videoRef.current!,
      (p, isAdjusting) => {
        setPhase(p);
        setAdjusting(isAdjusting);
      },
      // A drag means "put it here": switch to the remembered position, and if a specific
      // monitor was chosen, follow the mirror to the monitor it was dropped on.
      (monitorKey) => {
        const cur = settingsRef.current;
        const next = saveSettings({
          ...cur,
          placement: "saved",
          monitor: cur.monitor === CURSOR_MONITOR ? CURSOR_MONITOR : monitorKey,
        });
        settingsRef.current = next;
        void emitTo("settings", SETTINGS_CHANGED_EVENT, next);
      },
    );
    controllerRef.current = controller;
    void pushSchedule(settingsRef.current);
    void pushLanguage(settingsRef.current.language);

    const unlisten = Promise.all([
      listen("trigger-mirror", () => void controller.run(settingsRef.current)),
      listen(ADJUST_EVENT, () => void controller.run(settingsRef.current, { adjust: true })),
      listen<boolean>("paused-changed", (e) => {
        if (e.payload) void controller.dismiss();
      }),
      listen<Settings>(SETTINGS_CHANGED_EVENT, (e) => {
        const prev = settingsRef.current;
        const next = sanitize(e.payload);
        settingsRef.current = next;
        setShape(next.shape);
        setShowGuide(next.showGuide);
        setLang(next.language);
        if (prev.language !== next.language) void pushLanguage(next.language);
        // Only restart the countdown when the interval itself changed (not on every drag/save).
        if (prev.minIntervalMin !== next.minIntervalMin || prev.maxIntervalMin !== next.maxIntervalMin) {
          void pushSchedule(next);
        }
      }),
    ]);
    const stop = () => controller.stopCamera();
    window.addEventListener("beforeunload", stop);

    return () => {
      window.removeEventListener("beforeunload", stop);
      void unlisten.then((fns) => fns.forEach((f) => f()));
      void controller.dismiss();
    };
  }, []);

  return (
    <div
      className={`stage ${phase === "visible" ? "is-visible" : ""} ${adjusting ? "is-adjusting" : ""}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        controllerRef.current?.pointerDown(e.nativeEvent);
      }}
      onPointerMove={(e) => controllerRef.current?.pointerMove(e.nativeEvent)}
      onPointerUp={(e) => void controllerRef.current?.pointerUp(e.nativeEvent)}
      onPointerCancel={(e) => void controllerRef.current?.pointerUp(e.nativeEvent, true)}
    >
      <div className={`mirror mirror--${shape}`}>
        <video ref={videoRef} className="mirror__video" autoPlay muted playsInline />
        {showGuide && <PostureGuide />}
      </div>
      {adjusting && (
        <>
          {/* Dashed frame = the window bounds that get saved; label sits outside the mirror shape. */}
          <div className="adjust-frame" />
          <div className="adjust-label">
            <strong>{t.dragToMove}</strong>
            <span>{t.clickWhenDone}</span>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Dashed head-and-shoulders outline: line your head and shoulders up with it.
 * Drawn in a 100×100 box that scales with the mirror; strokes stay a constant pixel width.
 */
function PostureGuide() {
  return (
    <svg className="guide" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {/* eye level */}
      <line x1="10" y1="36" x2="90" y2="36" className="guide__level" />
      {/* head */}
      <ellipse cx="50" cy="38" rx="15" ry="19" />
      {/* neck + shoulders */}
      <path d="M43 56 L43 63 C30 65 17 70 12 84 L9 100 M57 56 L57 63 C70 65 83 70 88 84 L91 100" />
    </svg>
  );
}

/** The settings window (window label "settings"). */
export function SettingsView() {
  const [form, setForm] = useState<Settings>(loadSettings);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const savedTimer = useRef<number | undefined>(undefined);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [hasPositions, setHasPositions] = useState(hasSavedPositions);
  const t = strings(form.language);

  useEffect(() => {
    document.documentElement.lang = form.language;
    void getCurrentWindow().setTitle(t.settingsTitle);
  }, [form.language, t.settingsTitle]);

  // First launch: a menu bar app shows nothing by itself, so open the settings once.
  useEffect(() => {
    if (!isFirstRun()) return;
    invoke("open_settings")
      .then(markWelcomed)
      .catch((err) => console.error("[settings] opening on first launch failed:", err));
  }, []);

  useEffect(() => {
    const refreshMonitors = () =>
      listMonitors()
        .then(setMonitors)
        .catch((err) => console.error("[settings] listing monitors failed:", err));
    // Reload from storage and re-scan displays each time the window is reopened.
    const onFocus = () => {
      setForm(loadSettings());
      setHasPositions(hasSavedPositions());
      void refreshMonitors();
    };
    void refreshMonitors();
    window.addEventListener("focus", onFocus);
    // Dragging the mirror changes placement/monitor; reflect that without losing other edits.
    const unlisten = listen<Settings>(SETTINGS_CHANGED_EVENT, (e) => {
      setForm((f) => ({ ...f, placement: e.payload.placement, monitor: e.payload.monitor }));
      setHasPositions(hasSavedPositions());
    });
    return () => {
      window.removeEventListener("focus", onFocus);
      void unlisten.then((f) => f());
    };
  }, []);

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSaveState("idle");
    setForm((f) => ({ ...f, [key]: value }));
  };

  async function save() {
    setSaveState("saving");
    const clean = saveSettings(form);
    setForm(clean);
    await emitTo("main", SETTINGS_CHANGED_EVENT, clean);
    setSaveState("saved");
    window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSaveState("idle"), 1600);
  }

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault();
    await save();
  }

  /** Language applies right away: store just that field and tell the mirror (tray labels). */
  async function changeLanguage(language: Language) {
    setForm((f) => ({ ...f, language }));
    const stored = saveSettings({ ...loadSettings(), language });
    await emitTo("main", SETTINGS_CHANGED_EVENT, stored);
  }

  /** Save, then show the mirror in adjust mode to check size/guide and drag it into place. */
  async function adjustPosition() {
    await save();
    await emitTo("main", ADJUST_EVENT);
  }

  const selectedMissing =
    form.monitor !== CURSOR_MONITOR && !monitors.some((m) => m.key === form.monitor);

  const num = (key: "minIntervalMin" | "maxIntervalMin" | "minDurationSec" | "maxDurationSec") => (
    <input
      type="number"
      min={1}
      value={form[key]}
      onChange={(e) => update(key, e.currentTarget.valueAsNumber)}
    />
  );

  return (
    <form className="settings" onSubmit={onSubmit}>
      <h1>{t.settingsTitle}</h1>

      <fieldset>
        <legend>{t.language}</legend>
        <select
          value={form.language}
          onChange={(e) => void changeLanguage(e.currentTarget.value as Language)}
        >
          {LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </fieldset>

      <fieldset>
        <legend>{t.interval}</legend>
        <div className="range">
          {num("minIntervalMin")} <span>{t.to}</span> {num("maxIntervalMin")}
        </div>
      </fieldset>

      <fieldset>
        <legend>{t.duration}</legend>
        <div className="range">
          {num("minDurationSec")} <span>{t.to}</span> {num("maxDurationSec")}
        </div>
      </fieldset>

      <fieldset>
        <legend>{t.shape}</legend>
        <div className="choices">
          {(["rounded", "circle"] as const).map((s) => (
            <label key={s}>
              <input
                type="radio"
                name="shape"
                checked={form.shape === s}
                onChange={() => update("shape", s)}
              />
              {s === "rounded" ? t.shapeRounded : t.shapeCircle}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{t.display}</legend>
        <select value={form.monitor} onChange={(e) => update("monitor", e.currentTarget.value)}>
          <option value={CURSOR_MONITOR}>{t.cursorMonitor}</option>
          {monitors.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
          {selectedMissing && (
            <option value={form.monitor}>{form.monitor} {t.notConnected}</option>
          )}
        </select>
        {selectedMissing && (
          <p className="hint">{t.notConnectedHint}</p>
        )}
      </fieldset>

      <fieldset>
        <legend>{t.position}</legend>
        <div className="choices">
          <label>
            <input
              type="radio"
              name="placement"
              checked={form.placement === "random"}
              onChange={() => update("placement", "random")}
            />
            {t.random}
          </label>
          <label>
            <input
              type="radio"
              name="placement"
              checked={form.placement === "saved"}
              onChange={() => update("placement", "saved")}
            />
            {t.saved}
          </label>
        </div>
        <p className="hint">
          {t.positionHint[0]}
          <b>{t.positionHint[1]}</b>
          {t.positionHint[2]}{" "}
          {hasPositions && (
            <button
              type="button"
              className="link"
              onClick={() => {
                clearPositions();
                setHasPositions(false);
              }}
            >
              {t.forgetSpots}
            </button>
          )}
        </p>
      </fieldset>

      <fieldset>
        <legend>{t.size}</legend>
        <div className="choices">
          <label>
            <input
              type="radio"
              name="sizeMode"
              checked={form.sizeMode === "auto"}
              onChange={() => update("sizeMode", "auto")}
            />
            {t.sizeAuto}
          </label>
          <label>
            <input
              type="radio"
              name="sizeMode"
              checked={form.sizeMode === "custom"}
              onChange={() => update("sizeMode", "custom")}
            />
            {t.sizeCustom}
          </label>
        </div>
        <div className="slider" aria-disabled={form.sizeMode !== "custom"}>
          <input
            type="range"
            min={MIN_SIZE}
            max={MAX_SIZE}
            step={10}
            disabled={form.sizeMode !== "custom"}
            value={form.customSize}
            onChange={(e) => update("customSize", e.currentTarget.valueAsNumber)}
          />
          <span>{form.customSize}px</span>
        </div>
      </fieldset>

      <label className="toggle">
        <input
          type="checkbox"
          checked={form.showGuide}
          onChange={(e) => update("showGuide", e.currentTarget.checked)}
        />
        {t.showGuide}
      </label>

      <label className="toggle">
        <input
          type="checkbox"
          checked={form.dismissOnHover}
          onChange={(e) => update("dismissOnHover", e.currentTarget.checked)}
        />
        {t.dismissOnHover}
      </label>

      <div className="actions">
        <button
          type="button"
          onClick={() => setForm((f) => ({ ...DEFAULT_SETTINGS, language: f.language }))}
        >
          {t.reset}
        </button>
        <button type="button" onClick={() => void adjustPosition()}>
          {t.adjust}
        </button>
        <span className="status" />
        <button type="button" onClick={() => void getCurrentWindow().hide()}>
          {t.close}
        </button>
        <button
          type="submit"
          className={`primary ${saveState === "saved" ? "is-saved" : ""}`}
          disabled={saveState === "saving"}
        >
          {saveState === "saved" ? t.savedOk : t.save}
        </button>
      </div>
    </form>
  );
}
