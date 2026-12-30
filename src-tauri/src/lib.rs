use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State, WindowEvent, Wry,
};

/// Randomized trigger timer. Lives in Rust (not in the hidden webview) because
/// WebKit/WebView2 may throttle JS timers in hidden windows.
struct Scheduler {
    state: Mutex<SchedState>,
    cv: Condvar,
}

struct SchedState {
    paused: bool,
    min: Duration,
    max: Duration,
    deadline: Option<Instant>,
}

impl Scheduler {
    fn new() -> Self {
        Self {
            state: Mutex::new(SchedState {
                paused: false,
                min: Duration::from_secs(15 * 60),
                max: Duration::from_secs(45 * 60),
                deadline: None,
            }),
            cv: Condvar::new(),
        }
    }

    /// Pick the next random deadline (or clear it while paused) and wake the timer thread.
    fn reschedule(&self, st: &mut SchedState) {
        st.deadline = if st.paused {
            None
        } else {
            let (lo, hi) = (st.min.as_millis() as u64, st.max.as_millis() as u64);
            let ms = if hi > lo { fastrand::u64(lo..=hi) } else { lo };
            Some(Instant::now() + Duration::from_millis(ms))
        };
        self.cv.notify_all();
    }

    fn run(self: Arc<Self>, app: AppHandle) {
        let mut st = self.state.lock().unwrap();
        self.reschedule(&mut st);
        loop {
            match st.deadline {
                None => st = self.cv.wait(st).unwrap(),
                Some(deadline) => {
                    let now = Instant::now();
                    if now >= deadline {
                        self.reschedule(&mut st);
                        let _ = app.emit_to("main", "trigger-mirror", ());
                    } else {
                        st = self.cv.wait_timeout(st, deadline - now).unwrap().0;
                    }
                }
            }
        }
    }
}

/// Called by the frontend on startup and whenever settings change.
#[tauri::command]
fn update_schedule(scheduler: State<'_, Arc<Scheduler>>, min_minutes: f64, max_minutes: f64) {
    let min = min_minutes.max(0.1);
    let max = max_minutes.max(min);
    let mut st = scheduler.state.lock().unwrap();
    st.min = Duration::from_secs_f64(min * 60.0);
    st.max = Duration::from_secs_f64(max * 60.0);
    scheduler.reschedule(&mut st);
}

/// macOS full-screen support.
///
/// Since Ventura, only a *non-activating NSPanel* may appear over another app's
/// native full-screen Space; `alwaysOnTop` + `visibleOnAllWorkspaces` on a plain
/// NSWindow is not enough. Tauri creates a plain window (tao's `TaoWindow`), so at
/// startup we swap its class to `MirrorPanel`, a runtime subclass of NSPanel (the
/// same trick as the `tauri-nspanel` crate). The panel decides key-ness from
/// `PANEL_FOCUSABLE`, because tao's own `focusable` override lives on the old class.
///
/// The settings window becomes a plain NSPanel for the same reason: it can then open over a
/// full-screen app and take keyboard input without activating Mirror, which would make macOS
/// switch to another Space.
#[cfg(target_os = "macos")]
mod overlay {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::OnceLock;

