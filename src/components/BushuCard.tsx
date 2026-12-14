import { memo } from 'react';
import { ArrowUpRight, Check, Flame } from 'lucide-react';
import type { BushuItem } from '../types/bushu';
import { KanjiStrokeSvg } from './KanjiStrokeSvg';

interface BushuCardProps {
  item: BushuItem;
  isKnown: boolean;
  highlightRadical: boolean;
  onOpen: (id: string, triggerEl: HTMLElement | null) => void;
  onToggleKnown: (id: string) => void;
}

export const BushuCard = memo(function BushuCard({
  item,
  isKnown,
  highlightRadical,
  onOpen,
  onToggleKnown,
}: BushuCardProps) {
  const isLongRadical = item.radical.length > 5;
  const isMediumRadical = item.radical.length > 2 && item.radical.length <= 5;
  const remainingCount = Math.max(0, item.totalCount - item.examples.length);

  return (
    <article
      data-bushu-id={item.id}
      tabIndex={0}
      role="button"
      aria-label={`Buka detail bushu ${item.radical} (${item.reading})`}
      onClick={(e) => onOpen(item.id, e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(item.id, e.currentTarget);
        }
      }}
      className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 dark:focus-visible:ring-[#2DD4BF] dark:focus-visible:ring-offset-[#0B100F] ${
        isKnown
          ? 'border-[#0F766E]/50 bg-[#F4FBF9] shadow-xs hover:border-[#0F766E]/80 hover:shadow-md dark:border-[#2DD4BF]/40 dark:bg-[#11211E] dark:hover:border-[#2DD4BF]/70'
          : 'border-[#DCE4E0] bg-white shadow-xs hover:-translate-y-0.5 hover:border-[#0F766E]/45 hover:shadow-md dark:border-[#23302C] dark:bg-[#141C1A] dark:hover:border-[#2DD4BF]/45'
      }`}
    >
      {/* Subtle Top Accent Bar — vermilion for Wajib, jade for Hafal, clean neutral otherwise */}
      <div
        aria-hidden="true"
        className={`h-1 w-full shrink-0 ${
          isKnown
            ? 'bg-[#0F766E] dark:bg-[#2DD4BF]'
            : item.isHot
              ? 'bg-[#D94826] dark:bg-[#FB6D48]'
              : 'bg-[#DCE4E0] dark:bg-[#24322E]'
        }`}
      />

      <div className="flex flex-1 flex-col p-3 sm:p-4">
        {/* Top Meta Row */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1 font-[var(--font-mono)] text-[11px] text-[#5E716B] tabular-nums sm:gap-1.5 sm:text-xs dark:text-[#849993]">
            <span className="font-semibold text-[#111A17] dark:text-[#E2EBE8]">
              {item.displayNo}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate uppercase">{item.tierLabel}</span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {item.isHot && (
              <span
                title="Bushu Wajib"
                className="inline-flex items-center gap-0.5 font-sans text-[10px] font-bold tracking-wide text-[#D94826] uppercase sm:text-[11px] dark:text-[#FB6D48]"
              >
                <Flame className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">Wajib</span>
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleKnown(item.id);
              }}
              aria-pressed={isKnown}
              aria-label={
                isKnown
                  ? `Batalkan hafal bushu ${item.radical}`
                  : `Tandai bushu ${item.radical} sudah hafal`
              }
              title={isKnown ? 'Sudah hafal' : 'Tandai sudah hafal'}
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors sm:h-7 sm:w-7 sm:rounded-lg ${
                isKnown
                  ? 'border-[#0F766E] bg-[#0F766E] text-white dark:border-[#2DD4BF] dark:bg-[#2DD4BF] dark:text-[#071513]'
                  : 'border-[#D6E0DC] bg-transparent text-[#7C8F89] hover:border-[#0F766E] hover:text-[#0F766E] dark:border-[#2C3C37] dark:text-[#6E827C] dark:hover:border-[#2DD4BF] dark:hover:text-[#2DD4BF]'
              }`}
            >
              <Check className="h-3 w-3 stroke-[2.5] sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Centered Focal Radical & Reading — built cleanly for 2-column mobile + multi-column desktop */}
        <div className="my-2.5 flex flex-col items-center justify-center rounded-xl border border-[#E8EEEC] bg-[#F6F9F7] px-2 py-3 text-center sm:my-3 sm:py-4 dark:border-[#1E2B27] dark:bg-[#0E1513]">
          <div
            className={`font-[var(--font-jp)] leading-tight font-bold text-[#111A17] dark:text-[#F2F7F5] ${
              isLongRadical
                ? 'text-lg sm:text-xl'
                : isMediumRadical
                  ? 'text-2xl sm:text-3xl'
                  : 'text-3xl sm:text-4xl'
            }`}
            lang="ja"
          >
            {item.radical}
          </div>
          <div className="mt-1 max-w-full truncate font-[var(--font-display)] text-xs font-semibold text-[#0F766E] sm:text-sm dark:text-[#2DD4BF]">
            ({item.reading || '—'})
          </div>
          {item.nameId && (
            <div className="mt-0.5 max-w-full truncate text-[11px] font-medium text-[#5A6D67] dark:text-[#8CA09A]">
              {item.nameId}
            </div>
          )}
        </div>

        {/* Concise Description */}
        <p className="line-clamp-3 min-h-[2.75rem] text-[12px] leading-snug text-[#465953] sm:text-[13px] dark:text-[#98ABA5]">
          {item.description}
        </p>

        {/* Compact KanjiVG Examples */}
        <div className="mt-2.5 flex-1 space-y-1.5 border-t border-[#EBF0EE] pt-2.5 sm:mt-3 sm:space-y-2 sm:pt-3 dark:border-[#1E2A27]">
          {item.examples.map((ex, idx) => (
            <div
              key={`${ex.word}-${idx}`}
              className="flex items-center justify-between gap-1.5 text-xs sm:gap-2"
            >
              <span
                className="inline-flex shrink-0 items-center gap-0.5 font-[var(--font-jp)] font-medium text-[#111A17] dark:text-[#EFF4F2]"
                lang="ja"
              >
                {ex.segments.map((seg, sIdx) =>
                  seg.t === 'k' ? (
                    <KanjiStrokeSvg
                      key={sIdx}
                      strokes={seg.s}
                      char={seg.c}
                      size={21}
                      highlightRadical={highlightRadical}
                    />
                  ) : (
                    <span key={sIdx} className="text-[13px] leading-none sm:text-[15px]">
                      {seg.v}
                    </span>
                  ),
                )}
              </span>
              <span className="min-w-0 truncate text-right text-[11px] text-[#5A6D67] sm:text-xs dark:text-[#90A49E]">
                {ex.meaning}
              </span>
            </div>
          ))}
          {remainingCount > 0 && (
            <div className="pt-0.5 text-center text-[11px] italic text-[#6D8079] dark:text-[#7D918B]">
              +{remainingCount} contoh lagi…
            </div>
          )}
        </div>

        {/* Footer Metadata */}
        <div className="mt-3 flex items-center justify-between border-t border-[#EBF0EE] pt-2.5 text-[11px] sm:text-xs dark:border-[#1E2A27]">
          <span className="font-[var(--font-mono)] text-[#647771] tabular-nums dark:text-[#7D918B]">
            {item.totalCount} contoh
          </span>
          <span className="inline-flex items-center gap-0.5 font-semibold text-[#0F766E] transition-transform group-hover:translate-x-0.5 dark:text-[#2DD4BF]">
            <span>Detail</span>
            <ArrowUpRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
          </span>
        </div>
      </div>
    </article>
  );
});
