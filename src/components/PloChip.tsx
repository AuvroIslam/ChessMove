import "../styles/pages/runs.css";

/**
 * The player's rating, shown like a crosstable number: "1520 PLO", with "?" while it is provisional.
 * `delta` adds the last change ("+14" green, "-9" red). `size="big"` is for lobby and result cards.
 */
export function PloChip({
  plo,
  provisional = false,
  delta,
  size = "normal",
  label = "PLO",
  className,
}: {
  plo: number | null | undefined;
  provisional?: boolean;
  delta?: number | null;
  size?: "small" | "normal" | "big";
  label?: string | null;
  className?: string;
}) {
  const value = typeof plo === "number" && Number.isFinite(plo) ? Math.round(plo) : null;
  const title =
    value === null
      ? "Your rating appears after you sign in"
      : provisional
        ? `Your PLO is ${value}. The "?" means it is still settling: play a few more matches.`
        : `Your PLO is ${value}`;
  return (
    <span className={`plo-chip plo-${size} ${className ?? ""}`} title={title}>
      <span className="plo-num">
        {value ?? "----"}
        {provisional && value !== null && <span className="plo-q">?</span>}
      </span>
      {label && <span className="plo-label">{label}</span>}
      {typeof delta === "number" && delta !== 0 && (
        <span className={`plo-delta ${delta > 0 ? "up" : "down"}`}>
          {delta > 0 ? "+" : "-"}
          {Math.abs(Math.round(delta))}
        </span>
      )}
    </span>
  );
}
