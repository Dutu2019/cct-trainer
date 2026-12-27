import * as deck from "@letele/playing-cards";
import type { Card } from "@/lib/cards";

const SIZES = {
  sm: "w-10",
  md: "w-16 sm:w-20",
  lg: "w-20 sm:w-28",
  // Split hands: small enough for two hands side by side on a phone.
  split: "w-12 sm:w-16",
};

/** How far each card slides over the one before it. */
const OVERLAP: Record<keyof typeof SIZES, string> = {
  sm: "-ml-5",
  md: "-ml-8 sm:-ml-10",
  lg: "-ml-8 sm:-ml-10",
  split: "-ml-7 sm:-ml-9",
};

function componentName(card: Card): string {
  const r = card.rank;
  const rank = r === "A" || r === "J" || r === "Q" || r === "K" ? r.toLowerCase() : r;
  return `${card.suit}${rank}`;
}

/** One playing card. Pass `card={null}` for a face-down card. */
export function PlayingCard({
  card,
  size = "md",
  className = "",
}: {
  card: Card | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const Svg = card ? deck[componentName(card)] : deck.B2;
  return (
    <div
      className={`${SIZES[size]} aspect-[5/7] shrink-0 drop-shadow-md ${className}`}
      aria-label={card ? `${card.rank}${card.suit}` : "face-down card"}
    >
      <Svg style={{ width: "100%", height: "100%" }} />
    </div>
  );
}

/** A hand of overlapping cards. */
export function CardRow({
  cards,
  size = "md",
  hideSecond = false,
  overlap = true,
}: {
  cards: Card[];
  size?: keyof typeof SIZES;
  hideSecond?: boolean;
  overlap?: boolean;
}) {
  return (
    <div className="flex">
      {cards.map((c, i) => (
        <PlayingCard
          key={i}
          card={hideSecond && i === 1 ? null : c}
          size={size}
          className={i > 0 && overlap ? OVERLAP[size] : i > 0 ? "ml-2" : ""}
        />
      ))}
    </div>
  );
}
