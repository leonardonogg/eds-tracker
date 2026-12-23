const YEAR_MONTH_PATTERN = /^(\d{4})-(\d{2})$/;

const monthLabelFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function parseYearMonth(yearMonth: string): { year: number; month: number } {
  const match = YEAR_MONTH_PATTERN.exec(yearMonth);
  if (!match) {
    throw new RangeError(`Invalid year-month format: "${yearMonth}". Expected YYYY-MM.`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new RangeError(`Invalid month in "${yearMonth}". Expected 01-12.`);
  }

  return { year, month };
}

function formatYearMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function toYearMonth(date: Date = new Date()): string {
  return formatYearMonth(date.getFullYear(), date.getMonth() + 1);
}

export function getMonthRange(yearMonth: string): {
  startDate: string;
  endDate: string;
} {
  const { year, month } = parseYearMonth(yearMonth);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();

  return {
    startDate: `${yearMonth}-01`,
    endDate: `${yearMonth}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function shiftMonth(yearMonth: string, delta: number): string {
  const { year, month } = parseYearMonth(yearMonth);
  if (!Number.isInteger(delta)) {
    throw new RangeError(`Month delta must be an integer, received ${delta}.`);
  }

  const totalMonths = year * 12 + (month - 1) + delta;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;

  return formatYearMonth(targetYear, targetMonth);
}

export function getAdjacentMonths(yearMonth: string, radius = 2): string[] {
  parseYearMonth(yearMonth);
  if (!Number.isInteger(radius) || radius < 0) {
    throw new RangeError(
      `Radius must be a non-negative integer, received ${radius}.`,
    );
  }

  const months: string[] = [];
  for (let offset = -radius; offset <= radius; offset += 1) {
    months.push(shiftMonth(yearMonth, offset));
  }
  return months;
}

export function formatMonthLabel(yearMonth: string): string {
  const { year, month } = parseYearMonth(yearMonth);
  return monthLabelFormatter.format(new Date(Date.UTC(year, month - 1, 1)));
}
