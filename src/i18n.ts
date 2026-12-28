export type Language = "en" | "ko";

export const LANGUAGES: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "ko", label: "한국어" },
];

/** First-run default: follow the system language. */
export const systemLanguage = (): Language =>
  navigator.language.toLowerCase().startsWith("ko") ? "ko" : "en";

const en = {
  settingsTitle: "Mirror Therapy Settings",
  language: "Language",
  interval: "Popup interval (minutes)",
  duration: "Display duration (seconds)",
  to: "to",
  shape: "Mirror shape",
  shapeRounded: "Rounded square",
  shapeCircle: "Circle",
  display: "Display",
  cursorMonitor: "Monitor with the mouse cursor",
  notConnected: "(not connected)",
  notConnectedHint: "Not connected now: the mirror uses the monitor with the cursor.",
  position: "Position on that monitor",
  random: "Random",
  saved: "Where I dragged it",
  positionHint: [
    "Press ",
    "Adjust Position",
    " and drag the mirror where you want it. Each monitor remembers its own spot.",
  ] as [string, string, string],
  forgetSpots: "Forget saved spots",
  size: "Mirror size",
  sizeAuto: "Auto (fit screen)",
  sizeCustom: "Custom",
  showGuide: "Show dashed posture guide",
  dismissOnHover: "Dismiss when the mouse hovers over the mirror",
  reset: "Reset",
  adjust: "Adjust Position",
  close: "Close",
  save: "Save",
  savedOk: "Saved ✓",
  dragToMove: "Drag to move",
  clickWhenDone: "Click when done",
};

export type Strings = typeof en;

const ko: Strings = {
  settingsTitle: "거울치료 설정",
  language: "언어",
  interval: "표시 간격 (분)",
  duration: "표시 시간 (초)",
  to: "~",
  shape: "거울 모양",
  shapeRounded: "둥근 사각형",
  shapeCircle: "원형",
  display: "모니터",
  cursorMonitor: "마우스 커서가 있는 모니터",
  notConnected: "(연결 안 됨)",
  notConnectedHint: "지금 연결되어 있지 않아 마우스 커서가 있는 모니터에 표시됩니다.",
  position: "모니터 안에서의 위치",
  random: "무작위",
  saved: "드래그한 위치",
  positionHint: [
    "",
    "위치 조정",
    "을 누르고 거울을 원하는 곳으로 드래그하세요. 모니터마다 위치를 따로 기억합니다.",
  ],
  forgetSpots: "저장된 위치 지우기",
  size: "거울 크기",
  sizeAuto: "자동 (화면에 맞춤)",
  sizeCustom: "직접 설정",
  showGuide: "자세 가이드 점선 표시",
  dismissOnHover: "마우스를 올리면 거울 닫기",
  reset: "초기화",
  adjust: "위치 조정",
  close: "닫기",
  save: "저장",
  savedOk: "저장됨 ✓",
  dragToMove: "드래그해서 이동",
  clickWhenDone: "끝나면 클릭",
};

export const strings = (lang: Language): Strings => (lang === "ko" ? ko : en);
