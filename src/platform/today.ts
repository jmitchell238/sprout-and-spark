/** The device's local calendar date as 'YYYY-MM-DD'. The sim never reads the clock. */
export function localDateString(now: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function today(): string {
  return localDateString(new Date());
}
