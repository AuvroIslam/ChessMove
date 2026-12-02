// "Did you mean 0itijya?": shown when a linked username has been quiet for a month and a lookalike
// name (0/O, 1/l/I) is active. See findLookalike in src/lib/gameImport.ts.
import { useEffect, useState } from "react";
import { findLookalike, SITE_LABEL, type GameSite, type Lookalike } from "../lib/gameImport";
import { Note } from "./Workspace";

const when = (ms: number) => {
  if (!ms) return "a long time ago";
  const days = Math.floor((Date.now() - ms) / 86400000);
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return `in ${new Date(ms).toLocaleDateString(undefined, { month: "long", year: "numeric" })}`;
};

export function LookalikeHint({ site, name, onUse }: { site: GameSite; name?: string | null; onUse: (name: string) => void }) {
  const [hint, setHint] = useState<Lookalike | null>(null);
  useEffect(() => {
    setHint(null);
    if (!name) return;
    let live = true;
    void findLookalike(site, name).then((h) => live && setHint(h));
    return () => {
      live = false;
    };
  }, [site, name]);
  if (!hint || !name) return null;
  return (
    <Note tone="info" icon="info" title={`Did you mean ${hint.name}?`}>
      <span className="small">
        The {SITE_LABEL[site]} player <b>{hint.typed}</b> was last online {when(hint.typedAt)}, so these games are old. <b>{hint.name}</b> was online{" "}
        {when(hint.at)}.
      </span>
      <div style={{ marginTop: 10 }}>
        <button type="button" className="btn small primary" onClick={() => onUse(hint.name)}>
          Use {hint.name}
        </button>
      </div>
    </Note>
  );
}
