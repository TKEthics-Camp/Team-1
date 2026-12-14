// @vitest-environment jsdom
// The real store, end to end: real Dexie (on an in-memory IndexedDB), real
// React state, and a small in-memory stand-in for the server. What's tested
// is what a student would see — what's on screen, what survives a restart,
// and what reaches the server — not how the store gets there.
import "fake-indexeddb/auto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

const h = vi.hoisted(() => ({ auth: { user: null }, server: null }));

vi.mock("./AuthContext", () => ({ useAuth: () => ({ user: h.auth.user }) }));
vi.mock("../lib/remote", async () => (await import("../test/fakeServer")).remoteModule());

const { StoreProvider, useStore } = await import("./StoreContext");
const { clearAll, getAll, put } = await import("../db/db");
const { DECORATIONS } = await import("../lib/constants");
h.server = (await import("../test/fakeServer")).server;

function mount() {
  return renderHook(() => useStore(), { wrapper: StoreProvider });
}
const tree = (id, extra = {}) => ({ id, name: id, createdAt: 1, updatedAt: 1, ...extra });

beforeEach(async () => {
  await clearAll();
  localStorage.clear();
  h.server.reset();
  h.auth.user = null;
});
afterEach(cleanup);

describe("store, signed out", () => {
  it("keeps what you plant across a restart", async () => {
    const first = mount();
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    act(() => first.result.current.addInterest(tree("piano")));
    expect(first.result.current.interests.map((i) => i.id)).toEqual(["piano"]);
    first.unmount();

    const again = mount();
    await waitFor(() => expect(again.result.current.interests.map((i) => i.id)).toEqual(["piano"]));
  });

  it("deletes a tree with its logs, and Recently Deleted brings them all back", async () => {
    await put("interests", tree("piano"));
    await put("entries", { id: "e1", interestId: "piano", date: "2026-11-01", minutes: 20 });
    const { result } = mount();
    await waitFor(() => expect(result.current.entries).toHaveLength(1));

    let undo;
    act(() => { undo = result.current.deleteInterest("piano"); });
    expect(result.current.interests).toEqual([]);
    expect(result.current.entries).toEqual([]);
    act(() => undo.commit());

    let trash;
    await waitFor(async () => {
      trash = await result.current.listTrash();
      expect(trash.map((t) => t.kind)).toEqual(["interest"]);
    });
    await act(() => result.current.restoreTrashed("interest", "piano"));
    expect(result.current.interests.map((i) => i.id)).toEqual(["piano"]);
    expect(result.current.entries.map((e) => e.id)).toEqual(["e1"]);
    expect(await result.current.listTrash()).toEqual([]);
  });

  it("logging earns coins", async () => {
    await put("meta", { key: "profile", name: "Mei", coins: 0 });
    await put("interests", tree("piano"));
    const { result } = mount();
    await waitFor(() => expect(result.current.profile).not.toBeNull());
    act(() => result.current.addEntry({ id: "e1", interestId: "piano", date: "2026-11-14", minutes: 15 }));
    expect(result.current.profile.coins).toBeGreaterThan(0);
  });
});

describe("store, signing in", () => {
  const row = {
    display_name: "Mei", onboarding_completed: true, created_at: "2026-01-01T00:00:00Z",
    coins: 40, lang: "en", theme: "light",
  };

  it("rebuilds a returning account on a wiped device", async () => {
    h.server.userRow = row;
    h.server.rows.interests = [tree("piano"), tree("old", { deletedAt: Date.now() })];
    h.auth.user = { id: "u1" };
    const { result } = mount();
    await waitFor(() => expect(result.current.profileCheck).toBe("done"));
    expect(result.current.profile).toMatchObject({ name: "Mei", coins: 40, userId: "u1" });
    await waitFor(() => expect(result.current.interests.map((i) => i.id)).toEqual(["piano"]));
    // The trashed one is stored for Recently Deleted, but not on screen.
    expect((await getAll("interests")).map((i) => i.id).sort()).toEqual(["old", "piano"]);
  });

  it("says so, instead of starting onboarding, when the server can't be reached", async () => {
    h.server.fail = true;
    h.auth.user = { id: "u1" };
    const { result } = mount();
    await waitFor(() => expect(result.current.profileCheck).toBe("failed"));
    expect(result.current.profile).toBeNull();
  });

  it("uploads what was planted offline, and pulls a newer edit down", async () => {
    await put("meta", { key: "profile", name: "Mei", userId: "u1", coins: 40 });
    await put("interests", tree("offline"));
    await put("interests", tree("shared", { name: "old name", updatedAt: 1 }));
    h.server.userRow = row;
    h.server.rows.interests = [tree("shared", { name: "new name", updatedAt: 5 })];
    h.auth.user = { id: "u1" };
    const { result } = mount();
    await waitFor(() => expect(h.server.rows.interests.map((i) => i.id).sort()).toEqual(["offline", "shared"]));
    await waitFor(() => expect(result.current.interests.find((i) => i.id === "shared").name).toBe("new name"));
  });

  it("erases a tree here that was erased on another device", async () => {
    await put("meta", { key: "profile", name: "Mei", userId: "u1", coins: 40 });
    await put("interests", tree("erased"));
    localStorage.setItem("forest.seenRemote.u1", JSON.stringify(["interests:erased"]));
    h.server.userRow = row;
    h.auth.user = { id: "u1" };
    const { result } = mount();
    await waitFor(() => expect(result.current.profileCheck).toBe("done"));
    await waitFor(async () => expect(await getAll("interests")).toEqual([]));
    expect(result.current.interests).toEqual([]);
    expect(h.server.rows.interests).toEqual([]);
  });

  it("remembers a failed push and retries it", async () => {
    await put("meta", { key: "profile", name: "Mei", userId: "u1", coins: 40 });
    h.server.userRow = row;
    h.auth.user = { id: "u1" };
    const { result } = mount();
    await waitFor(() => expect(result.current.profileCheck).toBe("done"));

    h.server.fail = true;
    act(() => result.current.addInterest(tree("piano")));
    await waitFor(() => expect(result.current.pendingSyncCount).toBe(1));

    h.server.fail = false;
    act(() => result.current.retrySync());
    await waitFor(() => expect(result.current.pendingSyncCount).toBe(0));
    expect(h.server.rows.interests.map((i) => i.id)).toEqual(["piano"]);
  });
});

