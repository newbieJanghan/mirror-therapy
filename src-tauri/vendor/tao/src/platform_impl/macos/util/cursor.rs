// Copyright 2014-2021 The winit contributors
// Copyright 2021-2023 Tauri Programme within The Commons Conservancy
// SPDX-License-Identifier: Apache-2.0

use objc2::{msg_send, rc::Retained, runtime::Sel, AllocAnyThread, ClassType};
use objc2_app_kit::{NSCursor, NSImage};
use objc2_foundation::{ns_string, NSData, NSDictionary, NSNumber, NSObject, NSPoint, NSString};
use std::{ffi::CString, sync::OnceLock};

use crate::window::CursorIcon;

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct CustomCursor(pub(crate) Retained<NSCursor>);

// SAFETY: NSCursor is immutable and thread-safe
// TODO(madsmtm): Put this logic in objc2-app-kit itself
unsafe impl Send for CustomCursor {}
unsafe impl Sync for CustomCursor {}

#[derive(Default)]
pub enum Cursor {
  #[default]
  Default,
  Native(&'static str),
}

impl From<CursorIcon> for Cursor {
  fn from(cursor: CursorIcon) -> Self {
    // See native cursors at https://developer.apple.com/documentation/appkit/nscursor?language=objc.
    match cursor {
      CursorIcon::Default => Cursor::Default,
      CursorIcon::Arrow => Cursor::Native("arrowCursor"),
      CursorIcon::Hand => Cursor::Native("pointingHandCursor"),
      CursorIcon::Grab => Cursor::Native("openHandCursor"),
      CursorIcon::Grabbing => Cursor::Native("closedHandCursor"),
      CursorIcon::Text => Cursor::Native("IBeamCursor"),
      CursorIcon::VerticalText => Cursor::Native("IBeamCursorForVerticalLayout"),
      CursorIcon::Copy => Cursor::Native("dragCopyCursor"),
      CursorIcon::Alias => Cursor::Native("dragLinkCursor"),
      CursorIcon::NotAllowed | CursorIcon::NoDrop => Cursor::Native("operationNotAllowedCursor"),
      CursorIcon::ContextMenu => Cursor::Native("contextualMenuCursor"),
      CursorIcon::Crosshair => Cursor::Native("crosshairCursor"),
      CursorIcon::EResize => Cursor::Native("resizeRightCursor"),
      CursorIcon::NResize => Cursor::Native("resizeUpCursor"),
      CursorIcon::WResize => Cursor::Native("resizeLeftCursor"),
      CursorIcon::SResize => Cursor::Native("resizeDownCursor"),
      CursorIcon::EwResize | CursorIcon::ColResize => Cursor::Native("resizeLeftRightCursor"),
      CursorIcon::NsResize | CursorIcon::RowResize => Cursor::Native("resizeUpDownCursor"),

      // MIRROR PATCH: these used private NSCursor selectors (`_windowResize…Cursor`, …) or cursor
      // files inside a system framework. Use the closest public cursor instead.
      CursorIcon::Move | CursorIcon::AllScroll => Cursor::Native("openHandCursor"),
      CursorIcon::Cell => Cursor::Native("crosshairCursor"),
      CursorIcon::Help
      | CursorIcon::ZoomIn
      | CursorIcon::ZoomOut
      | CursorIcon::NeResize
      | CursorIcon::NwResize
      | CursorIcon::SeResize
      | CursorIcon::SwResize
      | CursorIcon::NeswResize
      | CursorIcon::NwseResize
      | CursorIcon::Wait
      | CursorIcon::Progress => Cursor::Native("arrowCursor"),
    }
  }
}

impl Cursor {
  pub unsafe fn load(&self) -> Option<Retained<NSCursor>> {
    match self {
      Cursor::Default => None,
      Cursor::Native(cursor_name) => {
        let sel = Sel::register(&CString::new(*cursor_name).unwrap());
        let cursor: Retained<NSCursor> = msg_send![class!(NSCursor), performSelector: sel];
        Some(cursor)
      }
    }
  }
}

pub(crate) fn invisible_cursor() -> Retained<NSCursor> {
  // 16x16 GIF data for invisible cursor
  // You can reproduce this via ImageMagick.
  // $ convert -size 16x16 xc:none cursor.gif
  static CURSOR_BYTES: &[u8] = &[
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x10, 0x00, 0x10, 0x00, 0xf0, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
    0x10, 0x00, 0x10, 0x00, 0x00, 0x02, 0x0e, 0x84, 0x8f, 0xa9, 0xcb, 0xed, 0x0f, 0xa3, 0x9c, 0xb4,
    0xda, 0x8b, 0xb3, 0x3e, 0x05, 0x00, 0x3b,
  ];

  fn new_invisible() -> Retained<NSCursor> {
    // TODO: Consider using `dataWithBytesNoCopy:`
    let data = NSData::with_bytes(CURSOR_BYTES);
    let image = NSImage::initWithData(NSImage::alloc(), &data).unwrap();
    let hotspot = NSPoint::new(0.0, 0.0);
    NSCursor::initWithImage_hotSpot(NSCursor::alloc(), &image, hotspot)
  }

  // Cache this for efficiency
  static CURSOR: OnceLock<CustomCursor> = OnceLock::new();
  CURSOR
    .get_or_init(|| CustomCursor(new_invisible()))
    .0
    .clone()
}
