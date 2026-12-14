// Class codes: minting one for an educator, joining one, listing classmates.
import { supabase } from "../supabase";
import { randomClassCode } from "../id";
import { parseAvatar } from "../parseAvatar";

// The classes row is what makes a code exist and lets a student validate
// it pre-join; the educator's own users.class_code is what actually lets
// users_select's classmate branch resolve for their account (it checks
// "does this row's class_code match *my own* class_code"), so an educator
// who never gets this set can never see their own students no matter who
// joins. Both have to be written for a code to actually work end to end.
// Goes through join_class() like everyone else: users.class_code is frozen
// against direct writes (see 20260912000000), and by the time this is
// called createClass has already inserted the row, so the code validates.
export async function setMyClassCode(code) {
  const { error } = await supabase.rpc("join_class", { p_code: code });
  if (error) console.error("Sync (set own class_code) failed:", error);
}

// Mints this educator's one class code. Called once, at the end of org
// onboarding — the caller retries with a fresh code on { taken: true }.
export async function createClass(userId, code) {
  const { error } = await supabase.from("classes").insert({ code, owner_id: userId });
  if (error) {
    // 23505 = unique_violation, but from either constraint: the code
    // itself (classes_pkey) or this account (classes_owner_id_key). Only
    // a code collision is worth retrying with a fresh code — an owner_id
    // collision means this account already minted one, and the caller
    // should look that up instead of generating yet another code for it.
    if (error.code === "23505") {
      const ownerCollision = /owner_id/i.test(error.message || "") || /owner_id/i.test(error.details || "");
      return { ok: false, taken: !ownerCollision, alreadyMinted: ownerCollision };
    }
    console.error("Sync (create class) failed:", error);
    return { ok: false, taken: false, alreadyMinted: false };
  }
  await setMyClassCode(code);
  return { ok: true };
}

// This account's own class code, if it's already minted one — used when
// createClass reports alreadyMinted instead of generating a code that
// would just collide again.
export async function fetchMyClassCode(userId) {
  const { data, error } = await supabase.from("classes").select("code").eq("owner_id", userId).maybeSingle();
  if (error) {
    console.error("Sync (fetch my class code) failed:", error);
    return null;
  }
  return data ? data.code : null;
}

// This account's class code, minting one if it doesn't have one yet.
// Called at the end of org onboarding, and again from EducatorDashboard
// as a self-heal for any account whose original mint attempt failed
// silently (network hiccup, an interrupted signup) and is stuck without
// one — same underlying calls either way, just retried from wherever the
// account actually is.
export async function mintOrFetchClassCode(userId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomClassCode();
    const result = await createClass(userId, code);
    if (result.ok) return code;
    if (result.alreadyMinted) {
      const existing = await fetchMyClassCode(userId);
      if (existing) await setMyClassCode(existing);
      return existing;
    }
    if (!result.taken) break;
  }
  return null;
}

// Joins a class by code. The check for "is this a real code" lives inside
// join_class() on the server now — the classes table isn't readable by
// anyone but its owner, precisely so codes can't be listed and walked into,
// which is what a client-side existence check allowed. A wrong code comes
// back as a plain false, not an error: it's an ordinary thing to type.
export async function joinClass(code) {
  const { data, error } = await supabase.rpc("join_class", { p_code: code });
  if (error) {
    console.error("Sync (join class) failed:", error);
    return "error";
  }
  return data ? "joined" : "invalid";
}

// Everyone else sharing this class_code — RLS's users_select class-code
// branch already restricts what comes back to real classmates (and
// nothing blocked either direction), so there's nothing left to filter
// client-side except the educator themselves: their own account shares
// this class_code too (see setMyClassCode), but the educator isn't a
// classmate to anyone.
export async function fetchClassmates(userId, classCode) {
  // An org account's own code is minted asynchronously right after
  // onboarding (see Onboarding.jsx) — this can render before it lands.
  if (!classCode) return [];
  const { data, error } = await supabase
    .from("users")
    .select("id, display_name, account_type, avatar")
    .eq("class_code", classCode)
    .neq("id", userId)
    .neq("account_type", "org");
  if (error) {
    console.error("Sync (fetch classmates) failed:", error);
    // null, not an empty class: the screen says it couldn't load.
    return null;
  }
  return (data || []).map((u) => ({ ...u, avatar: parseAvatar(u.avatar) }));
}
