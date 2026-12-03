import { dateKey, today } from "./dates";

// One tree's photos or entries, sorted. Screens and the tree helpers ask
// for these many times per render — once per tree, and again inside sorts —
// and filtering every log each time made Home slow for a long-time student.
// So each list is grouped by tree once, the first time it's asked about, and
// kept for as long as that list is (state is replaced on every change, never
// edited in place, so a new list is a new grouping). Results are shared: in
// development they're frozen, so anything that sorts one in place fails in
// tests instead of quietly corrupting every later answer.
const EMPTY = /** @type {any[]} */ (/** @type {unknown} */ (Object.freeze([])));
const photoGroups = new WeakMap();
const entryGroups = new WeakMap();

function groupedBy(cache, list, compare) {
  let groups = cache.get(list);
  if (!groups) {
    groups = new Map();
    for (const r of list) {
      const g = groups.get(r.interestId);
      if (g) g.push(r); else groups.set(r.interestId, [r]);
    }
    for (const g of groups.values()) {
      g.sort(compare);
      if (import.meta.env.DEV) Object.freeze(g);
    }
    cache.set(list, groups);
  }
  return groups;
}

export function photosOf(photos, id) {
  return groupedBy(photoGroups, photos, byNewest).get(id) || EMPTY;
}

export function entriesOf(entries, id) {
  return groupedBy(entryGroups, entries, byEntryDate).get(id) || EMPTY;
}

export function byNewest(a, b) { return b.createdAt - a.createdAt; }

// One rest day is forgiven per rolling week. Not a purchase and not a
// stockpile — you can't bank them, and two misses close together still ends
// the streak, so showing up remains the thing that keeps it alive.
export const REST_EVERY_DAYS = 7;

// Walks back from today. A missed day is skipped rather than fatal, but only
// if the last skip was at least REST_EVERY_DAYS further back — so a genuine
// every-other-day pattern breaks, while one missed Tuesday doesn't.
//
// Rest days are *not* counted into the number: the streak is days actually
// logged. A rest day only keeps the chain connected across the gap.
export function streakDetail(dates) {
  var set = {};
  dates.forEach((d) => { set[d] = true; });
  var cur = new Date(); cur.setHours(0, 0, 0, 0);
  // a streak survives until today ends, so today being empty isn't a miss yet
  if (!set[dateKey(cur)]) cur.setDate(cur.getDate() - 1);

  var n = 0, walked = 0, lastRestAt = -Infinity;
  var restsAt = [];        // where rests were spent, as walk offsets
  var lastLoggedAt = -1;   // furthest-back day actually logged
  for (;;) {
    if (set[dateKey(cur)]) {
      n++;
      lastLoggedAt = walked;
    } else {
      if (n === 0) break;                                 // nothing to protect yet
      if (walked - lastRestAt < REST_EVERY_DAYS) break;   // too soon for another
      lastRestAt = walked;
      restsAt.push(walked);
    }
    walked++;
    cur.setDate(cur.getDate() - 1);
    if (walked > 3650) break;                             // a decade is plenty of guard
  }
  // The walk always ends by spending a rest on the day *after* the streak's
  // oldest entry and then hitting the day after that. That trailing rest
  // bridges nothing — it sits past the last logged day — so it isn't a rest
  // the user actually used, and counting it made an unbroken streak report
  // one.
  var used = restsAt.filter((at) => at < lastLoggedAt);
  return {
    streak: n,
    rests: used.length,
    restingNow: used.indexOf(0) >= 0 || used.indexOf(1) >= 0,
  };
}

export function streakOf(dates) {
  return streakDetail(dates).streak;
}

// The streak is unified across every hobby — logging any one of them today
// keeps it alive, the way Duolingo counts any lesson toward one streak.
export function globalStreak(entries, photos) {
  return globalStreakDetail(entries, photos).streak;
}

export function globalStreakDetail(entries, photos) {
  var dates = entries.map((e) => e.date).concat(photos.map((p) => dateKey(new Date(p.createdAt))));
  return streakDetail(dates);
}

// Hours are the headline number on every tree, summed from what each entry logged.
export function minutesOf(entries, id) {
  return entriesOf(entries, id).reduce((n, e) => n + (e.minutes || 0), 0);
}

export function fmtHours(mins) {
  if (!mins) return "0h";
  if (mins < 60) return mins + "m";
  var h = mins / 60;
  return (h < 10 ? Math.round(h * 10) / 10 : Math.round(h)) + "h";
}

// A length of time as it's said: "30m", "1h", "1h 30m". Exact, unlike
// fmtHours, which rounds for headline totals — this is for one session.
export function fmtDuration(mins) {
  const m = Math.max(0, Math.round(mins || 0));
  if (m < 60) return m + "m";
  return Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : "");
}

// Newest first across every hobby: by the day an entry is for, then by when
// it was written. entriesOf uses the same order within one hobby.
export function byEntryDate(a, b) {
  return a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt;
}

export { today };
