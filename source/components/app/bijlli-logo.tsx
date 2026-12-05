import { cx } from "@/utils/cx";

/**
 * The Bijlli wordmark: "Bi" and "ll" in the brand lime, "j" and the last "i"
 * in the text colour, with a lightning bolt as the dot of the "j". Built
 * from text and one inline path so it follows the theme in light and dark.
 * Slanted as a whole (skew, not the font's italic) so the bolt stays over the "j".
 */
export function BijlliLogo({ className }: { className?: string }) {
  return (
    <span
      className={cx("inline-flex -skew-x-[10deg] items-baseline font-sans text-[1.375rem] leading-none font-bold tracking-tight", className)}
      aria-label="Bijlli"
      role="img"
    >
      <span aria-hidden className="text-chart-lime-1">
        Bi
      </span>
      <BoltJ />
      <span aria-hidden className="text-chart-lime-1">
        ll
      </span>
      <span aria-hidden className="text-text-primary">
        i
      </span>
    </span>
  );
}

const BOLT = "M8 0 1.2 12.2h4.6L3.4 22 11 8.6H6.4L9.4 0Z";

/** A "j" whose dot is clipped off and replaced by a small bolt over the stem. */
function BoltJ() {
  return (
    <span aria-hidden className="relative inline-block text-text-primary">
      {/* Clip everything above the x-height: the stem and hook stay, the dot goes. */}
      <span className="inline-block [clip-path:inset(0.3em_-0.1em_-0.3em_-0.1em)]">j</span>
      <svg viewBox="0 0 12 22" className="absolute top-[0.07em] right-[0.025em] h-[0.3em] fill-current">
        <path d={BOLT} />
      </svg>
    </span>
  );
}

/** Just the bolt, in a lime circle, for small spaces. */
export function BijlliMark({ className }: { className?: string }) {
  return (
    <span
      className={cx("flex size-8 items-center justify-center rounded-full bg-button-ghost-background text-button-ghost-foreground", className)}
      aria-hidden
    >
      <svg viewBox="0 0 12 22" className="h-[18px] fill-current">
        <path d={BOLT} />
      </svg>
    </span>
  );
}
