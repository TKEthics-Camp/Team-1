// The users row: settings, purchases, name, and deleting the account.
import { supabase } from "../supabase";
import { usernameToEmail, isDerivedEmail } from "../syntheticEmail";
import { clearBucket } from "./media";

export async function pullUserRow(userId) {
  const { data, error } = await supabase.from("users").select("*").eq("id", userId).single();
  if (error) {
    console.error("Sync (pull user) failed:", error);
    return null;
  }
  return data;
}

// These six (discovery, sound, language, theme, equipped decoration,
// avatar) are the settings StoreContext tracks for retry (see
// pushProfileField) — unlike the other users-table updaters, a failed
// save here would otherwise get silently overwritten by the stale remote
// value on the next sign-in, with nothing telling the user it reverted.
// Reporting true/false (and catching a thrown network/CORS-level failure,
// same as uploadPhotoBlob) is what makes that retry possible.
export async function updateDiscovery(userId, enabled) {
  try {
    const { error } = await supabase.from("users").update({ discovery_enabled: enabled }).eq("id", userId);
    if (error) { console.error("Sync (discovery) failed:", error); return false; }
    return true;
  } catch (err) {
    console.error("Sync (discovery) threw:", err);
    return false;
  }
}

// Without this, soundOn only ever lived in local storage — a sign-out
// wipes that, and the profile rebuilt on the next sign-in had nowhere to
// recover it from, so it silently came back on regardless of what was
// chosen before.
export async function updateSoundOn(userId, soundOn) {
  try {
    const { error } = await supabase.from("users").update({ sound_on: soundOn }).eq("id", userId);
    if (error) { console.error("Sync (sound) failed:", error); return false; }
    return true;
  } catch (err) {
    console.error("Sync (sound) threw:", err);
    return false;
  }
}

// Both used to be local-only and silently reset to their defaults after
// any sign-out (English, and whatever DEFAULT_THEME is) regardless of
// what was chosen before.
export async function updateLang(userId, lang) {
  try {
    const { error } = await supabase.from("users").update({ lang }).eq("id", userId);
    if (error) { console.error("Sync (lang) failed:", error); return false; }
    return true;
  } catch (err) {
    console.error("Sync (lang) threw:", err);
    return false;
  }
}

export async function updateTheme(userId, theme) {
  try {
    const { error } = await supabase.from("users").update({ theme }).eq("id", userId);
    if (error) { console.error("Sync (theme) failed:", error); return false; }
    return true;
  } catch (err) {
    console.error("Sync (theme) threw:", err);
    return false;
  }
}

// The real signal StoreContext's reconciliation uses to tell "finished
// onboarding" apart from "just signed up" — display_name alone stopped
// working for this once AuthFlow started setting it at signup, before
// onboarding runs, to reserve the username early.
export async function markOnboardingComplete(userId) {
  const { error } = await supabase.from("users").update({ onboarding_completed: true }).eq("id", userId);
  if (error) console.error("Sync (onboarding complete) failed:", error);
}

// One earn or spend (see lib/coins). Safe to send twice: the server applies
// each event's id once, and answers with the account as it now stands.
// "unsupported" is a database without migration 20261211000000.
/** @param {import("../types").CoinEvent} ev */
export async function applyCoinEvent(ev) {
  try {
    const { data, error } = await supabase.rpc("apply_coin_event", {
      p_id: ev.id, p_delta: ev.delta, p_kind: ev.kind, p_item: ev.item,
    });
    if (error && error.code === "PGRST202") return { status: "unsupported" };
    if (error) { console.error("Sync (coins) failed:", error); return { status: "failed" }; }
    return {
      status: "ok",
      server: {
        coins: data.coins,
        ownedDecorations: data.owned_decorations,
        ownedHair: data.owned_hair,
        ownedOutfits: data.owned_outfits,
      },
    };
  } catch (err) {
    console.error("Sync (coins) threw:", err);
    return { status: "failed" };
  }
}

// For that older database only: the total and everything bought, in one
// write so neither can land without the other.
export async function saveCoinTotals(userId, profile) {
  try {
    const { error } = await supabase.from("users").update({
      coins: profile.coins || 0,
      owned_decorations: profile.ownedDecorations || [],
      owned_hair: profile.ownedHair || [],
      owned_outfits: profile.ownedOutfits || [],
    }).eq("id", userId);
    if (error) { console.error("Sync (coin totals) failed:", error); return false; }
    return true;
  } catch (err) {
    console.error("Sync (coin totals) threw:", err);
    return false;
  }
}

// Purchases normally reach the server with the coins that paid for them
// (applyCoinEvent). These three are for sign-in sync, putting back an item
// bought before purchases were synced at all.
export async function updateOwnedDecorations(userId, ownedDecorations) {
  const { error } = await supabase.from("users").update({ owned_decorations: ownedDecorations }).eq("id", userId);
  if (error) console.error("Sync (owned decorations) failed:", error);
}

