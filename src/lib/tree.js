import { keyDays, today, dateKey } from "./dates";
import { entriesOf, photosOf } from "./derived";

// A hobby is a living tree. It grows each time you show up, and slowly dies if
// left alone. Both are derived — nothing extra is stored except an optional
// `revivedAt` timestamp set when the user pays coins to bring a dead tree back.

export const REVIVE_COST = 20;

// Wilt thresholds, in days since the last time you tended it.
const WILT = 7;   // getting dry
const BARE = 14;  // dropping leaves
const DEAD = 30;  // gone

// The most recent day this tree was tended: a log, a photo, a revive, or —
// for a brand-new tree with nothing yet — the day it was planted.
// Both lists come newest first, so only their first item can be the latest.
export function lastActiveDay(interest, entries, photos) {
  const days = [];
  const [latestEntry] = entriesOf(entries, interest.id);
  const [latestPhoto] = photosOf(photos, interest.id);
  if (latestEntry) days.push(keyDays(latestEntry.date));
  if (latestPhoto) days.push(keyDays(dateKey(new Date(latestPhoto.createdAt))));
  if (interest.revivedAt) days.push(keyDays(dateKey(new Date(interest.revivedAt))));
  if (!days.length) days.push(keyDays(dateKey(new Date(interest.createdAt || Date.now()))));
  return Math.max(...days);
}

export function daysIdle(interest, entries, photos) {
  return keyDays(today()) - lastActiveDay(interest, entries, photos);
}

// How long ago this tree was planted — independent of activity, so it keeps
// counting even on a healthy, freshly-tended tree.
export function daysPlanted(interest) {
  const planted = keyDays(dateKey(new Date((interest && interest.createdAt) || Date.now())));
  return Math.max(0, keyDays(today()) - planted);
}

// 0 seed → 4 full tree, by how many times you've shown up (entries + photos).
// Each stage asks for one more log than the last — 5 to sprout, then 6, 7,
// and 8 more to go from young tree to full tree — so growth visibly slows
// down the bigger the tree gets, the way a real one does.
const STAGE_COSTS = [5, 6, 7, 8]; // cost to go from stage N to N+1
const STAGE_THRESHOLDS = STAGE_COSTS.reduce((acc, cost) => {
  acc.push((acc[acc.length - 1] || 0) + cost);
  return acc;
}, /** @type {number[]} */ ([])); // [5, 11, 18, 26]

export function treeStage(interest, entries, photos) {
  const acts = entriesOf(entries, interest.id).length + photosOf(photos, interest.id).length;
  for (let stage = STAGE_THRESHOLDS.length; stage >= 1; stage--) {
    if (acts >= STAGE_THRESHOLDS[stage - 1]) return stage;
  }
  return 0;
}

// How many more logs until this tree reaches its next stage — used to show
// "3 more to go" type progress instead of just the stage name.
export function actsToNextStage(interest, entries, photos) {
  const acts = entriesOf(entries, interest.id).length + photosOf(photos, interest.id).length;
  const next = STAGE_THRESHOLDS.find((n) => n > acts);
  return next === undefined ? 0 : next - acts;
}

// Where a tree is between two stages, for a progress bar: logs so far, the
// count its current stage began at, and the count the next stage needs —
// null once it is fully grown, when the bar simply stays full.
export function stageProgress(interest, entries, photos) {
  const acts = entriesOf(entries, interest.id).length + photosOf(photos, interest.id).length;
  const stage = treeStage(interest, entries, photos);
  const from = stage === 0 ? 0 : STAGE_THRESHOLDS[stage - 1];
  const to = stage < STAGE_THRESHOLDS.length ? STAGE_THRESHOLDS[stage] : null;
  const ratio = to === null ? 1 : (acts - from) / (to - from);
  return { acts, stage, from, to, ratio };
}

// The stage-by-stage story of how this tree got here: one frame per stage
// it has actually reached, each dated to the log that pushed it over that
// stage's threshold (or, for stage 0, the day it was planted). Feeds the
// "watch it grow" replay — a fixed-length animation regardless of how many
// logs there are, since it always has at most 5 frames (stage 0 through 4).
export function growthTimeline(interest, entries, photos) {
  const acts = [];
  entriesOf(entries, interest.id).forEach((e) => acts.push(e.date));
  photosOf(photos, interest.id).forEach((p) => acts.push(dateKey(new Date(p.createdAt))));
  acts.sort();

  const plantedDate = dateKey(new Date((interest && interest.createdAt) || Date.now()));
  const frames = [{ stage: 0, date: plantedDate }];
  let stage = 0;
  acts.forEach((date, idx) => {
    const count = idx + 1;
    while (stage < STAGE_THRESHOLDS.length && count >= STAGE_THRESHOLDS[stage]) {
      stage++;
      frames.push({ stage, date });
    }
  });
  return frames;
}

// Days left before this tree dies — 0 once it already has. The banner and
// the reminder both read this rather than recomputing the DEAD threshold,
// so "a few days before" stays one number in one place.
export function daysUntilDeath(interest, entries, photos) {
  return Math.max(0, DEAD - daysIdle(interest, entries, photos));
}

// The window in which we warn. Wide enough to be actionable (a weekend can
// pass without the app being opened), narrow enough not to nag from day one.
export const DYING_SOON_DAYS = 5;

export function isDyingSoon(interest, entries, photos) {
  const left = daysUntilDeath(interest, entries, photos);
  return left > 0 && left <= DYING_SOON_DAYS;
}

export function treeHealth(interest, entries, photos) {
  const idle = daysIdle(interest, entries, photos);
  if (idle >= DEAD) return "dead";
  if (idle >= BARE) return "bare";
  if (idle >= WILT) return "wilting";
  return "healthy";
}

// Every hobby has a species and a leaf colour — chosen when the tree is
// planted (see TreeSheet), or picked deterministically from its id for older
// trees that predate the picker, so nothing ever looks unset.
export const SPECIES = ["oak", "willow", "pine", "birch", "maple", "cherry", "cypress", "palm", "bamboo"];

export const LEAF_COLORS = {
  green:  ["#63C489", "#2E9E63"],
  red:    ["#F2836B", "#C0503A"],
  gold:   ["#F2C25E", "#C4922A"],
  purple: ["#C48CE0", "#8C58B8"],
};

function hashOf(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

export function speciesOf(interest) {
  const id = (interest && interest.id) || "";
  return SPECIES[hashOf(id) % SPECIES.length];
}

export function leafColorOf(interest) {
  const id = (interest && interest.id) || "";
  const keys = Object.keys(LEAF_COLORS);
  return keys[hashOf("l" + id) % keys.length];
}

export const STAGE_KEY = ["stgSeed", "stgSprout", "stgSapling", "stgYoung", "stgFull"];
export const HEALTH_KEY = { healthy: "hlHealthy", wilting: "hlWilting", bare: "hlBare", dead: "hlDead" };
