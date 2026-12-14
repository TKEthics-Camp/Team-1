// @vitest-environment jsdom
// The four problems found in the December review, each checked where it
// would show: a save on this device failing, the offline cache, a screen
// that couldn't reach the server, and a public garden past 1,000 rows.
import "fake-indexeddb/auto";
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const h = vi.hoisted(() => ({ pages: [] }));
const user = { id: "u1" };
vi.mock("../store/AuthContext", () => ({ useAuth: () => ({ user }) }));
vi.mock("../lib/remote", async () => (await import("./fakeServer")).remoteModule());

describe("a save on this device that fails", () => {
  it("is reported once a minute, and doesn't throw at whoever made it", async () => {
    const db = await import("../db/db");
    const heard = vi.fn();
    const stop = db.onStorageFailure(heard);
    const spy = vi.spyOn(db.db.interests, "put").mockRejectedValue(new Error("QuotaExceededError"));
    try {
      expect(await db.put("interests", { id: "a" })).toBe(false);
      expect(await db.put("interests", { id: "b" })).toBe(false);
      expect(heard).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
      stop();
    }
  });
});

describe("the offline cache (public/sw.js)", () => {
  function worker() {
    const handlers = {};
    const store = new Map();
    const cache = {
      put: async (req, res) => { const k = typeof req === "string" ? req : req.url; store.delete(k); store.set(k, res); },
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (req) => store.delete(req.url),
      addAll: async () => {},
      match: async () => undefined,
    };
    const self = {
      registration: { scope: "https://app.test/" },
      location: { origin: "https://app.test" },
      addEventListener: (type, fn) => { handlers[type] = fn; },
      skipWaiting() {}, clients: { claim() {} },
    };
    const caches = { open: async () => cache, match: async () => undefined, keys: async () => [], delete: async () => true };
    let answer = { ok: true, type: "basic" };
    const fetch = async () => ({ ...answer, clone() { return this; } });
    new Function("self", "caches", "fetch", readFileSync(join(process.cwd(), "public/sw.js"), "utf8"))(self, caches, fetch);
    const get = async (path, res = { ok: true, type: "basic" }) => {
      answer = res;
      let done;
      handlers.fetch({ request: { method: "GET", url: "https://app.test" + path }, respondWith: (p) => { done = p; } });
      await done;
      await new Promise((r) => setTimeout(r, 0));
    };
    return { get, store };
  }

  it("keeps only good answers", async () => {
    const w = worker();
    await w.get("/assets/a.js");
    await w.get("/missing", { ok: false, type: "basic" });
    await w.get("/broken", { ok: false, type: "basic", status: 500 });
    expect([...w.store.keys()]).toEqual(["https://app.test/assets/a.js"]);
  });

  it("drops the oldest files past its limit", async () => {
    const w = worker();
    for (let i = 0; i < 90; i++) await w.get(`/assets/${i}.js`);
    expect(w.store.size).toBe(80);
    expect(w.store.has("https://app.test/assets/0.js")).toBe(false);
    expect(w.store.has("https://app.test/assets/89.js")).toBe(true);
  });
});

describe("a screen that couldn't reach the server", () => {
  beforeAll(async () => (await import("./fakeServer")).stubBrowser());
  afterEach(cleanup);

  it("says so and offers to try again, instead of showing nothing", async () => {
    const { server } = await import("./fakeServer");
    const { I18nProvider } = await import("../i18n/I18nContext");
    const CommunityTab = (await import("../components/explore/CommunityTab")).default;
    server.reset();
    server.fail = true;
    render(<I18nProvider><CommunityTab /></I18nProvider>);
    expect(await screen.findByText(/couldn't load this/i)).toBeTruthy();
    server.fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByText(/couldn't load this/i)).toBeNull());
  });
});

describe("someone else's garden", () => {
  beforeEach(() => { h.pages = []; vi.resetModules(); });

  it("comes in full past 1,000 entries, and reports a failure as one", async () => {
    vi.doMock("../lib/supabase", () => {
      const query = (table) => {
        const q = {
          select: () => q, eq: () => q, in: () => q, order: () => q,
          range: (from, to) => {
            h.pages.push([table, from]);
            if (table === "photos" && h.failPhotos) return Promise.resolve({ data: null, error: { message: "down" } });
            const total = table === "entries" ? 1500 : 3;
            const n = Math.max(0, Math.min(to + 1, total) - from);
            const rows = Array.from({ length: n }, (_, i) => ({ id: `${table}${from + i}`, interest_id: "t1", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" }));
            return Promise.resolve({ data: rows, error: null });
          },
          then: (ok) => ok({ data: [{ id: "t1", user_id: "x", name: "Piano", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" }], error: null }),
        };
        return q;
      };
      return { supabase: { from: query } };
    });
    const { pullPublicProfile } = await import("../lib/remote/social");
    const garden = await pullPublicProfile("x");
    expect(garden.entries).toHaveLength(1500);
    expect(garden.photos).toHaveLength(3);
    h.failPhotos = true;
    expect(await pullPublicProfile("x")).toBeNull();
    h.failPhotos = false;
  });
});
