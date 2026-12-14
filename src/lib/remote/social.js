// Other people: search, public gardens, the community feed, watching a
// hobby, blocking and reporting.
import { supabase } from "../supabase";
import { parseAvatar } from "../parseAvatar";
import { toMs, rowToInterest, rowToEntry, rowToPhoto } from "./rows";
import { selectAllUnder } from "./garden";
import { DEBUG_MOCK, DEBUG_FRIEND_ID, DEBUG_FRIEND, DEBUG_INTEREST_ROW, DEBUG_ENTRY_ROWS } from "./debugFixture";

// Each of these answers null when the server couldn't be asked, so a screen
// can say so and offer to try again. An empty list means there really is
// nothing: no matches, nobody in the class, nothing shared yet.

// RLS (users_select) already restricts what comes back to: this user's own
// row, plus rows with discovery_enabled = true where neither side has
// blocked the other — so there's nothing left to filter client-side.
export async function searchUsers(query, excludeUserId) {
  const q = String(query || "").trim();
  if (!q) return [];
  // % and _ are wildcards to ilike: searching "__" would list everybody it
  // is allowed to, and "a_b" would find "axb".
  const pattern = q.replace(/[\\%_]/g, "\\$&");
  if (DEBUG_MOCK) {
    const match = DEBUG_FRIEND_ID !== excludeUserId && DEBUG_FRIEND.display_name.toLowerCase().includes(q.toLowerCase());
    return match ? [DEBUG_FRIEND] : [];
  }
  const { data, error } = await supabase
    .from("users")
    .select("id, display_name, account_type, avatar")
    .ilike("display_name", `%${pattern}%`)
    .neq("id", excludeUserId)
    .limit(20);
  if (error) {
    console.error("Sync (search users) failed:", error);
    return null;
  }
  return (data || []).map((u) => ({ ...u, avatar: parseAvatar(u.avatar) }));
}

// Another user's public garden: only their public interests, and only the
// entries under those interests (RLS's entries_select already enforces the
// entry itself being public too, on top of its parent interest), and the
// photos photos_select lets this viewer see.
export async function pullPublicProfile(userId) {
  if (DEBUG_MOCK && userId === DEBUG_FRIEND_ID) {
    return {
      interests: [rowToInterest(DEBUG_INTEREST_ROW)],
      entries: DEBUG_ENTRY_ROWS.map(rowToEntry),
      photos: [],
    };
  }
  // No .eq("visibility", "public") here — whether someone else's trees are
  // visible at all is now decided by their own discovery_enabled flag, not
  // a per-tree toggle (see interests_select). RLS already enforces that;
  // this just asks for everything of theirs it's allowed to hand back.
  // Same story for photos: photos_select only ever hands back ones that
  // are both marked public and belong to a discoverable/same-class owner.
  const { data: interestRows, error: intErr } = await supabase
    .from("interests").select("*").eq("user_id", userId);
  if (intErr) {
    console.error("Sync (pull public profile) failed:", intErr);
    return null;
  }
  const ids = (interestRows || []).map((r) => r.id);
  let entryRows = [];
  let photoRows = [];
  // In pages, like your own garden: one request stops at 1,000 rows
  // without saying so, and a long-time student's tree lost the rest.
  if (ids.length) {
    const [entriesRes, photosRes] = await Promise.all([
      selectAllUnder("entries", ids),
      selectAllUnder("photos", ids),
    ]);
    if (entriesRes.error || photosRes.error) {
      console.error("Sync (pull public profile) failed:", entriesRes.error || photosRes.error);
      return null;
    }
    entryRows = entriesRes.data;
    photoRows = photosRes.data;
  }
  return {
    interests: (interestRows || []).map(rowToInterest),
    entries: entryRows.map(rowToEntry),
    photos: photoRows.map(rowToPhoto),
  };
}

// ============================================================ community feed

// Real posts from real accounts: entries their author explicitly shared.
// RLS does the access work — entries_select already refuses anything whose
// entry or parent tree isn't public — so this only narrows to the opted-in
// rows and joins on the author for display.
//
// Blocks are filtered here rather than by policy. entries_select checks the
// parent interest inside its own USING clause, and a policy expression does
// not re-apply the referenced table's RLS, so interests_select's block check
// never runs for this path. The data is public either way; blocking is about
// not being shown it, so a client-side filter is the right shape — but it is
// a filter, not a permission boundary.
export async function pullFeed(userId, limit = 40) {
  const [{ data, error }, blocked] = await Promise.all([
    supabase
      .from("entries")
      .select("id, text, minutes, created_at, interest_id, interests!inner(id, name, color, user_id, users!inner(id, display_name, avatar))")
      .eq("shared_to_feed", true)
      .eq("visibility", "public")
      .order("created_at", { ascending: false })
      .limit(limit),
    listBlockedIds(userId),
  ]);
  if (error) {
    // 42703 = column doesn't exist: the feed migration hasn't been applied.
    // An empty feed is the honest answer, not a crash.
    if (error.code === "42703") return [];
    console.error("Sync (feed) failed:", error);
    return null;
  }
  /** @type {any[]} — a many-to-one embed arrives as one object, not the array supabase-js infers */
  const rows = data || [];
  return rows
    .filter((r) => r.interests && r.interests.users)
    .filter((r) => r.interests.user_id !== userId)
    .filter((r) => !blocked.has(r.interests.user_id))
    .map((r) => ({
      id: r.id,
      text: r.text,
      minutes: r.minutes,
      createdAt: toMs(r.created_at),
      interestId: r.interest_id,
      hobby: r.interests.name,
      color: r.interests.color,
      authorId: r.interests.users.id,
      authorName: r.interests.users.display_name,
      authorAvatar: parseAvatar(r.interests.users.avatar),
    }));
}

