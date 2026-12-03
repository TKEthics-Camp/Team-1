// DEBUG ONLY: mirrors the flag in AuthContext.jsx. When set, searchUsers and
// pullPublicProfile serve one fixture "friend" instead of hitting Supabase,
// so the search -> view-another-user's-tree flow can be tested without a
// second real account. Never set outside local dev.
export const DEBUG_MOCK = import.meta.env.DEV && import.meta.env.VITE_DEBUG_SKIP_AUTH === "true";
export const DEBUG_FRIEND_ID = "00000000-0000-0000-0000-000000000099";
export const DEBUG_FRIEND = { id: DEBUG_FRIEND_ID, display_name: "Debug Friend", account_type: "individual" };
export const DEBUG_INTEREST_ROW = {
  id: "debug-interest-pottery",
  user_id: DEBUG_FRIEND_ID,
  name: "Pottery",
  why: "It calms me down after school",
  color: "#63C489",
  created_at: new Date(Date.now() - 20 * 86400000).toISOString(),
  updated_at: new Date().toISOString(),
};
export const DEBUG_ENTRY_ROWS = [
  {
    id: "debug-entry-1", interest_id: DEBUG_INTEREST_ROW.id, date: "2026-07-20",
    text: "Made my first bowl today! It's lopsided but I love it.", minutes: 45,
    visibility: "public", is_pinned: false,
    created_at: "2026-07-20T12:00:00.000Z", updated_at: "2026-07-20T12:00:00.000Z",
  },
  {
    id: "debug-entry-2", interest_id: DEBUG_INTEREST_ROW.id, date: "2026-07-22",
    text: "Glazed it a deep blue. Picking it up from the kiln next week.", minutes: 30,
    visibility: "public", is_pinned: false,
    created_at: "2026-07-22T12:00:00.000Z", updated_at: "2026-07-22T12:00:00.000Z",
  },
];
