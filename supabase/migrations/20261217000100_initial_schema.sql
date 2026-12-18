-- Initial schema for the Total Sports single-company pilot.
-- Apply only to a fresh Supabase project after reviewing the remote dry run.

create extension if not exists pgcrypto;

create type public.app_role as enum ('admin', 'manager', 'employee');
create type public.msg_channel as enum ('whatsapp', 'sms', 'email');
create type public.week_status as enum ('draft', 'published');

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  timezone text not null default 'Africa/Johannesburg',
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role public.app_role not null default 'employee',
  branch_id uuid references public.branches(id),
  created_at timestamptz not null default now()
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  user_id uuid unique references auth.users(id) on delete set null,
  employee_number text not null,
  full_name text not null,
  email text,
  contact text,
  channel public.msg_channel not null default 'whatsapp',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (branch_id, employee_number)
);

create table public.shift_types (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  name text not null,
  starts_at time not null,
  ends_at time not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (branch_id, name),
  unique (branch_id, id)
);

create table public.schedule_weeks (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  status public.week_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (branch_id, week_start),
  unique (branch_id, id)
);

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  week_id uuid not null,
  employee_id uuid not null references public.employees(id),
  shift_type_id uuid not null,
  work_date date not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (branch_id, week_id) references public.schedule_weeks(branch_id, id) on delete cascade,
  foreign key (branch_id, shift_type_id) references public.shift_types(branch_id, id),
  unique (employee_id, work_date)
);

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  branch_id uuid not null references public.branches(id),
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  source text not null default 'app',
  edit_reason text,
  created_at timestamptz not null default now(),
  check (clock_out is null or clock_out > clock_in)
);
create unique index one_open_entry_per_employee on public.time_entries (employee_id) where clock_out is null;
create index time_entries_branch_clock_in on public.time_entries (branch_id, clock_in);
create index employees_branch_active on public.employees (branch_id, active);
create index shifts_week_date on public.shifts (week_id, work_date);

