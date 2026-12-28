/**
 * macOS: the webview is opaque and the native window does the rounded outline, shadow and fade-in
 * (`overlay` in lib.rs), because a transparent webview needs a private API there.
 * Elsewhere the window is transparent and App.css does all of that.
 */
export const NATIVE_SHAPE = navigator.userAgent.includes("Macintosh");
