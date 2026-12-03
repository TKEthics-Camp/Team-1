// Everything that talks to Supabase, one file per topic in ./remote/.
// Callers import from here ("lib/remote") so tests can swap the whole
// server side with a single vi.mock.
export { parseAvatar } from "./parseAvatar";
export * from "./remote/rows";
export * from "./remote/media";
export * from "./remote/garden";
export * from "./remote/profile";
export * from "./remote/classes";
export * from "./remote/social";
export * from "./remote/recovery";
export * from "./remote/consent";
export * from "./remote/moderation";