    use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder, Sel};
    use objc2::{sel, ClassType};
    use objc2_app_kit::{
        NSAnimatablePropertyContainer, NSAnimationContext, NSColor, NSPanel, NSWindow,
        NSWindowCollectionBehavior as B, NSWindowStyleMask,
    };

    static PANEL_FOCUSABLE: AtomicBool = AtomicBool::new(false);

    unsafe extern "C-unwind" fn can_become_key(_this: &AnyObject, _cmd: Sel) -> Bool {
        Bool::new(PANEL_FOCUSABLE.load(Ordering::Relaxed))
    }
    unsafe extern "C-unwind" fn can_become_main(_this: &AnyObject, _cmd: Sel) -> Bool {
        Bool::NO
    }

    struct ClassRef(&'static AnyClass);
    unsafe impl Send for ClassRef {}
    unsafe impl Sync for ClassRef {}

    fn panel_class() -> &'static AnyClass {
        static CLS: OnceLock<ClassRef> = OnceLock::new();
        CLS.get_or_init(|| {
            let mut b = ClassBuilder::new(c"MirrorPanel", NSPanel::class())
                .expect("MirrorPanel class already registered");
            unsafe {
                b.add_method(
                    sel!(canBecomeKeyWindow),
                    can_become_key as unsafe extern "C-unwind" fn(_, _) -> _,
                );
                b.add_method(
                    sel!(canBecomeMainWindow),
                    can_become_main as unsafe extern "C-unwind" fn(_, _) -> _,
                );
            }
            ClassRef(b.register())
        })
        .0
    }

    fn with_ns_window(window: &tauri::WebviewWindow, f: impl FnOnce(&NSWindow) + Send + 'static) {
        let Ok(ptr) = window.ns_window() else { return };
        let ptr = ptr as usize;
        let _ = window.run_on_main_thread(move || {
            // SAFETY: Tauri's live NSWindow (never deallocated), used on the main thread.
            f(unsafe { &*(ptr as *const NSWindow) })
        });
    }

    /// Swap a Tauri window's class to `panel` (NSPanel or a subclass) and make it non-activating.
    fn become_panel(ns: &NSWindow, panel: &'static AnyClass) {
        unsafe {
            let obj = ns as *const NSWindow as *mut AnyObject;
            let current = (*obj).class();
            if current.name() != panel.name() {
                // Never swap to a class with a bigger instance than was allocated.
                if panel.instance_size() > current.instance_size() {
                    eprintln!("[mirror] NSPanel larger than {:?}; full-screen overlay disabled", current.name());
                    return;
                }
                objc2::ffi::object_setClass(obj, panel);
            }
            ns.setStyleMask(ns.styleMask() | NSWindowStyleMask::NonactivatingPanel);
            ns.setHidesOnDeactivate(false);
        }
    }

    /// One-time: turn the mirror window into a non-activating panel.
    pub fn make_panel(window: &tauri::WebviewWindow) {
        with_ns_window(window, |ns| {
            become_panel(ns, panel_class());
            // Only the rounded content (see `set_shape`) is drawn; the shadow follows its outline.
            ns.setOpaque(false);
            ns.setBackgroundColor(Some(&NSColor::clearColor()));
            ns.setHasShadow(true);
        });
        pin(window);
    }

    /// One-time: let the settings window open in the current Space, full-screen ones included,
    /// floating above other apps but below the mirror.
    pub fn make_settings_panel(window: &tauri::WebviewWindow) {
        with_ns_window(window, |ns| {
            become_panel(ns, NSPanel::class());
            ns.setCollectionBehavior(B::MoveToActiveSpace | B::FullScreenAuxiliary);
            ns.setLevel(3); // NSFloatingWindowLevel
        });
    }

    /// Clip the (opaque) webview to a rounded rect or circle. A transparent webview would need the
    /// private `drawsBackground` key, which the App Store does not allow.
    pub fn set_shape(window: &tauri::WebviewWindow, radius: f64) {
        with_ns_window(window, move |ns| {
            let Some(view) = ns.contentView() else { return };
            view.setWantsLayer(true);
            if let Some(layer) = view.layer() {
                layer.setCornerRadius(radius);
                layer.setMasksToBounds(true);
            }
            ns.invalidateShadow();
        });
    }

    fn fade_to(ns: &NSWindow, alpha: f64, seconds: f64) {
        NSAnimationContext::beginGrouping();
        NSAnimationContext::currentContext().setDuration(seconds);
        ns.animator().setAlphaValue(alpha);
        NSAnimationContext::endGrouping();
    }

    /// The first camera frame is painted: fade the window in.
    pub fn reveal(window: &tauri::WebviewWindow) {
        with_ns_window(window, |ns| {
            ns.invalidateShadow();
            fade_to(ns, 1.0, 0.16);
        });
    }

    /// Every show: join all Spaces incl. full-screen ones, sit above full-screen apps, and stay
    /// invisible until `reveal` (WebKit keeps running the page at alpha 0, unlike a hidden window).
    pub fn pin(window: &tauri::WebviewWindow) {
        with_ns_window(window, |ns| {
            ns.setCollectionBehavior(
                B::CanJoinAllSpaces | B::FullScreenAuxiliary | B::Stationary | B::IgnoresCycle,
            );
            ns.setLevel(25); // NSStatusWindowLevel
            fade_to(ns, 0.0, 0.0); // also cancels a fade-in that is still running
            ns.setAlphaValue(0.0);
        });
    }

    pub fn set_focusable(focusable: bool) {
        PANEL_FOCUSABLE.store(focusable, Ordering::Relaxed);
    }
}

