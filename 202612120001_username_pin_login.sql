-- V2.5 secure username + 6 digit PIN login foundation.
-- Run in Supabase SQL Editor AFTER confirming profiles.id references auth.users.id.
create extension if not exists pgcrypto with schema extensions;

alter table public.profiles
  add column if not exists username text;

create unique index if not exists profiles_username_lower_uidx
  on public.profiles (lower(username)) where username is not null;

create table if not exists public.login_credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.login_credentials enable row level security;
-- Deliberately no client-facing policies: only service-role Edge Function can access PIN hashes.

create or replace function public.set_user_pin(p_user_id uuid, p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ) then
    raise exception 'admin_only';
  end if;
  if p_pin !~ '^[0-9]{6} then raise exception 'pin_must_be_6_digits'; end if;
  insert into public.login_credentials(user_id,pin_hash,failed_attempts,locked_until,updated_at)
  values (p_user_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 12)), 0, null, now())
  on conflict (user_id) do update set
    pin_hash=excluded.pin_hash, failed_attempts=0, locked_until=null, updated_at=now();
end;
$$;
revoke all on function public.set_user_pin(uuid,text) from public;
grant execute on function public.set_user_pin(uuid,text) to authenticated;

create or replace function public.check_pin_login(p_username text, p_pin text)
returns table(user_id uuid, email text, pin_ok boolean, locked boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare v_user uuid; v_email text; v_hash text; v_failed integer; v_locked timestamptz;
begin
  select p.id, u.email, c.pin_hash, c.failed_attempts, c.locked_until
    into v_user,v_email,v_hash,v_failed,v_locked
  from public.profiles p
  join auth.users u on u.id=p.id
  join public.login_credentials c on c.user_id=p.id
  where lower(p.username)=lower(trim(p_username)) and p.role in ('admin','staff');

  if v_user is null then return query select null::uuid,null::text,false,false; return; end if;
  if v_locked is not null and v_locked > now() then
    return query select v_user,v_email,false,true; return;
  end if;
  if v_hash = extensions.crypt(p_pin, v_hash) then
    update public.login_credentials set failed_attempts=0,locked_until=null,updated_at=now() where login_credentials.user_id=v_user;
    return query select v_user,v_email,true,false;
  end if;
  update public.login_credentials
    set failed_attempts=case when v_failed+1 >= 5 then 0 else v_failed+1 end,
        locked_until=case when v_failed+1 >= 5 then now()+interval '15 minutes' else null end,
        updated_at=now()
    where login_credentials.user_id=v_user;
  return query select v_user,v_email,false,(v_failed+1 >= 5);
end;
$$;
revoke all on function public.check_pin_login(text,text) from public, anon, authenticated;
grant execute on function public.check_pin_login(text,text) to service_role;
 then raise exception 'pin_must_be_4_digits'; end if;
  insert into public.login_credentials(user_id,pin_hash,failed_attempts,locked_until,updated_at)
  values (p_user_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 12)), 0, null, now())
  on conflict (user_id) do update set
    pin_hash=excluded.pin_hash, failed_attempts=0, locked_until=null, updated_at=now();
end;
$$;
revoke all on function public.set_user_pin(uuid,text) from public;
grant execute on function public.set_user_pin(uuid,text) to authenticated;

create or replace function public.check_pin_login(p_username text, p_pin text)
returns table(user_id uuid, email text, pin_ok boolean, locked boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare v_user uuid; v_email text; v_hash text; v_failed integer; v_locked timestamptz;
begin
  select p.id, u.email, c.pin_hash, c.failed_attempts, c.locked_until
    into v_user,v_email,v_hash,v_failed,v_locked
  from public.profiles p
  join auth.users u on u.id=p.id
  join public.login_credentials c on c.user_id=p.id
  where lower(p.username)=lower(trim(p_username)) and p.role in ('admin','staff');

  if v_user is null then return query select null::uuid,null::text,false,false; return; end if;
  if v_locked is not null and v_locked > now() then
    return query select v_user,v_email,false,true; return;
  end if;
  if v_hash = extensions.crypt(p_pin, v_hash) then
    update public.login_credentials set failed_attempts=0,locked_until=null,updated_at=now() where login_credentials.user_id=v_user;
    return query select v_user,v_email,true,false;
  end if;
  update public.login_credentials
    set failed_attempts=case when v_failed+1 >= 5 then 0 else v_failed+1 end,
        locked_until=case when v_failed+1 >= 5 then now()+interval '15 minutes' else null end,
        updated_at=now()
    where login_credentials.user_id=v_user;
  return query select v_user,v_email,false,(v_failed+1 >= 5);
end;
$$;
revoke all on function public.check_pin_login(text,text) from public, anon, authenticated;
grant execute on function public.check_pin_login(text,text) to service_role;
