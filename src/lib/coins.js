// Coins, as a list of changes rather than a total (migration 20261211000000).
//
// Every earn and spend becomes one event with its own id. It waits in the
// profile's `coinEvents`, in the same saved row as the total it changed,
// until the server confirms it. The server applies each id once, so sending
// one again is always safe. A purchase carries the item it paid for, so the
// charge and the item can't come apart.
import { uid } from "./id";

// Where each kind of item is kept on the profile.
export const OWNED_KEY = { decoration: "ownedDecorations", hair: "ownedHair", outfit: "ownedOutfits" };

/**
 * @param {number} delta                 coins gained (or, negative, spent)
 * @param {import("./types").CoinEvent["kind"]} [kind]
 * @param {string | null} [item]         what it bought
 * @returns {import("./types").CoinEvent}
 */
export function coinEvent(delta, kind = null, item = null) {
  return { id: uid(), delta, kind, item };
}

// The profile just after an event.
export function withCoinEvent(profile, ev) {
  const next = {
    ...profile,
    coins: (profile.coins || 0) + ev.delta,
    coinEvents: [...(profile.coinEvents || []), ev],
  };
  if (ev.kind) next[OWNED_KEY[ev.kind]] = [...(profile[OWNED_KEY[ev.kind]] || []), ev.item];
  return next;
}

// What a server total comes to once the events it hasn't heard are added.
export function coinsWithWaiting(serverCoins, events) {
  return (events || []).reduce((sum, ev) => sum + ev.delta, serverCoins || 0);
}

// The profile once the server has confirmed the events in `ids`. `server`
// is its answer, which the events still waiting go on top of; without one
// (see syncEngine's fallback), the total here is already what it holds.
/**
 * @param {any} profile
 * @param {string[]} ids
 * @param {any} [server]
 */
export function withCoinsConfirmed(profile, ids, server = null) {
  const coinEvents = (profile.coinEvents || []).filter((ev) => !ids.includes(ev.id));
  const next = { ...profile, coinEvents };
  if (server) {
    next.coins = coinsWithWaiting(server.coins, coinEvents);
    for (const key of Object.values(OWNED_KEY)) {
      next[key] = Array.from(new Set([...(profile[key] || []), ...(server[key] || [])]));
    }
  }
  return next;
}
