import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatMonthLabel,
  getAdjacentMonths,
  shiftMonth,
} from '../../lib/months';

export interface MonthCarouselProps {
  activeMonth: string;
  isAllTime: boolean;
  onSelectMonth: (yearMonth: string) => void;
  onToggleAllTime: () => void;
}

const DISTANCE_OPACITY_CLASSES: Record<number, string> = {
  1: 'opacity-70 hover:opacity-100',
  2: 'opacity-35 hover:opacity-80',
};

export function MonthCarousel({
  activeMonth,
  isAllTime,
  onSelectMonth,
  onToggleAllTime,
}: MonthCarouselProps) {
  const visibleMonths = getAdjacentMonths(activeMonth, 2);

  return (
    <nav
      aria-label="Month selector"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface px-4 py-3"
    >
      <div className="flex flex-1 flex-wrap items-center justify-center gap-1.5 sm:gap-2">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => onSelectMonth(shiftMonth(activeMonth, -1))}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface-elevated text-text-secondary transition-colors hover:border-accent-cyan/40 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-1 sm:gap-2">
          {visibleMonths.map((yearMonth, index) => {
            const offset = index - 2;
            const distance = Math.abs(offset);
            const isActive = !isAllTime && distance === 0;
            const opacityClass =
              distance === 0
                ? isAllTime
                  ? 'opacity-60 hover:opacity-100'
                  : 'opacity-100'
                : (DISTANCE_OPACITY_CLASSES[distance] ?? 'opacity-35');

            return (
              <button
                key={yearMonth}
                type="button"
                aria-pressed={isActive}
                data-distance={distance}
                onClick={() => onSelectMonth(yearMonth)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all sm:px-3.5 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${opacityClass} ${
                  isActive
                    ? 'border-accent-cyan/60 bg-accent-cyan/15 text-accent-cyan'
                    : 'border-transparent text-text-secondary hover:border-border-subtle hover:bg-surface-elevated hover:text-text-primary'
                }`}
              >
                {formatMonthLabel(yearMonth)}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-label="Next month"
          onClick={() => onSelectMonth(shiftMonth(activeMonth, 1))}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface-elevated text-text-secondary transition-colors hover:border-accent-cyan/40 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        aria-pressed={isAllTime}
        onClick={onToggleAllTime}
        className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan ${
          isAllTime
            ? 'border-accent-cyan/60 bg-accent-cyan/15 text-accent-cyan'
            : 'border-border-subtle bg-surface-elevated text-text-secondary hover:border-accent-cyan/40 hover:text-text-primary'
        }`}
      >
        All
      </button>
    </nav>
  );
}