create table public.time_entry_audits (
  id bigint generated always as identity primary key,
  entry_id uuid not null references public.time_entries(id),
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  reason text not null,
  old_row jsonb not null,
  new_row jsonb not null
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  week_id uuid references public.schedule_weeks(id),
  channel public.msg_channel not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  provider_id text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

-- Authenticated user's branch-scoped role helpers. An empty search_path plus schema-qualified objects prevents untrusted
-- objects from being resolved inside SECURITY DEFINER functions.
create function public.auth_role() returns public.app_role
language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = auth.uid() $$;

create function public.auth_branch() returns uuid
language sql stable security definer set search_path = ''
as $$ select branch_id from public.profiles where id = auth.uid() $$;

create function public.auth_employee() returns uuid
language sql stable security definer set search_path = ''
as $$ select id from public.employees where user_id = auth.uid() and active $$;

create function public.can_manage(target_branch uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(public.auth_role() = 'admin' or
  (public.auth_role() = 'manager' and public.auth_branch() = target_branch), false) $$;

revoke all on function public.auth_role() from public, anon;
revoke all on function public.auth_branch() from public, anon;
revoke all on function public.auth_employee() from public, anon;
revoke all on function public.can_manage(uuid) from public, anon;
grant execute on function public.auth_role() to authenticated;
grant execute on function public.auth_branch() to authenticated;
grant execute on function public.auth_employee() to authenticated;
grant execute on function public.can_manage(uuid) to authenticated;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Clock entries always use database time. The partial unique index protects
-- against duplicate open punches, including concurrent requests.
create function public.clock_in() returns public.time_entries
language plpgsql security definer set search_path = ''
as $$
declare emp public.employees; entry public.time_entries;
begin
  select * into emp from public.employees
    where user_id = auth.uid() and active for update;
  if not found then raise exception 'No active employee record for this login'; end if;
  insert into public.time_entries (employee_id, branch_id)
    values (emp.id, emp.branch_id) returning * into entry;
  return entry;
exception when unique_violation then
  raise exception 'Already clocked in';
end $$;

create function public.clock_out() returns public.time_entries
language plpgsql security definer set search_path = ''
as $$
declare emp public.employees; entry public.time_entries;
begin
  select * into emp from public.employees
    where user_id = auth.uid() and active for update;
  if not found then raise exception 'No active employee record for this login'; end if;
  update public.time_entries
    set clock_out = now(), edit_reason = 'Employee clock-out'
    where employee_id = emp.id and clock_out is null
    returning * into entry;
  if not found then raise exception 'Not clocked in'; end if;
  return entry;
end $$;

create function public.audit_time_entry() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (new.id, new.employee_id, new.branch_id, new.source, new.created_at)
    is distinct from (old.id, old.employee_id, old.branch_id, old.source, old.created_at) then
    raise exception 'Time entry identity and source fields are immutable';
  end if;
  if (new.clock_in, new.clock_out) is distinct from (old.clock_in, old.clock_out) then
    if coalesce(trim(new.edit_reason), '') = '' then
      raise exception 'A reason is required to change time entries';
    end if;
    insert into public.time_entry_audits (entry_id, changed_by, reason, old_row, new_row)
      values (old.id, auth.uid(), trim(new.edit_reason), to_jsonb(old), to_jsonb(new));
    new.edit_reason := null;
  end if;
  return new;
end $$;
create trigger time_entries_audit
before update on public.time_entries
for each row execute function public.audit_time_entry();

-- Row-level security is the data boundary; the browser never uses a service key.
alter table public.branches enable row level security;
alter table public.profiles enable row level security;
alter table public.employees enable row level security;
alter table public.shift_types enable row level security;
alter table public.schedule_weeks enable row level security;
alter table public.shifts enable row level security;
alter table public.time_entries enable row level security;
alter table public.time_entry_audits enable row level security;
alter table public.notifications enable row level security;

create policy branches_read on public.branches for select to authenticated
  using (id = public.auth_branch() or public.auth_role() = 'admin');
create policy branches_admin on public.branches for all to authenticated
  using (public.auth_role() = 'admin') with check (public.auth_role() = 'admin');

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.can_manage(branch_id));

create policy employees_read on public.employees for select to authenticated
  using (user_id = auth.uid() or public.can_manage(branch_id));

create policy shift_types_read on public.shift_types for select to authenticated
  using (branch_id = public.auth_branch() or public.auth_role() = 'admin');
create policy shift_types_write on public.shift_types for all to authenticated
  using (public.can_manage(branch_id)) with check (public.can_manage(branch_id));

create policy weeks_read on public.schedule_weeks for select to authenticated
  using (public.can_manage(branch_id) or
    (status = 'published' and branch_id = public.auth_branch()));
create policy weeks_write on public.schedule_weeks for all to authenticated
  using (public.can_manage(branch_id)) with check (public.can_manage(branch_id));

create policy shifts_manage on public.shifts for all to authenticated
  using (public.can_manage(branch_id))
  with check (
    public.can_manage(branch_id)
    and exists (select 1 from public.schedule_weeks w
      where w.id = public.shifts.week_id and w.branch_id = public.shifts.branch_id)
    and exists (select 1 from public.employees e
      where e.id = public.shifts.employee_id and e.branch_id = public.shifts.branch_id and e.active)
    and exists (select 1 from public.shift_types st
      where st.id = public.shifts.shift_type_id and st.branch_id = public.shifts.branch_id)
  );
create policy shifts_own_published on public.shifts for select to authenticated
  using (public.shifts.employee_id = public.auth_employee() and exists (
    select 1 from public.schedule_weeks w
    where w.id = public.shifts.week_id and w.branch_id = public.shifts.branch_id and w.status = 'published'));

create policy entries_read on public.time_entries for select to authenticated
  using (employee_id = public.auth_employee() or public.can_manage(branch_id));
create policy entries_manager_edit on public.time_entries for update to authenticated
  using (public.can_manage(branch_id)) with check (public.can_manage(branch_id));

create policy audits_read on public.time_entry_audits for select to authenticated
  using (exists (select 1 from public.time_entries t
    where t.id = entry_id and public.can_manage(t.branch_id)));

create policy notifications_read on public.notifications for select to authenticated
  using (exists (select 1 from public.employees e where e.id = employee_id
    and (e.user_id = auth.uid() or public.can_manage(e.branch_id))));

grant usage on schema public to authenticated, service_role;
grant select on public.branches, public.profiles, public.employees, public.shift_types,
  public.schedule_weeks, public.shifts, public.time_entries, public.time_entry_audits,
  public.notifications to authenticated;
grant insert, update, delete on public.branches, public.shift_types,
  public.schedule_weeks, public.shifts to authenticated;
grant update on public.time_entries to authenticated;

revoke all on function public.clock_in() from public, anon;
revoke all on function public.clock_out() from public, anon;
grant execute on function public.clock_in() to authenticated;
grant execute on function public.clock_out() to authenticated;
revoke delete on public.time_entries from authenticated;

-- Server-only helper invoked after an authenticated manager requests an invite.
-- The web client cannot execute it; only the server's private service key can.
create function public.provision_employee_admin(
  p_user_id uuid,
  p_branch_id uuid,
  p_employee_number text,
  p_full_name text,
  p_email text,
  p_contact text,
  p_channel public.msg_channel
) returns public.employees
language plpgsql security definer set search_path = ''
as $$
declare employee public.employees;
begin
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'Invited auth account not found';
  end if;
  update public.profiles set full_name = trim(p_full_name), branch_id = p_branch_id,
    role = 'employee' where id = p_user_id;
  if not found then raise exception 'Profile for invited account not found'; end if;
  insert into public.employees (branch_id, user_id, employee_number, full_name, email, contact, channel)
    values (p_branch_id, p_user_id, trim(p_employee_number), trim(p_full_name),
      lower(trim(p_email)), nullif(trim(p_contact), ''), p_channel)
    returning * into employee;
  return employee;
end $$;
revoke all on function public.provision_employee_admin(uuid, uuid, text, text, text, text, public.msg_channel) from public, anon, authenticated;
grant execute on function public.provision_employee_admin(uuid, uuid, text, text, text, text, public.msg_channel) to service_role;

-- Sample branch and shifts. Replace these names/times to match the pilot branch.
with branch as (
  insert into public.branches (name) values ('Main branch') returning id
)
insert into public.shift_types (branch_id, name, starts_at, ends_at)
select branch.id, shifts.name, shifts.starts_at::time, shifts.ends_at::time
from branch cross join (values
  ('Open', '07:00', '15:00'),
  ('Mid', '11:00', '19:00'),
  ('Close', '15:00', '23:00')
) as shifts(name, starts_at, ends_at);
