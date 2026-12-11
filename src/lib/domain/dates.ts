/**
 * Calendar dates as "YYYY-MM-DD" strings (the same form Postgres `date`
 * columns use). Working with strings avoids time-zone drift: the database
 * decides what "today" is for the organisation (get_my_context().today).
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function ymd(value: string): [number, number, number] {
  const [y = 1970, m = 1, d = 1] = value.split("-").map(Number);
  return [y, m, d];
}

export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

/** "2026-12-05" → "05-12-2026"; anything else → "—". */
export function formatDate(value: string | null | undefined): string {
  if (!value || !isIsoDate(value.slice(0, 10))) return "—";
  return value.slice(0, 10).split("-").reverse().join("-");
}

export function addDays(value: string, days: number): string {
  const [y, m, d] = ymd(value);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/** "2026-12" → first and last day of that month. */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = ymd(month);
  const from = `${month}-01`;
  const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { from, to };
}

export function monthOf(value: string): string {
  return value.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = ymd(month);
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

export function monthLabel(month: string): string {
  const [y, m] = ymd(month);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Every date from `from` to `to`, inclusive. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Local clock time of a timestamp, e.g. "09:05". */
export function formatTime(value: string | null | undefined, timeZone?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
}

function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** A wall-clock date and time ("2026-12-05", "09:30") in `timeZone` → ISO timestamp. */
export function zonedToIso(date: string, time: string, timeZone: string): string {
  const [y, m, d] = ymd(date);
  const [hh = 0, mm = 0] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let utc = guess - zoneOffsetMs(guess, timeZone);
  utc = guess - zoneOffsetMs(utc, timeZone);
  return new Date(utc).toISOString();
}