describe("coins", () => {
  const { id: hat, price } = DECORATIONS[0];
  const START = price + 10;
  const log = (id) => ({ id, interestId: "piano", date: "2026-11-14", minutes: 15 });
  const account = () => ({
    display_name: "Mei", onboarding_completed: true, created_at: "2026-01-01T00:00:00Z",
    coins: START, owned_decorations: [], owned_hair: [], owned_outfits: [], lang: "en", theme: "light",
  });
  const cached = (extra = {}) => put("meta", { key: "profile", name: "Mei", userId: "u1", coins: START, accountType: "individual", ...extra });
  async function signIn() {
    h.auth.user = { id: "u1" };
    const { result, unmount } = mount();
    await waitFor(() => expect(result.current.profileCheck).toBe("done"));
    return { result, unmount };
  }
  beforeEach(() => { h.server.userRow = account(); });

  it("a device that hasn't heard about a purchase doesn't refund it", async () => {
    await cached(); // still thinks it has the lot
    h.server.userRow.coins = 10;
    h.server.userRow.owned_decorations = [hat];
    const { result } = await signIn();
    expect(result.current.profile.coins).toBe(10);
    expect(result.current.profile.ownedDecorations).toEqual([hat]);
    expect(h.server.userRow.coins).toBe(10);
  });

  it("adds up what two devices earned instead of keeping one of them", async () => {
    await cached();
    const { result } = await signIn();
    h.server.userRow.coins += 5; // logged on the other device meanwhile
    act(() => result.current.addEntry(log("e1")));
    await waitFor(() => expect(result.current.profile.coinEvents).toEqual([]));
    expect(h.server.userRow.coins).toBe(START + 10);
    expect(result.current.profile.coins).toBe(START + 10);
  });

  it("counts two logs in the same moment, and stops a double tap buying twice", async () => {
    await cached();
    const { result } = await signIn();
    act(() => {
      result.current.addEntry(log("e1"));
      result.current.addEntry(log("e2"));
      expect(result.current.buyDecoration(hat)).toBe(true);
      expect(result.current.buyDecoration(hat)).toBe(false);
    });
    await waitFor(() => expect(result.current.profile.coinEvents).toEqual([]));
    expect(h.server.userRow).toMatchObject({ coins: START + 10 - price, owned_decorations: [hat] });
    expect(result.current.profile.coins).toBe(START + 10 - price);
  });

  it("counts an offline purchase as unsaved, and sends it once back online", async () => {
    await cached();
    const { result } = await signIn();
    h.server.fail = true;
    act(() => { result.current.buyDecoration(hat); });
    await waitFor(() => expect(result.current.pendingSyncCount).toBe(1)); // what logging out warns about
    expect(h.server.userRow.coins).toBe(START);

    h.server.fail = false;
    act(() => result.current.retrySync());
    await waitFor(() => expect(result.current.pendingSyncCount).toBe(0));
    expect(h.server.userRow).toMatchObject({ coins: 10, owned_decorations: [hat] });
    expect(result.current.profile.coins).toBe(10);
  });

  it("survives closing the app before it could be sent", async () => {
    await cached();
    const first = await signIn();
    h.server.fail = true;
    act(() => { first.result.current.buyDecoration(hat); });
    await waitFor(async () => expect((await getAll("meta"))[0].coinEvents).toHaveLength(1));
    first.unmount();

    h.server.fail = false;
    const again = await signIn();
    await waitFor(() => expect(h.server.userRow).toMatchObject({ coins: 10, owned_decorations: [hat] }));
    await waitFor(() => expect(again.result.current.profile.coins).toBe(10));
  });

  it("charges once when the server's answer is lost", async () => {
    await cached();
    const { result } = await signIn();
    h.server.loseAnswers = true;
    act(() => { result.current.buyDecoration(hat); });
    await waitFor(() => expect(h.server.userRow.coins).toBe(10));
    await waitFor(() => expect(result.current.pendingSyncCount).toBe(1));
    h.server.loseAnswers = false;
    act(() => result.current.retrySync());
    await waitFor(() => expect(result.current.pendingSyncCount).toBe(0));
    expect(h.server.userRow).toMatchObject({ coins: 10, owned_decorations: [hat] });
    expect(result.current.profile.coins).toBe(10);
  });

  it("still saves on a database that doesn't have coin events yet", async () => {
    await cached();
    h.server.oldDatabase = true;
    const { result } = await signIn();
    act(() => { result.current.buyDecoration(hat); });
    await waitFor(() => expect(result.current.profile.coinEvents).toEqual([]));
    expect(h.server.userRow).toMatchObject({ coins: 10, owned_decorations: [hat] });
  });
});
