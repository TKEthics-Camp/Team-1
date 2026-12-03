// Maps between the local (Dexie/StoreContext) shape and the Supabase row
// shape for interests, entries and photos.

// Maps between the local (Dexie/StoreContext) shape and the Supabase row
// shape for interests, entries and photos. A photo's or voice note's bytes
// aren't in its row: they live in a Storage bucket, and the row carries the
// path (see uploadPhotoBlob / uploadAudioBlob).

export function toIso(ms) {
  return new Date(ms || Date.now()).toISOString();
}
export function toMs(iso) {
  return new Date(iso).getTime();
}

// The columns added by 20260725000000_interest_appearance_columns.sql —
// without them, adopting a tree on a second device silently lost its
// reminder weekdays, chosen species/leaf colour, and revival time.
// pushInterest retries without them if the migration isn't applied yet.
function appearanceColumns(rec) {
  return {
    days: rec.days || [],
    species: rec.species || null,
    leaf_color: rec.leafColor || null,
    revived_at: rec.revivedAt ? toIso(rec.revivedAt) : null,
  };
}

export function interestToRow(rec, userId) {
  return {
    id: rec.id,
    user_id: userId,
    name: rec.name,
    why: rec.why || "",
    color: rec.color || "",
    created_at: toIso(rec.createdAt),
    updated_at: toIso(rec.updatedAt || rec.createdAt),
    ...appearanceColumns(rec),
    deleted_at: rec.deletedAt ? toIso(rec.deletedAt) : null,
  };
}

export function rowToInterest(row) {
  return {
    id: row.id,
    name: row.name,
    why: row.why,
    color: row.color,
    days: row.days || [],
    species: row.species || null,
    leafColor: row.leaf_color || null,
    revivedAt: row.revived_at ? toMs(row.revived_at) : undefined,
    deletedAt: row.deleted_at ? toMs(row.deleted_at) : undefined,
    createdAt: toMs(row.created_at),
    updatedAt: toMs(row.updated_at),
  };
}

export function entryToRow(rec) {
  return {
    id: rec.id,
    interest_id: rec.interestId,
    date: rec.date,
    text: rec.text || "",
    minutes: rec.minutes ?? 30,
    visibility: rec.visibility || "private",
    is_pinned: !!rec.isPinned,
    created_at: toIso(rec.createdAt),
    updated_at: toIso(rec.updatedAt || rec.createdAt),
    shared_to_feed: !!rec.sharedToFeed,
    deleted_at: rec.deletedAt ? toIso(rec.deletedAt) : null,
    audio_path: rec.audioPath || null,
    audio_ms: rec.audioMs || null,
  };
}

export function rowToEntry(row) {
  return {
    id: row.id,
    interestId: row.interest_id,
    date: row.date,
    text: row.text,
    minutes: row.minutes,
    visibility: row.visibility,
    isPinned: row.is_pinned,
    sharedToFeed: !!row.shared_to_feed,
    deletedAt: row.deleted_at ? toMs(row.deleted_at) : undefined,
    audioPath: row.audio_path || null,
    audioMs: row.audio_ms || undefined,
    createdAt: toMs(row.created_at),
    updatedAt: toMs(row.updated_at),
  };
}

export function photoToRow(rec) {
  return {
    id: rec.id,
    interest_id: rec.interestId,
    storage_path: rec.storagePath || null,
    caption: rec.caption || "",
    visibility: rec.visibility || "private",
    is_pinned: !!rec.isPinned,
    created_at: toIso(rec.createdAt),
    updated_at: toIso(rec.updatedAt || rec.createdAt),
    deleted_at: rec.deletedAt ? toIso(rec.deletedAt) : null,
  };
}

// No `blob` here — a photo pulled from Supabase only ever carries a
// storage_path at first. The actual bytes are fetched lazily (see
// lib/image.js's usePhotoURL) the moment something actually tries to
// display it, not eagerly for every photo on every sign-in.
export function rowToPhoto(row) {
  return {
    id: row.id,
    interestId: row.interest_id,
    storagePath: row.storage_path,
    caption: row.caption,
    visibility: row.visibility,
    isPinned: row.is_pinned,
    deletedAt: row.deleted_at ? toMs(row.deleted_at) : undefined,
    createdAt: toMs(row.created_at),
    updatedAt: row.updated_at ? toMs(row.updated_at) : toMs(row.created_at),
  };
}
