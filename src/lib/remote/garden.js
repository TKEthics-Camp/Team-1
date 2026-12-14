// The signed-in student's own trees, entries and photos: push, delete, pull.
import { supabase } from "../supabase";
import {
  interestToRow, rowToInterest, entryToRow, rowToEntry, photoToRow, rowToPhoto,
} from "./rows";
import { clearBucket } from "./media";

// Every push is fire-and-forget from the caller's perspective (writes
// already landed locally first — local-first means the UI never waits on
// the network) — but each one does report back whether it actually landed
// (true/false), so StoreContext's tracked wrappers know when to mark a
// record as still needing a retry. Failures are always logged either way.

// Columns each table only has once its own migration has been applied —
// not necessarily in the order those migrations were written, since
// nothing forces them to actually be run in order (a project can easily
// have a newer one applied but not an older one).
const INTEREST_OPTIONAL_COLUMNS = ["deleted_at", "days", "species", "leaf_color", "revived_at"];
const ENTRY_OPTIONAL_COLUMNS = ["deleted_at", "shared_to_feed", "audio_path", "audio_ms"];
const PHOTO_OPTIONAL_COLUMNS = ["deleted_at", "updated_at"];

// PGRST204 means PostgREST doesn't recognize one of the columns in the
// payload, and names exactly which one in its message — so this drops
// only that column and retries, then asks again, instead of guessing a
// fixed order to fall back through. A project missing an older migration
// but not a newer one (columns don't always land in the order they were
// written) would otherwise lose whatever the guessed order got wrong,
// silently, on every single save.
async function upsertWithFallback(table, row, optionalColumns) {
  let candidate = row;
  for (;;) {
    const { error } = await supabase.from(table).upsert(candidate);
    if (!error) return true;
    const missing = error.code === "PGRST204" && error.message && error.message.match(/'([^']+)' column/);
    const col = missing && missing[1];
    if (!col || !(col in candidate) || !optionalColumns.includes(col)) {
      console.error(`Sync (${table}) failed:`, error);
      return false;
    }
    const next = { ...candidate };
    delete next[col];
    candidate = next;
  }
}

export async function pushInterest(rec, userId) {
  return upsertWithFallback("interests", interestToRow(rec, userId), INTEREST_OPTIONAL_COLUMNS);
}

export async function deleteRemoteInterest(id) {
  const { error } = await supabase.from("interests").delete().eq("id", id);
  if (error) console.error("Sync (delete interest) failed:", error);
}

export async function pushEntry(rec) {
  const row = entryToRow(rec);
  return upsertWithFallback("entries", row, ENTRY_OPTIONAL_COLUMNS);
}

export async function deleteRemoteEntry(id, audioPath) {
  if (audioPath) {
    const { error: rmErr } = await supabase.storage.from("voice-notes").remove([audioPath]);
    if (rmErr) console.error("Sync (delete voice note file) failed:", rmErr);
  }
  const { error } = await supabase.from("entries").delete().eq("id", id);
  if (error) console.error("Sync (delete entry) failed:", error);
}

// The recording only: taking a voice note off an entry keeps the entry.
export async function removeVoiceNoteFile(audioPath) {
  const { error } = await supabase.storage.from("voice-notes").remove([audioPath]);
  if (error) console.error("Sync (delete voice note file) failed:", error);
}

export async function pushPhotoRow(rec) {
  const row = photoToRow(rec);
  return upsertWithFallback("photos", row, PHOTO_OPTIONAL_COLUMNS);
}

export async function deleteRemotePhoto(id, storagePath) {
  if (storagePath) {
    const { error: rmErr } = await supabase.storage.from("photos").remove([storagePath]);
    if (rmErr) console.error("Sync (delete photo file) failed:", rmErr);
  }
  const { error } = await supabase.from("photos").delete().eq("id", id);
  if (error) console.error("Sync (delete photo) failed:", error);
}

// Erases everything this user planted, on the server. Reports whether it
// actually worked: the caller has already wiped the local copy, so a silent
// failure here means the trees come back on the next sign-in with nothing
// ever having said so.
export async function deleteAllMine(userId) {
  // Cascades to that user's entries and photos via the FK ON DELETE CASCADE
  // in the migration, so one delete covers every row.
  const { error } = await supabase.from("interests").delete().eq("user_id", userId);
  if (error) {
    console.error("Sync (delete all) failed:", error);
    return false;
  }
  const swept = await Promise.all([
    clearBucket("photos", userId),
    clearBucket("voice-notes", userId),
  ]);
  return swept.every(Boolean);
}

// PostgREST hands back at most 1,000 rows per request, without saying it
// stopped early. Pulling a garden in one request meant a student past that
// number lost the rest from view on every device that had to pull it down,
// and which ones went missing was arbitrary. Ordered so the pages can't overlap.
const PULL_PAGE = 1000;

export async function selectAllUnder(table, interestIds) {
  let rows = [];
  for (let from = 0; ; from += PULL_PAGE) {
    const { data, error } = await supabase
      .from(table).select("*").in("interest_id", interestIds)
      .order("id").range(from, from + PULL_PAGE - 1);
    if (error) return { data: rows, error };
    rows = rows.concat(data || []);
    if (!data || data.length < PULL_PAGE) return { data: rows, error: null };
  }
}

export async function pullMine(userId) {
  const { data: interestRows, error: intErr } = await supabase
    .from("interests").select("*").eq("user_id", userId);
  if (intErr) {
    console.error("Sync (pull interests) failed:", intErr);
    return { interests: [], entries: [], photos: [], complete: false };
  }
  const ids = (interestRows || []).map((r) => r.id);
  let entryRows = [];
  let photoRows = [];
  // Whether every part came back. Sign-in sync only treats "missing from
  // the server" as "erased there" when it did (see lib/seenRemote).
  let complete = true;
  if (ids.length) {
    const [entriesRes, photosRes] = await Promise.all([
      selectAllUnder("entries", ids),
      selectAllUnder("photos", ids),
    ]);
    if (entriesRes.error) { complete = false; console.error("Sync (pull entries) failed:", entriesRes.error); }
    else entryRows = entriesRes.data || [];
    if (photosRes.error) { complete = false; console.error("Sync (pull photos) failed:", photosRes.error); }
    else photoRows = photosRes.data || [];
  }
  return {
    interests: (interestRows || []).map(rowToInterest),
    entries: entryRows.map(rowToEntry),
    photos: photoRows.map(rowToPhoto),
    complete,
  };
}
