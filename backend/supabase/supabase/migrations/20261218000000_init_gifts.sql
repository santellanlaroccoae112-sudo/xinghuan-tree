-- 仅存储带版本号的密文，客户端的解密密钥不进入数据库。
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gifts', 'gifts', false, 8388608, array['application/octet-stream'])
on conflict (id) do nothing;

-- 已存在的同名桶也必须保持私有。
update storage.buckets
set public = false, file_size_limit = 8388608, allowed_mime_types = array['application/octet-stream']
where id = 'gifts' and (public is distinct from false or file_size_limit is distinct from 8388608
  or allowed_mime_types is distinct from array['application/octet-stream']);

create table if not exists public.gift_meta (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{16}$'),
  expires_at timestamptz not null,
  delete_hash text not null check (delete_hash ~ '^[0-9a-f]{64}$'),
  size_bytes integer not null check (size_bytes >= 29 and size_bytes <= 8388608),
  created_at timestamptz not null default now()
);
create index if not exists gift_meta_expires_at_idx on public.gift_meta (expires_at);
alter table public.gift_meta enable row level security;

create table if not exists public.gift_rate_limits (
  id bigserial primary key,
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index if not exists gift_rate_limits_ip_created_idx on public.gift_rate_limits (ip_hash, created_at desc);
create index if not exists gift_rate_limits_created_idx on public.gift_rate_limits (created_at);
alter table public.gift_rate_limits enable row level security;

revoke all on public.gift_meta, public.gift_rate_limits from public, anon, authenticated;
revoke all on sequence public.gift_rate_limits_id_seq from public, anon, authenticated;
grant select, insert, delete on public.gift_meta, public.gift_rate_limits to service_role;
grant usage on sequence public.gift_rate_limits_id_seq to service_role;

-- 同一来源的检查与占位必须在一个事务中完成，跨 Edge 实例也串行执行。
create or replace function public.reserve_gift_upload(p_ip_hash text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t timestamptz;
  hourly bigint;
  daily bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));
  t := clock_timestamp();
  select count(*) filter (where created_at > t - interval '1 hour'), count(*)
    into hourly, daily
    from public.gift_rate_limits
    where ip_hash = p_ip_hash and created_at > t - interval '24 hours';

  if hourly >= 15 or daily >= 40 then
    return false;
  end if;

  insert into public.gift_rate_limits (ip_hash, created_at) values (p_ip_hash, t);
  if random() < 0.05 then
    delete from public.gift_rate_limits where created_at < t - interval '24 hours';
  end if;
  return true;
end;
$$;

revoke all on function public.reserve_gift_upload(text) from public, anon, authenticated;
grant execute on function public.reserve_gift_upload(text) to service_role;
