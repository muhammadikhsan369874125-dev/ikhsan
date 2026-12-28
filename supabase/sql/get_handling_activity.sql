-- Applied to Supabase project iaqbssfbjnjofndxoicx.
-- Returns only shared handling status, handler display name, and confirmation time.
-- Requires an authenticated caller; profiles RLS remains restricted to each user's own profile.

create or replace function public.get_handling_activity()
returns table (
  event_id uuid,
  handler_name text,
  confirmed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    h.event_id,
    coalesce(p.full_name, p.username, 'Staf') as handler_name,
    h.confirmed_at
  from public.handling_records as h
  left join public.profiles as p
    on p.id = h.handled_by
  where auth.uid() is not null
    and h.status = 'handled';
$$;

revoke all on function public.get_handling_activity() from public, anon;
grant execute on function public.get_handling_activity() to authenticated;