export async function updateEquippedDecoration(userId, equippedDecoration) {
  try {
    const { error } = await supabase.from("users").update({ equipped_decoration: equippedDecoration }).eq("id", userId);
    if (error) { console.error("Sync (equipped decoration) failed:", error); return false; }
    return true;
  } catch (err) {
    console.error("Sync (equipped decoration) threw:", err);
    return false;
  }
}

export async function updateOwnedHair(userId, ownedHair) {
  const { error } = await supabase.from("users").update({ owned_hair: ownedHair }).eq("id", userId);
  if (error) console.error("Sync (owned hair) failed:", error);
}

export async function updateOwnedOutfits(userId, ownedOutfits) {
  const { error } = await supabase.from("users").update({ owned_outfits: ownedOutfits }).eq("id", userId);
  if (error) console.error("Sync (owned outfits) failed:", error);
}

// users.avatar is text, not jsonb — the avatar customization (skin, hair,
// hair colour, outfit, outfit colour) is stored as a JSON string so a
// device other than the one that made the edit can pick it up too.
export async function updateAvatar(userId, avatar) {
  try {
    const { error } = await supabase.from("users").update({ avatar: JSON.stringify(avatar) }).eq("id", userId);
    if (error) { console.error("Sync (avatar) failed:", error); return false; }
    return true;
  } catch (err) {
    console.error("Sync (avatar) threw:", err);
    return false;
  }
}

export async function updateDisplayName(userId, name) {
  const { error } = await supabase.from("users").update({ display_name: name }).eq("id", userId);
  if (error) {
    console.error("Sync (display name) failed:", error);
    // 23505 = unique_violation — the users_display_name_unique_idx guard.
    return { ok: false, taken: error.code === "23505" };
  }
  return { ok: true };
}

// A student's login address is derived from their username, and login derives
// it again from whatever they type (lib/syntheticEmail). So a rename has to
// move the address too: without this the new name could not sign in, the old
// one still could, and a recovery code — looked up by the new name — reset the
// password and then failed to sign in with it. An educator's address is a real
// one and has nothing to do with their display name, so it is left alone.
export async function syncLoginToUsername(username) {
  const { data: { session } } = await supabase.auth.getSession();
  const email = session && session.user && session.user.email;
  if (!isDerivedEmail(email)) return { ok: true };
  const next = usernameToEmail(username);
  if (next === email) return { ok: true };
  const { data, error } = await supabase.auth.updateUser({ email: next, data: { username } });
  if (error) {
    console.error("Sync (login address) failed:", error.message);
    return { ok: false, taken: error.code === "email_exists" };
  }
  // Succeeding isn't the same as moving. With "Confirm email" turned on in
  // Supabase, the new address is parked until a link sent to it is clicked
  // — and these addresses can't receive mail — while the account keeps
  // signing in under the old one. Only an address that actually changed
  // counts; anything else is reported as a failure, so the rename is undone
  // instead of leaving a name that can't sign in.
  if (!data || !data.user || data.user.email !== next) {
    console.error("Sync (login address) did not take effect: is \"Confirm email\" on in Supabase Auth?");
    return { ok: false, taken: false };
  }
  return { ok: true };
}

// Erases the account for good. Two halves, deliberately split.
//
// Storage goes first, from here, through the same storage API that "clear
// all data" uses and that is known to work on this project. The SQL
// function sweeps the buckets too, but deleting storage.objects by hand is
// a different permission from asking the storage API to remove a file, and
// it is the more fragile of the two. Doing it here means the photos and
// voice notes are gone even if the SQL half cannot manage it.
//
// Then the auth row, which nothing but a definer function can remove.
//
// Returns the server's own message rather than a boolean. This is the one
// action in the app a student cannot work around or retry their way out
// of, and "that didn't work" tells them nothing and tells us less — the
// real error names the exact table and privilege involved, and it was
// going to a console nobody opens.
//
// If the files could not all be removed, the account is left in place and
// this says so. Deleting the account anyway would strand whatever files were
// left with no owner and no way for anyone to ask for them to go; leaving it
// means trying again finishes the job.
export async function deleteMyAccount(userId) {
  if (userId) {
    const swept = await Promise.all([
      clearBucket("photos", userId),
      clearBucket("voice-notes", userId),
    ]);
    if (!swept.every(Boolean)) {
      return { ok: false, reason: "files" };
    }
  }
  const { error } = await supabase.rpc("delete_my_account");
  if (error) {
    console.error("Account deletion failed:", error);
    return { ok: false, message: error.message || error.hint || String(error) };
  }
  return { ok: true };
}
