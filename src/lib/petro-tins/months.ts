/**
 * Months as PetroTins counts them: YYYY-MM in UTC, the same as the server that copies each
 * month's bills, so the page and the server never disagree about which month it is.
 */
export function monthOf(now: Date = new Date(), offset = 0): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1)).toISOString().slice(0, 7);
}

export function previousMonth(month: string): string {
  const [year, mm] = month.split('-').map(Number);
  return new Date(Date.UTC(year, mm - 2, 1)).toISOString().slice(0, 7);
}