// ===================================================== watching a hobby
// watches points at an interest, never at a user — there is no follows
// table, deliberately (PRD §7). "Keep an eye on this hobby" is a different
// social contract from "follow this child", and the schema is what stops
// the second one being built by accident.

export async function listWatchedIds(userId) {
  if (!userId) return new Set();
  const { data, error } = await supabase
    .from("watches").select("interest_id").eq("user_id", userId);
  if (error) {
    console.error("Sync (watches) failed:", error);
    return new Set();
  }
  return new Set((data || []).map((w) => w.interest_id));
}

export async function watchInterest(userId, interestId) {
  const { error } = await supabase.from("watches").insert({
    id: "wch-" + Math.random().toString(36).slice(2) + Date.now().toString(36),
    user_id: userId,
    interest_id: interestId,
  });
  // 23505 = already watching, which is the state the caller wanted anyway
  if (error && error.code !== "23505") {
    console.error("Sync (watch) failed:", error);
    return false;
  }
  return true;
}

export async function unwatchInterest(userId, interestId) {
  const { error } = await supabase
    .from("watches").delete().eq("user_id", userId).eq("interest_id", interestId);
  if (error) {
    console.error("Sync (unwatch) failed:", error);
    return false;
  }
  return true;
}

// The watched hobbies themselves, for the list in the Me tab.
//
// Two queries rather than one embed, on purpose. A PostgREST embed does not
// re-apply the embedded table's RLS (see pullFeed's note) — so joining
// interests onto watches would keep returning a hobby whose owner has since
// turned discoverability off. Selecting the interests as their own
// top-level query puts them back under interests_select, and anything no
// longer visible simply doesn't come back. Watching something was never a
// claim on it staying visible.
export async function pullWatchedInterests(userId) {
  if (!userId) return [];
  const [{ data: rows, error }, blocked] = await Promise.all([
    supabase
      .from("watches")
      .select("interest_id")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    listBlockedIds(userId),
  ]);
  if (error) {
    console.error("Sync (watched hobbies) failed:", error);
    return null;
  }
  const ids = (rows || []).map((w) => w.interest_id);
  if (!ids.length) return [];

  const { data, error: interestsError } = await supabase
    .from("interests")
    .select("id, name, color, user_id, users(id, display_name, avatar)")
    .in("id", ids);
  if (interestsError) {
    console.error("Sync (watched hobbies) failed:", interestsError);
    return null;
  }
  // `in` returns rows in whatever order it likes, so the newest-first
  // ordering from the watches query above has to be reapplied here — it is
  // carried by the position of each id in `ids`, not by anything on the
  // interests row itself.
  const order = new Map(ids.map((id, i) => [id, i]));
  /** @type {any[]} — `users` is one object per row (many-to-one), not an array */
  const watched = data || [];
  return watched
    .filter((i) => i.users)
    .filter((i) => !blocked.has(i.user_id))
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    .map((i) => ({
      id: i.id,
      name: i.name,
      color: i.color,
      ownerId: i.users.id,
      ownerName: i.users.display_name,
      ownerAvatar: parseAvatar(i.users.avatar),
    }));
}

export async function listBlockedIds(userId) {
  if (!userId) return new Set();
  const { data, error } = await supabase
    .from("blocks").select("blocked_user_id").eq("user_id", userId);
  if (error) {
    console.error("Sync (blocks) failed:", error);
    return new Set();
  }
  return new Set((data || []).map((b) => b.blocked_user_id));
}

// Hides that account's posts from this user's feed, both directions, and is
// enforced server-side for trees and profiles by interests_select.
export async function blockUser(userId, blockedUserId) {
  const { error } = await supabase
    .from("blocks").insert({ user_id: userId, blocked_user_id: blockedUserId });
  // 23505 = already blocked, which is the state the caller wanted anyway
  if (error && error.code !== "23505") {
    console.error("Sync (block) failed:", error);
    return false;
  }
  return true;
}

// Files a report for a human to review. reports has insert+select-own
// policies and no update policy at all, so nothing here can change a
// report's status — that's deliberately service-role-only.
export async function reportContent(reporterId, targetType, targetId, reason) {
  const { error } = await supabase.from("reports").insert({
    id: "rep-" + Math.random().toString(36).slice(2) + Date.now().toString(36),
    reporter_id: reporterId,
    target_type: targetType,
    target_id: targetId,
    reason,
  });
  if (error) {
    console.error("Sync (report) failed:", error);
    return false;
  }
  return true;
}
