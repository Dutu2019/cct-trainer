/**
 * Side view of a dealing shoe (cards left to deal) and the discard tray
 * (cards already played), drawn to scale so decks remaining can be judged
 * by eye like at a real table. `marks` adds a ruler in whole decks as a
 * training aid.
 */
export function Shoe({
  decks,
  remaining,
  marks = false,
  className = "",
}: {
  decks: number;
  remaining: number;
  marks?: boolean;
  className?: string;
}) {
  const total = decks * 52;
  const played = total - remaining;
  // Shoe geometry
  const shoeX = 20;
  const shoeLen = 250;
  const stackLen = (remaining / total) * shoeLen;
  const cardH = 70;
  const shoeY = 40;
  const stackStart = shoeX + shoeLen - stackLen;
  // Tray geometry
  const trayX = 320;
  const trayW = 70;
  const trayH = 120;
  const trayBottom = 140;
  const discardH = (played / total) * trayH;

  const shoeStripes = Math.max(0, Math.round(stackLen / 3));
  const trayStripes = Math.max(0, Math.round(discardH / 3));

  return (
    <svg viewBox="0 0 410 170" className={className} role="img" aria-label="Shoe and discard tray">
      {/* shoe body */}
      <path
        d={`M${shoeX - 8} ${shoeY - 10} L${shoeX + shoeLen + 6} ${shoeY - 10} L${shoeX + shoeLen + 6} ${shoeY + cardH + 8} L${shoeX + 8} ${shoeY + cardH + 8} Z`}
        fill="#1f2937"
        stroke="#0b0f17"
        strokeWidth={2}
      />
      <rect x={shoeX} y={shoeY} width={shoeLen} height={cardH} fill="#111827" />
      {/* cards in shoe: stacked on their edges, leaning toward the mouth */}
      {stackLen > 0 && (
        <g>
          <rect x={stackStart} y={shoeY + 2} width={stackLen} height={cardH - 4} fill="#f5f0e1" />
          {Array.from({ length: shoeStripes }, (_, i) => (
            <line
              key={i}
              x1={stackStart + i * 3}
              x2={stackStart + i * 3}
              y1={shoeY + 2}
              y2={shoeY + cardH - 2}
              stroke="#d6cfba"
              strokeWidth={0.6}
            />
          ))}
          {/* weight block that pushes the cards */}
          <rect x={stackStart - 14} y={shoeY + 6} width={12} height={cardH - 12} rx={2} fill="#9ca3af" />
        </g>
      )}
      {/* mouth with the red top card */}
      <path d={`M${shoeX + shoeLen + 6} ${shoeY - 10} l26 22 v${cardH - 4} l-26 4 Z`} fill="#374151" />
      <rect x={shoeX + shoeLen} y={shoeY + 2} width={4} height={cardH - 4} fill="#b91c1c" opacity={remaining > 0 ? 1 : 0} />
      {/* ruler */}
      {marks &&
        Array.from({ length: decks + 1 }, (_, i) => {
          const x = shoeX + shoeLen - (i / decks) * shoeLen;
          return (
            <g key={i}>
              <line x1={x} x2={x} y1={shoeY + cardH + 10} y2={shoeY + cardH + 18} stroke="#e5e7eb" strokeWidth={1} />
              <text x={x} y={shoeY + cardH + 30} fontSize={10} fill="#e5e7eb" textAnchor="middle">
                {i}
              </text>
            </g>
          );
        })}

      {/* discard tray */}
      <rect x={trayX - 4} y={trayBottom - trayH - 4} width={trayW + 8} height={trayH + 8} rx={3} fill="#1f2937" stroke="#0b0f17" strokeWidth={2} />
      <rect x={trayX} y={trayBottom - trayH} width={trayW} height={trayH} fill="#111827" />
      {discardH > 0 && (
        <g>
          <rect x={trayX + 2} y={trayBottom - discardH} width={trayW - 4} height={discardH} fill="#f5f0e1" />
          {Array.from({ length: trayStripes }, (_, i) => (
            <line
              key={i}
              x1={trayX + 2}
              x2={trayX + trayW - 2}
              y1={trayBottom - i * 3}
              y2={trayBottom - i * 3}
              stroke="#d6cfba"
              strokeWidth={0.6}
            />
          ))}
        </g>
      )}
      {marks &&
        Array.from({ length: decks + 1 }, (_, i) => {
          const y = trayBottom - (i / decks) * trayH;
          return (
            <g key={i}>
              <line x1={trayX + trayW + 6} x2={trayX + trayW + 12} y1={y} y2={y} stroke="#e5e7eb" strokeWidth={1} />
              <text x={trayX + trayW + 15} y={y + 3} fontSize={9} fill="#e5e7eb">
                {i}
              </text>
            </g>
          );
        })}
    </svg>
  );
}
