-- The two fixed themes are called Light and Dark now, not White and Black,
-- and are saved that way. This renames the values already stored.
--
-- Nothing depends on it running first: the app reads either name
-- (normalizeTheme in src/lib/constants.js), so an account saved before this,
-- or an older copy of the app that still writes the old name, keeps working.

update public.users set theme = 'light' where theme = 'white';
update public.users set theme = 'dark'  where theme = 'black';
