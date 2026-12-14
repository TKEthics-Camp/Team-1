import { entriesOf, photosOf } from "./derived";
import { today, dateKey } from "./dates";

// No days chosen means "every day" (also keeps existing trees, which predate
// this field, reminding as before).
export function isScheduledToday(it) {
  return !it.days || !it.days.length || it.days.includes(new Date().getDay());
}

// Whether this tree got a journal entry or a photo today. A photo is a log
// too, everywhere else in the app, so it has to count here as well.
export function loggedToday(it, entries, photos) {
  const day = today();
  return entriesOf(entries, it.id).some((e) => e.date === day)
    || photosOf(photos, it.id).some((p) => dateKey(new Date(p.createdAt)) === day);
}

// A nudge is due for the rest of the day if today is one of the chosen
// days, nothing was logged for that tree today, and the user hasn't waved it
// off (either for the whole day, or snoozed until some later timestamp —
// see UIContext's snoozeNudge).
export function dueNudges(interests, entries, photos, dismissed) {
  var nowMs = Date.now();
  return interests.filter((it) => {
    var d = dismissed[it.id];
    if (d === today()) return false; // dismissed for the whole day
    if (typeof d === "number" && d > nowMs) return false; // snoozed until later
    if (!isScheduledToday(it)) return false;
    return !loggedToday(it, entries, photos);
  });
}

// Plain-text summary for the one system notification a day covering
// everything still due (see dueNudges — day of week only, no time of day).
export function nudgeText(due, nameOf, t) {
  if (due.length === 1) return nameOf(due[0]) + " — " + t("nudgeSolo");
  return t("nudgeManyTitle") + ": " + due.map(nameOf).join(", ");
}
