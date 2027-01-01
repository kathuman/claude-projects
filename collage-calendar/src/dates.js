// Calendar arithmetic: month grids, ISO weeks, Easter and the user's own dates. No DOM.
const DAY = 86400000;
const utc = (y, m, d) => new Date(Date.UTC(y, m, d)); // m is 0-based here and everywhere in this app
export const key = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
export const daysIn = (y, m) => utc(y, m + 1, 0).getUTCDate();
export const isLeap = (y) => daysIn(y, 1) === 29;
export const weekday = (y, m, d) => (utc(y, m, d).getUTCDay() + 6) % 7; // 0 = Monday

// The month i places after (y, m).
export function addMonths(y, m, i) { const n = y * 12 + m + i; return { y: Math.floor(n / 12), m: ((n % 12) + 12) % 12 }; }

// ISO 8601: the week belongs to the year that holds its Thursday.
export function isoWeek(y, m, d) {
  const th = new Date(utc(y, m, d).getTime() + (3 - weekday(y, m, d)) * DAY);
  return 1 + Math.floor((th - utc(th.getUTCFullYear(), 0, 1)) / DAY / 7);
}

// Weeks (Monday first) that cover a month; days of the neighbouring months are marked out.
export function monthGrid(y, m) {
  const first = weekday(y, m, 1), rows = Math.ceil((first + daysIn(y, m)) / 7), weeks = [];
  for (let r = 0; r < rows; r++) {
    const days = [];
    for (let c = 0; c < 7; c++) {
      const t = new Date(utc(y, m, 1).getTime() + (r * 7 + c - first) * DAY);
      days.push({ y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), out: t.getUTCMonth() !== m });
    }
    weeks.push({ no: isoWeek(days[0].y, days[0].m, days[0].d), days });
  }
  return weeks;
}

// Gregorian Easter Sunday (the anonymous algorithm, Meeus/Jones/Butcher).
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, n = Math.floor((a + 11 * h + 22 * l) / 451), t = h + l - 7 * n + 114;
  return { m: Math.floor(t / 31) - 1, d: (t % 31) + 1 };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function names(lang) {
  const f = (o) => new Intl.DateTimeFormat(lang, { ...o, timeZone: "UTC" });
  const mo = f({ month: "long" }), wd = f({ weekday: "long" });
  return {
    months: Array.from({ length: 12 }, (_, i) => cap(mo.format(utc(2027, i, 1)))),
    days: Array.from({ length: 7 }, (_, i) => cap(wd.format(utc(2027, 0, 4 + i)))), // 4 January 2027 is a Monday
  };
}

// The user's dates that fall on a day. Yearly dates repeat; birthdays with a birth year show the age reached.
// Someone born on 29 February is shown on the 28th in ordinary years.
export function eventsOn(events, y, m, d) {
  const out = [];
  for (const e of events) {
    if (e.kind === "once") { if (e.year === y && e.month === m && e.day === d) out.push({ name: e.name, kind: e.kind }); continue; }
    const day = e.month === 1 && e.day === 29 && !isLeap(y) ? 28 : e.day;
    if (e.month !== m || day !== d) continue;
    if (e.year && y < e.year) continue;
    const age = e.kind === "birthday" && e.year ? y - e.year : 0;
    out.push({ name: age > 0 ? `${e.name} ${age}` : e.name, kind: e.kind });
  }
  return out;
}
