import { supabase } from "../supabase";
import { canonicalRecoveryCode } from "../recoveryCode";
import { usernameToEmail } from "../syntheticEmail";

// ==================================================== account recovery
// A student has no email, so there is no reset link and no support desk.
// A recovery code, written down while they still know their password, is
// the only way back into an account whose password has been forgotten.
// What a code is, and how it survives being copied by hand, lives in
// lib/recoveryCode.js — this file only moves it to and from the server.

// Stores the hash of a freshly generated code. The plaintext is returned to
// the caller to show once and is never sent anywhere else or kept.
// The current password is required, and checked on the server. Without it
// this sheet would be a way around the check Me -> Change password makes:
// a borrowed unlocked phone could mint a code and own the account for good
// without ever knowing the password. See 20260917010000.
export async function setRecoveryCode(code, password) {
  const { error } = await supabase.rpc("set_recovery_code", {
    p_code: canonicalRecoveryCode(code),
    p_password: password,
  });
  if (error) {
    console.error("Recovery code save failed:", error.message);
    // 28P01 is what the function raises for a wrong password. It is the one
    // failure here the student can do something about, so it gets its own
    // message rather than the server's wording.
    const wrong = error.code === "28P01" || /wrong password/i.test(error.message || "");
    return {
      ok: false,
      reason: wrong ? "wrong" : "error",
      message: wrong ? null : (error.message || error.hint || String(error)),
    };
  }
  return { ok: true };
}

export async function hasRecoveryCode() {
  const { data, error } = await supabase.rpc("has_recovery_code");
  if (error) {
    console.error("Recovery code check failed:", error.message);
    return false;
  }
  return !!data;
}

// Redeems a code for a new password. Called by somebody who is not signed
// in, which is why it takes a username. Returns a status of "ok",
// "invalid" (wrong username or wrong code — the server deliberately cannot
// tell you which), or "error", which carries the server's own message.
//
// It also hands over the address it is about to sign in with, so a student
// whose address still belongs to an older username is moved to the right one
// once the code checks out (20261108000000). A database without that
// migration doesn't know the extra argument and says so before running
// anything (PGRST202), so the call is simply made again without it.
export async function redeemRecoveryCode(username, code, newPassword) {
  const args = {
    p_username: username,
    p_code: canonicalRecoveryCode(code),
    p_new_password: newPassword,
  };
  let { data, error } = await supabase.rpc("redeem_recovery_code", {
    ...args, p_login_email: usernameToEmail(username),
  });
  if (error && error.code === "PGRST202") {
    ({ data, error } = await supabase.rpc("redeem_recovery_code", args));
  }
  if (error) {
    console.error("Recovery redemption failed:", error.message);
    return { status: "error", message: error.message || error.hint || String(error) };
  }
  return { status: data ? "ok" : "invalid" };
}
