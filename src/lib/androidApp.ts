// The Android app (github.com/AuvroIslam/PeakChessMobile). Every release carries a copy of its APK
// named PeakChess.apk, so this link always downloads the newest build.
export const APP_DOWNLOAD = "https://github.com/AuvroIslam/PeakChessMobile/releases/latest/download/PeakChess.apk";

/** No Android app on iPhone and iPad (iPadOS reports itself as a Mac with touch). */
export const IS_IOS =
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
