import type { StrokeTuple } from '../types/bushu';

interface KanjiStrokeSvgProps {
  strokes: StrokeTuple[];
  char: string;
  size?: number;
  highlightRadical?: boolean;
  /** Optional limit for interactive stroke-order playback (1..strokes.length) */
  visibleStrokeCount?: number;
  className?: string;
}

export function KanjiStrokeSvg({
  strokes,
  char,
  size = 32,
  highlightRadical = true,
  visibleStrokeCount,
  className = '',
}: KanjiStrokeSvgProps) {
  const limit =
    typeof visibleStrokeCount === 'number'
      ? Math.max(1, Math.min(visibleStrokeCount, strokes.length))
      : strokes.length;

  // Render context strokes before radical strokes so highlighted strokes remain crisp on top
  const ordered = strokes
    .map((tuple, idx) => ({ isRadical: tuple[0] === 1, d: tuple[1], idx }))
    .sort((a, b) => Number(a.isRadical) - Number(b.isRadical));

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center align-middle ${className}`}
      style={{ width: size, height: size }}
      aria-label={char}
      title={char}
    >
      <svg
        className="kv-svg h-full w-full"
        viewBox="0 0 109 109"
        role="img"
        aria-hidden="true"
      >
        {ordered.map((stroke) => {
          const isFuture = stroke.idx >= limit;
          let strokeClass = 'kv-stroke-uniform';
          if (isFuture) {
            strokeClass = 'kv-stroke-dim';
          } else if (highlightRadical) {
            strokeClass = stroke.isRadical ? 'kv-stroke-on' : 'kv-stroke-off';
          }
          return <path key={stroke.idx} className={strokeClass} d={stroke.d} />;
        })}
      </svg>
    </span>
  );
}
