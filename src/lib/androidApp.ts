// The Android app (github.com/AuvroIslam/PeakChessMobile). Every release carries a copy of its APK
// named PeakChess.apk, so APP_DOWNLOAD always downloads the newest build.
// Pressing "Android app" anywhere opens the install sheet (components/AppModal.tsx); the download
// starts from there.
import { useEffect, useState } from "react";

const REPO = "AuvroIslam/PeakChessMobile";
export const APP_DOWNLOAD = `https://github.com/${REPO}/releases/latest/download/PeakChess.apk`;

/** No Android app on iPhone and iPad (iPadOS reports itself as a Mac with touch). */
export const IS_IOS =
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/* ---------------------------------------------------------------- the install sheet: open from anywhere */

let open = false;
const listeners = new Set<(o: boolean) => void>();
function set(o: boolean) {
  open = o;
  listeners.forEach((l) => l(o));
}
export const openAppModal = () => set(true);
export const closeAppModal = () => set(false);
export function useAppModalOpen(): boolean {
  const [o, setO] = useState(open);
  useEffect(() => {
    listeners.add(setO);
    return () => {
      listeners.delete(setO);
    };
  }, []);
  return o;
}

/** Click handler for links to APP_DOWNLOAD: show the sheet instead of downloading straight away. */
export function onAppLink(e: { preventDefault(): void; metaKey?: boolean; ctrlKey?: boolean }) {
  if (e.metaKey || e.ctrlKey) return; // opening the link in a new tab still works
  e.preventDefault();
  openAppModal();
}

/* ---------------------------------------------------------------- the newest release (version and size) */

export interface AppRelease {
  version: string;
  sizeMb: number | null;
}
let release: Promise<AppRelease | null> | null = null;
/** Version and APK size from GitHub, fetched once; null if GitHub can't be reached. */
export function latestRelease(): Promise<AppRelease | null> {
  release ??= fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { tag_name?: string; assets?: { name: string; size: number }[] } | null) => {
      if (!d?.tag_name) return null;
      const apk = d.assets?.find((a) => a.name === "PeakChess.apk");
      return { version: d.tag_name.replace(/^v/, ""), sizeMb: apk ? Math.round(apk.size / 1e6) : null };
    })
    .catch(() => null);
  return release;
}
