// "White to move" / "Black to move" as a solid chip in the side's own colour, so the player sees at a
// glance who they are playing for (a white pill with a white disc, or a black pill with a black disc).
export function TurnChip({ side, text, size = "md" }: { side: "white" | "black"; text?: string; size?: "sm" | "md" }) {
  const name = side === "white" ? "White" : "Black";
  return (
    <span className={`turn-chip ${side} ${size}`} data-side={side}>
      <span className="turn-chip-disc" aria-hidden />
      {text ?? `${name} to move`}
    </span>
  );
}
