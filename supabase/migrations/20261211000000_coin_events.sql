-- Coins change by "+5" and "-20" now, instead of by "the total is 35".
--
-- THE BUG
-- The app sent its own idea of the total, so two devices overwrote each
-- other, and sign-in sync settled a disagreement by keeping the higher one.
-- Purchases were kept from both sides. So a student could buy something on
-- a phone, and a tablet that hadn't heard yet would hand the coins back
-- while they kept the item.
--
-- THE FIX
-- Every earn and spend is one event with an id the app makes up once.
-- apply_coin_event() adds it to the total, and gives the item it paid for
-- in the same step, exactly once however many times it is sent: the app
-- keeps sending until it hears back.
--
-- The balance is allowed below zero: two devices that were both offline can
-- each spend the same coins. Stopping at zero would give the difference
-- away, which is the bug again. The next few logs pay it back.

create table if not exists public.coin_events (
  user_id uuid not null references public.users(id) on delete cascade,
  id      text not null check (length(id) between 1 and 80),
  delta   integer not null,
  kind    text check (kind in ('decoration', 'hair', 'outfit')),
  item    text check (length(item) <= 80),
  at      timestamptz not null default now(),
  primary key (user_id, id),
  check ((kind is null) = (item is null))
);

alter table public.coin_events enable row level security;
-- No policies: only apply_coin_event() and the service role touch it.
revoke all on public.coin_events from anon, authenticated;

create or replace function public.apply_coin_event(
  p_id    text,
  p_delta integer,
  p_kind  text default null,
  p_item  text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid  uuid := auth.uid();
  me   public.users;
  owns boolean;
begin
  -- Locked, so two devices sending at once take turns.
  select * into me from public.users where id = uid for update;
  if not found then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  insert into public.coin_events (user_id, id, delta, kind, item)
  values (uid, p_id, p_delta, p_kind, p_item)
  on conflict do nothing;

  if found then
    -- Bought on two devices before either heard from the other: one item,
    -- so one charge.
    owns := case p_kind
      when 'decoration' then p_item = any (me.owned_decorations)
      when 'hair'       then p_item = any (me.owned_hair)
      when 'outfit'     then p_item = any (me.owned_outfits)
      else false
    end;
    if not owns then
      update public.users u set
        coins             = u.coins + p_delta,
        owned_decorations = case when p_kind = 'decoration' then array_append(u.owned_decorations, p_item) else u.owned_decorations end,
        owned_hair        = case when p_kind = 'hair'       then array_append(u.owned_hair, p_item)        else u.owned_hair end,
        owned_outfits     = case when p_kind = 'outfit'     then array_append(u.owned_outfits, p_item)     else u.owned_outfits end
      where u.id = uid
      returning u.* into me;
    end if;
  end if;

  return jsonb_build_object(
    'coins', me.coins,
    'owned_decorations', me.owned_decorations,
    'owned_hair', me.owned_hair,
    'owned_outfits', me.owned_outfits
  );
end;
$$;

revoke all on function public.apply_coin_event(text, integer, text, text) from public, anon;
grant execute on function public.apply_coin_event(text, integer, text, text) to authenticated;

notify pgrst, 'reload schema';