#[tauri::command]
fn pin_mirror(app: AppHandle) {
    #[cfg(target_os = "macos")]
    if let Some(window) = app.get_webview_window("main") {
        overlay::pin(&window);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

/// macOS: round the mirror window's corners (`radius` in logical px). Elsewhere CSS does it.
#[tauri::command]
fn shape_mirror(app: AppHandle, radius: f64) {
    #[cfg(target_os = "macos")]
    if let Some(window) = app.get_webview_window("main") {
        overlay::set_shape(&window, radius);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, radius);
}

/// macOS: fade the mirror window in once the camera delivers. Elsewhere CSS does it.
#[tauri::command]
fn reveal_mirror(app: AppHandle) {
    #[cfg(target_os = "macos")]
    if let Some(window) = app.get_webview_window("main") {
        overlay::reveal(&window);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

/// Adjust mode needs keyboard/cursor focus; normal popups must never take it.
#[tauri::command]
fn set_mirror_focusable(app: AppHandle, focusable: bool) {
    #[cfg(target_os = "macos")]
    overlay::set_focusable(focusable);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_focusable(focusable);
    }
}

/// Tray menu items + current UI language ("en" | "ko"), relabelled by `set_language`.
struct Tray {
    lang: Mutex<String>,
    trigger: MenuItem<Wry>,
    pause: MenuItem<Wry>,
    settings: MenuItem<Wry>,
    quit: MenuItem<Wry>,
}

fn pause_label(lang: &str, paused: bool) -> &'static str {
    match (lang, paused) {
        ("ko", false) => "일시정지",
        ("ko", true) => "다시 시작",
        (_, false) => "Pause",
        (_, true) => "Resume",
    }
}

impl Tray {
    fn relabel(&self, paused: bool) {
        let lang = self.lang.lock().unwrap().clone();
        let ko = lang == "ko";
        let _ = self.trigger.set_text(if ko { "지금 거울 보기" } else { "Trigger Now" });
        let _ = self.pause.set_text(pause_label(&lang, paused));
        let _ = self.settings.set_text(if ko { "설정…" } else { "Settings…" });
        let _ = self.quit.set_text(if ko { "종료" } else { "Quit" });
    }
}

/// Called by the mirror window on startup and when the language setting changes.
#[tauri::command]
fn set_language(tray: State<'_, Tray>, scheduler: State<'_, Arc<Scheduler>>, lang: String) {
    *tray.lang.lock().unwrap() = if lang == "ko" { "ko".into() } else { "en".into() };
    let paused = scheduler.state.lock().unwrap().paused;
    tray.relabel(paused);
}

fn show_settings(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("settings") {
        let _ = window.center();
        // macOS: show() already gives the panel keyboard focus. set_focus() would also activate
        // the app, and that switches away from a full-screen Space.
        let _ = window.show();
        #[cfg(not(target_os = "macos"))]
        let _ = window.set_focus();
    }
}

/// macOS started the app as a login item (read once in setup, see `opened_as_login_item`).
struct OpenedAtLogin(bool);

/// Whether the event that launched the app says it was opened as a login item.
/// Only valid while the app is launching, i.e. in setup.
#[cfg(target_os = "macos")]
fn opened_as_login_item() -> bool {
    use objc2_foundation::NSAppleEventManager;
    const PROP_DATA: u32 = u32::from_be_bytes(*b"prdt"); // keyAEPropData
    const LOGIN_ITEM: u32 = u32::from_be_bytes(*b"lgit"); // keyAELaunchedAsLogInItem
    NSAppleEventManager::sharedAppleEventManager()
        .currentAppleEvent()
        .and_then(|event| event.paramDescriptorForKeyword(PROP_DATA))
        .is_some_and(|data| data.enumCodeValue() == LOGIN_ITEM)
}

/// Called by the settings page once it has rendered. A menu bar app shows nothing when it is
/// opened, so show the settings, except when it starts by itself at login.
#[tauri::command]
fn settings_ready(app: AppHandle, opened_at_login: State<'_, OpenedAtLogin>) {
    if !opened_at_login.0 {
        show_settings(&app);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let scheduler = Arc::new(Scheduler::new());

    #[cfg(target_os = "macos")]
    let opened_at_login = opened_as_login_item;
    #[cfg(not(target_os = "macos"))]
    let opened_at_login = || false;

    tauri::Builder::default()
        .manage(scheduler.clone())
        .invoke_handler(tauri::generate_handler![
            update_schedule,
            pin_mirror,
            shape_mirror,
            reveal_mirror,
            set_mirror_focusable,
            set_language,
            settings_ready
        ])
        // Closing any window hides it instead of quitting the tray app.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .setup(move |app| {
            app.manage(OpenedAtLogin(opened_at_login()));

            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                if let Some(window) = app.get_webview_window("main") {
                    overlay::make_panel(&window);
                }
                if let Some(window) = app.get_webview_window("settings") {
                    overlay::make_settings_panel(&window);
                }
            }

            let trigger_i = MenuItem::with_id(app, "trigger", "Trigger Now", true, None::<&str>)?;
            let pause_i = MenuItem::with_id(app, "pause", "Pause", true, None::<&str>)?;
            let settings_i = MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&trigger_i, &pause_i, &settings_i, &quit_i])?;
            // Managed right away: the mirror webview may call `set_language` before setup ends.
            app.manage(Tray {
                lang: Mutex::new("en".into()),
                trigger: trigger_i,
                pause: pause_i,
                settings: settings_i,
                quit: quit_i,
            });

            let tray_scheduler = scheduler.clone();
            let builder = TrayIconBuilder::with_id("main-tray");
            // macOS menu bar: monochrome template image (auto light/dark).
            // Elsewhere: the full-color app icon.
            #[cfg(target_os = "macos")]
            let builder = builder
                .icon_templated(tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?);
            #[cfg(not(target_os = "macos"))]
            let builder = builder.icon(app.default_window_icon().unwrap().clone());

            builder
                .tooltip("Mirror Therapy")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "trigger" => {
                        // Restart the random countdown so the next popup isn't right after this one.
                        let mut st = tray_scheduler.state.lock().unwrap();
                        tray_scheduler.reschedule(&mut st);
                        drop(st);
                        let _ = app.emit_to("main", "trigger-mirror", ());
                    }
                    "pause" => {
                        let mut st = tray_scheduler.state.lock().unwrap();
                        st.paused = !st.paused;
                        let paused = st.paused;
                        tray_scheduler.reschedule(&mut st);
                        drop(st);
                        app.state::<Tray>().relabel(paused);
                        let _ = app.emit_to("main", "paused-changed", paused);
                    }
                    "settings" => show_settings(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            let handle = app.handle().clone();
            let sched = scheduler.clone();
            std::thread::spawn(move || sched.run(handle));

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, _event| {
            // Opened again (Finder, Spotlight) while already running.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                show_settings(_app);
            }
        });
}
