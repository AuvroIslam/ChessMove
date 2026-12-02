// "Show best move": one labelled switch for practice and game review. It is a setting
// (settings.showBest), so it stays on across moves, visits and, when signed in, devices.
import { updateSettings, useSettings } from "../lib/settings";
import { Icon } from "./Icon";

export function BestMoveSwitch({ detail }: { detail?: React.ReactNode }) {
  const { showBest } = useSettings();
  return (
    <button type="button" role="switch" aria-checked={showBest} className={`best-switch ${showBest ? "on" : ""}`} onClick={() => updateSettings({ showBest: !showBest })}>
      <Icon name="hint" size={17} />
      <span className="grow">
        Show best move
        {showBest && detail ? <span className="best-switch-detail">{detail}</span> : null}
      </span>
      <span className="best-switch-track" aria-hidden="true" />
    </button>
  );
}
