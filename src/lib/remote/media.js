// Photo and voice-note bytes in Supabase Storage.
import { supabase } from "../supabase";

// Uploads the already-downscaled blob (see lib/image.js's downscale, used
// by PhotoSheet.jsx before this is ever called) and returns the storage
// path to save on the photo's row, or null on failure — the local blob
// stays the source of truth on this device either way.
export async function uploadPhotoBlob(userId, photoId, blob) {
  const path = `${userId}/${photoId}.jpg`;
  try {
    const { error } = await supabase.storage.from("photos").upload(path, blob, {
      upsert: true,
      contentType: blob.type || "image/jpeg",
    });
    if (error) {
      console.error("Sync (upload photo) failed:", error);
      return null;
    }
    return path;
  } catch (err) {
    // A network/CORS-level failure throws instead of returning `error`,
    // which would otherwise skip the logging above entirely.
    console.error("Sync (upload photo) threw:", err);
    return null;
  }
}

// Fetches a photo's actual bytes — for anything that isn't already a local
// blob: someone else's photo, or your own on a device that hasn't
// downloaded it yet. RLS on storage.objects (see the photo_storage
// migration) enforces the same visibility rule as the photos table itself,
// so this naturally returns nothing for a photo this viewer can't see.
export async function downloadPhotoBlob(storagePath) {
  if (!storagePath) return null;
  try {
    const { data, error } = await supabase.storage.from("photos").download(storagePath);
    if (error) {
      console.error("Sync (download photo) failed:", error);
      return null;
    }
    return data;
  } catch (err) {
    console.error("Sync (download photo) threw:", err);
    return null;
  }
}

// Voice notes only ever had a local Blob — no bucket, no column — so a
// sign-out (which wipes local storage) or a second device lost them for
// good. Mirrors uploadPhotoBlob/downloadPhotoBlob exactly, just a
// different bucket and no fixed extension (a recording's real container —
// webm, mp4, ogg — depends on what the browser supports; see useRecorder's
// pickMime), the audio element on playback reads that from the blob's own
// stored type, not the path.
export async function uploadAudioBlob(userId, entryId, blob) {
  const path = `${userId}/${entryId}`;
  try {
    const { error } = await supabase.storage.from("voice-notes").upload(path, blob, {
      upsert: true,
      contentType: blob.type || "audio/webm",
    });
    if (error) {
      console.error("Sync (upload voice note) failed:", error);
      return null;
    }
    return path;
  } catch (err) {
    console.error("Sync (upload voice note) threw:", err);
    return null;
  }
}

export async function downloadAudioBlob(storagePath) {
  if (!storagePath) return null;
  try {
    const { data, error } = await supabase.storage.from("voice-notes").download(storagePath);
    if (error) {
      console.error("Sync (download voice note) failed:", error);
      return null;
    }
    return data;
  } catch (err) {
    console.error("Sync (download voice note) threw:", err);
    return null;
  }
}

// Storage has no cascade. Deleting a photos row leaves its file sitting in
// the bucket, so every path that erases a user's content has to sweep the
// buckets explicitly. Both bucket layouts are flat — `${userId}/${id}` — so
// a non-recursive list is the whole set.
//
// A list returns at most 1,000 names, so this goes round until a list comes
// back empty. Each pass deletes what it listed, which is why it always asks
// for the first page rather than paging forward. A pass that lists files and
// then fails to remove them stops the loop: going round again would only see
// the same files.
const CLEAR_BATCH = 1000;

export async function clearBucket(bucket, userId) {
  for (;;) {
    const { data, error } = await supabase.storage.from(bucket).list(userId, { limit: CLEAR_BATCH });
    if (error) {
      console.error(`Sync (list ${bucket}) failed:`, error);
      return false;
    }
    const paths = (data || []).map((f) => `${userId}/${f.name}`);
    if (!paths.length) return true;
    const { data: removed, error: removeError } = await supabase.storage.from(bucket).remove(paths);
    if (removeError) {
      console.error(`Sync (clear ${bucket}) failed:`, removeError);
      return false;
    }
    if (!removed || removed.length === 0) {
      console.error(`Sync (clear ${bucket}) removed nothing; stopping.`);
      return false;
    }
  }
}
