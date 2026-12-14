// An in-memory stand-in for the Supabase side of lib/remote, for tests that
// run the real store. Rows land in `server.rows` the way the real tables
// would hold them; `server.fail` makes every call fail like a dropped
// connection. Use with:
//   vi.mock("../lib/remote", async () => (await import("../test/fakeServer")).remoteModule());
import { vi } from "vitest";
import { parseAvatar } from "../lib/parseAvatar";

export const server = {
  userRow: null,
  rows: { interests: [], entries: [], photos: [] },
  coinEvents: new Set(),
  fail: false,
  // Answers are lost on the way back: the write lands, the app isn't told.
  loseAnswers: false,
  // A database from before coin events (20261211000000).
  oldDatabase: false,
  // What my_consent_status() answers; null is an account with nothing to say.
  consent: null,
  reset() {
    this.userRow = null;
    this.rows = { interests: [], entries: [], photos: [] };
    this.coinEvents = new Set();
    this.fail = this.loseAnswers = this.oldDatabase = false;
    this.consent = null;
  },
  // What apply_coin_event() does.
  applyCoins(ev) {
    const row = this.userRow;
    if (!this.coinEvents.has(ev.id)) {
      this.coinEvents.add(ev.id);
      const col = ev.kind && { decoration: "owned_decorations", hair: "owned_hair", outfit: "owned_outfits" }[ev.kind];
      const owns = col && (row[col] || []).includes(ev.item);
      if (!owns) {
        row.coins += ev.delta;
        if (col) row[col] = [...(row[col] || []), ev.item];
      }
    }
    return { coins: row.coins, ownedDecorations: row.owned_decorations, ownedHair: row.owned_hair, ownedOutfits: row.owned_outfits };
  },
  upsert(store, rec) {
    if (this.fail) return false;
    const list = this.rows[store];
    const i = list.findIndex((r) => r.id === rec.id);
    if (i >= 0) list[i] = { ...rec }; else list.push({ ...rec });
    return true;
  },
};

export function remoteModule() {
  const s = server;
  const ok = () => vi.fn(async () => !s.fail);
  return {
    parseAvatar,
    myConsentStatus: vi.fn(async () => s.consent),
    pullUserRow: vi.fn(async () => (s.fail || !s.userRow ? null : { ...s.userRow })),
    pullMine: vi.fn(async () => (s.fail
      ? { interests: [], entries: [], photos: [], complete: false }
      : { interests: [...s.rows.interests], entries: [...s.rows.entries], photos: [...s.rows.photos], complete: true })),
    pushInterest: vi.fn(async (rec) => s.upsert("interests", rec)),
    pushEntry: vi.fn(async (rec) => s.upsert("entries", { ...rec, audio: undefined })),
    pushPhotoRow: vi.fn(async (rec) => s.upsert("photos", { ...rec, blob: undefined })),
    uploadPhotoBlob: vi.fn(async (_u, id) => (s.fail ? null : `u/${id}.jpg`)),
    uploadAudioBlob: vi.fn(async (_u, id) => (s.fail ? null : `u/${id}.m4a`)),
    deleteRemoteInterest: ok(), deleteRemoteEntry: ok(), deleteRemotePhoto: ok(), deleteAllMine: ok(),
    updateDisplayName: vi.fn(async () => ({ ok: true })),
    syncLoginToUsername: vi.fn(async () => ({ ok: true })),
    joinClass: vi.fn(async () => "joined"),
    setMyClassCode: ok(),
    applyCoinEvent: vi.fn(async (ev) => {
      if (s.fail || !s.userRow) return { status: "failed" };
      if (s.oldDatabase) return { status: "unsupported" };
      const now = s.applyCoins(ev);
      return s.loseAnswers ? { status: "failed" } : { status: "ok", server: now };
    }),
    saveCoinTotals: vi.fn(async (_u, p) => {
      if (s.fail) return false;
      Object.assign(s.userRow, { coins: p.coins, owned_decorations: p.ownedDecorations || [] });
      return true;
    }),
    updateOwnedDecorations: ok(), updateOwnedHair: ok(), updateOwnedOutfits: ok(),
    updateDiscovery: ok(), updateSoundOn: ok(), updateLang: ok(), updateTheme: ok(),
    updateEquippedDecoration: ok(), updateAvatar: ok(),
    removeVoiceNoteFile: ok(),
    markOnboardingComplete: vi.fn(async () => { if (s.userRow) s.userRow.onboarding_completed = true; return !s.fail; }),
    mintOrFetchClassCode: vi.fn(async () => (s.fail ? null : "CLASS1")),
    // Explore and other screens read these; an empty answer is enough.
    // null is "couldn't load", so these answer like a server with nothing to show.
    pullFeed: vi.fn(async () => (s.fail ? null : [])),
    pullWatchedInterests: vi.fn(async () => (s.fail ? null : [])),
    searchUsers: vi.fn(async () => (s.fail ? null : [])),
    fetchClassmates: vi.fn(async () => (s.fail ? null : [])),
    listWatchedIds: vi.fn(async () => new Set()),
    pullPublicProfile: vi.fn(async () => (s.fail ? null : { interests: [], entries: [], photos: [] })),
  };
}

// jsdom leaves these out; the screens only use them for polish.
export function stubBrowser() {
  window.matchMedia ||= /** @type {any} */ (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  window.IntersectionObserver ||= /** @type {any} */ (class { observe() {} unobserve() {} disconnect() {} });
  window.ResizeObserver ||= /** @type {any} */ (class { observe() {} unobserve() {} disconnect() {} });
  window.scrollTo = () => {};
  HTMLElement.prototype.scrollIntoView ||= () => {};
  HTMLElement.prototype.setPointerCapture ||= () => {};
}
