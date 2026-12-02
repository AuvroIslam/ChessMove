// The Android app's install sheet: what it is, three steps, and the download button. On a computer
// it also shows a QR code, so the APK can go straight to a phone. Opened by every "Android app" link
// (lib/androidApp.ts). Styles: src/styles/appModal.css (the frame is the prize modal's).
import "../styles/appModal.css";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import {
  APP_DOWNLOAD,
  closeAppModal,
  latestRelease,
  useAppModalOpen,
  type AppRelease,
} from "../lib/androidApp";

export function AppModal() {
  const open = useAppModalOpen();
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [rel, setRel] = useState<AppRelease | null>(null);
  const [started, setStarted] = useState(false);
  // a computer (mouse, no touch): the QR code is the useful way to get it onto a phone
  const desktop = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(hover: hover) and (pointer: fine)").matches,
    [],
  );

  useEffect(() => {
    if (!open) return;
    setStarted(false);
    dialog.current?.focus();
    let alive = true;
    void latestRelease().then((r) => alive && setRel(r));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeAppModal();
    window.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!open) return null;
  const meta = rel
    ? [`Version ${rel.version}`, rel.sizeMb ? `${rel.sizeMb} MB` : null]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <div
      className="prize-modal-scrim app-scrim"
      onMouseDown={(e) => e.target === e.currentTarget && closeAppModal()}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        className={`prize-modal app-modal ${desktop ? "wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <button
          className="prize-modal-close"
          onClick={closeAppModal}
          aria-label="Close"
        >
          <Icon name="close" size={20} />
        </button>
        <span className="prize-kicker">
          <Icon name="download" size={16} />
          Android app
        </span>
        <h2 id={titleId}>PeakChess on your phone</h2>
        <p className="app-lead">
          Same account, rating and leaderboard as the website. Free, for Android
          7.0 or newer.
        </p>

        <div className="app-body">
          {desktop && <Qr url={APP_DOWNLOAD} />}

          <ol className="app-steps">
            <li>
              <b>Download</b> the app{rel?.sizeMb ? ` (${rel.sizeMb} MB)` : ""}
              {desktop ? ", or scan the code with your phone" : ""}.
            </li>
            <li>
              <b>Open</b> the file. If Android asks, allow installing apps from
              your browser.
            </li>
            <li>
              <b>Sign in</b> with the account you use here.
            </li>
          </ol>
        </div>

        <div className="prize-modal-actions">
          <a
            href={APP_DOWNLOAD}
            className="btn primary"
            download
            onClick={() => setStarted(true)}
          >
            <Icon name={started ? "check" : "download"} size={17} />
            {started ? "Downloading…" : "Download the app"}
          </a>
          <button className="btn" onClick={closeAppModal}>
            {started ? "Done" : "Not now"}
          </button>
        </div>
        {meta && <span className="app-meta">{meta}</span>}
      </div>
    </div>
  );
}

/** A QR code drawn as one SVG path (the encoder is loaded only when this shows). */
function Qr({ url }: { url: string }) {
  const [path, setPath] = useState<{ d: string; n: number } | null>(null);
  useEffect(() => {
    let alive = true;
    void import("qrcode-generator").then(({ default: qrcode }) => {
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      const n = qr.getModuleCount();
      let d = "";
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++)
          if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
      if (alive) setPath({ d, n });
    });
    return () => {
      alive = false;
    };
  }, [url]);
  return (
    <div
      className="app-qr"
      aria-label="QR code for the app download"
      role="img"
    >
      {path ? (
        <svg
          viewBox={`-2 -2 ${path.n + 4} ${path.n + 4}`}
          shapeRendering="crispEdges"
        >
          <rect
            x={-2}
            y={-2}
            width={path.n + 4}
            height={path.n + 4}
            fill="#fff"
          />
          <path d={path.d} fill="#151412" />
        </svg>
      ) : null}
      <span>Scan to download on your phone</span>
    </div>
  );
}
