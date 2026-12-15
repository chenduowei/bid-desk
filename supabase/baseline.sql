-- 投标工作台：Supabase 数据库基线（新装专用）
-- ============================================================
-- 新建 Supabase 项目时，在 Dashboard → SQL Editor 整份执行本文件即可，
-- 得到与线上库一致的最终形态（projects / calendar_tokens /
-- calendar_token_reads + RLS + 日历订阅函数）。
--
-- 已有旧库不要执行本文件：旧库升级走仓库根目录 supabase.sql 的
-- 增量迁移段落（第 1–15 节，幂等）。本文件是那 15 节演进的终点快照，
-- 不含已下线功能的历史表/列（notification_log / qualifications /
-- projects.checklist 与 AI 五列）——线上旧库里的它们原样保留，不受影响。
--
-- 双列说明：amount / guarantee 是招标原文（自由文本），
-- amount_value+amount_unit / guarantee_amount+guarantee_unit 是结构化数值，
-- 两者是「原文 + 结构化」并存，不是重复存储；界面分别编辑、分别展示。
-- ============================================================

create extension if not exists pgcrypto;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  project_type text not null check (char_length(trim(project_type)) > 0),
  bidding_company text not null default '未填写' check (char_length(trim(bidding_company)) > 0),
  tenderer text,
  amount text,
  contact text not null check (char_length(trim(contact)) > 0),
  bid_date date not null,
  bid_time time,
  result text check (result is null or result in ('已中标', '未中标')),
  guarantee text,
  status text not null default '报名中' check (status in ('报名中', '制作中', '已开标')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  amount_value numeric,
  amount_unit text check (amount_unit is null or amount_unit in ('元', '万元')),
  guarantee_amount numeric,
  guarantee_unit text check (guarantee_unit is null or guarantee_unit in ('元', '万元')),
  guarantee_status text check (guarantee_status is null or guarantee_status in ('未缴纳', '已缴纳', '已退回', '已没收')),
  registration_deadline date,
  inquiry_deadline date,
  clarification_deadline date,
  guarantee_deadline date,
  pdf_text text,
  pdf_filename text,
  pdf_parsed_at timestamptz
);

create index if not exists projects_user_id_bid_date_idx on public.projects (user_id, bid_date);
create index if not exists projects_deleted_at_idx on public.projects (deleted_at);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
before update on public.projects
for each row execute function public.set_updated_at();

alter table public.projects enable row level security;

drop policy if exists "Users can read their own projects" on public.projects;
create policy "Users can read their own projects"
on public.projects for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own projects" on public.projects;
create policy "Users can create their own projects"
on public.projects for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own projects" on public.projects;
create policy "Users can update their own projects"
on public.projects for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own projects" on public.projects;
create policy "Users can delete their own projects"
on public.projects for delete to authenticated
using ((select auth.uid()) = user_id);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.projects to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_rel pr
    join pg_publication p on p.oid = pr.prpubid
    where p.pubname = 'supabase_realtime' and pr.prrelid = 'public.projects'::regclass
  ) then
    alter publication supabase_realtime add table public.projects;
  end if;
end;
$$;

-- 日历订阅令牌：新令牌只保存 SHA-256 哈希，明文只存在于生成设备的 localStorage；
-- token 列仅为旧版本明文令牌保留兼容读取。expires_at 默认 180 天。
create table if not exists public.calendar_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text unique,
  token_hash text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '180 days'),
  last_read_at timestamptz
);
create unique index if not exists calendar_tokens_token_hash_idx
  on public.calendar_tokens (token_hash) where token_hash is not null;
alter table public.calendar_tokens enable row level security;

drop policy if exists "Users can read their own calendar tokens" on public.calendar_tokens;
create policy "Users can read their own calendar tokens"
on public.calendar_tokens for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own calendar tokens" on public.calendar_tokens;
create policy "Users can create their own calendar tokens"
on public.calendar_tokens for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own calendar tokens" on public.calendar_tokens;
create policy "Users can delete their own calendar tokens"
on public.calendar_tokens for delete to authenticated
using ((select auth.uid()) = user_id);

grant select, insert, delete on public.calendar_tokens to authenticated;

-- 订阅读取日志（60 次/小时限流）：只由 SECURITY DEFINER 函数写，
-- RLS 开启但不建策略（直接访问全拒绝）。
create table if not exists public.calendar_token_reads (
  id bigint generated always as identity primary key,
  token text,
  token_hash text,
  read_at timestamptz not null default now()
);
alter table public.calendar_token_reads enable row level security;
create index if not exists calendar_token_reads_token_read_at_idx
  on public.calendar_token_reads (token, read_at);
create index if not exists calendar_token_reads_hash_read_at_idx
  on public.calendar_token_reads (token_hash, read_at);

-- 凭令牌只读待开标项目（最小字段集）；令牌无效返回空集，不暴露存在性。
drop function if exists public.get_calendar_projects(text);
create or replace function public.get_calendar_projects(p_token text)
returns table (
  id uuid,
  name text,
  bid_date date,
  bid_time time,
  project_type text,
  bidding_company text
)
language sql
security definer
stable
set search_path = public, extensions
as $$
  select p.id, p.name, p.bid_date, p.bid_time, p.project_type, p.bidding_company
  from public.projects p
  join public.calendar_tokens t
    on (t.token_hash = encode(digest(p_token, 'sha256'), 'hex')
        or (t.token_hash is null and t.token = p_token))
   and t.user_id = p.user_id
  where (t.expires_at is null or t.expires_at > now())
    and p.deleted_at is null
    and p.bid_date >= current_date
  order by p.bid_date asc;
$$;
revoke all on function public.get_calendar_projects(text) from public;
grant execute on function public.get_calendar_projects(text) to anon, authenticated;

-- 60 次/小时限流：同一令牌先拿事务级 advisory lock，再计数并写入，避免并发请求同时越过阈值。
-- search_path 同 get_calendar_projects：digest() 来自 extensions schema 下的 pgcrypto。
drop function if exists public.record_calendar_token_read(text);
create or replace function public.record_calendar_token_read(p_token text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_count int;
  v_valid boolean;
  v_token_hash text := encode(digest(p_token, 'sha256'), 'hex');
begin
  perform pg_advisory_xact_lock(hashtextextended(v_token_hash, 0));
  delete from public.calendar_token_reads
   where read_at <= now() - interval '1 hour';
  select exists (
    select 1 from public.calendar_tokens t
    where (t.token_hash = v_token_hash
       or (t.token_hash is null and t.token = p_token))
      and (t.expires_at is null or t.expires_at > now())
  ) into v_valid;
  if not v_valid then
    return 'invalid';
  end if;
  select count(*) into v_count
    from public.calendar_token_reads
   where (token_hash = v_token_hash or (token_hash is null and token = p_token))
     and read_at > now() - interval '1 hour';
  if v_count >= 60 then
    return 'rate_limited';
  end if;
  insert into public.calendar_token_reads (token_hash) values (v_token_hash);
  update public.calendar_tokens
     set last_read_at = now()
   where (token_hash = v_token_hash or (token_hash is null and token = p_token));
  return 'ok';
end;
$$;
revoke all on function public.record_calendar_token_read(text) from public;
grant execute on function public.record_calendar_token_read(text) to anon, authenticated;
