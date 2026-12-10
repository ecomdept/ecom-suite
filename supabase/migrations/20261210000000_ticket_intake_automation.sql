-- Richer ticket intake, automatic routing and labels, and screenshot
-- attachments.

alter type public.ticket_type add value if not exists 'content_update';

alter table public.tickets
  add column if not exists labels text[] not null default '{}',
  add column if not exists page_url text,
  add column if not exists environment text,
  add column if not exists business_impact text,
  add column if not exists needed_by date,
  add column if not exists needed_by_reason text,
  add column if not exists last_activity_at timestamptz not null default timezone('utc', now());

alter table public.tickets drop constraint if exists tickets_page_url_length;
alter table public.tickets add constraint tickets_page_url_length check (page_url is null or char_length(page_url) <= 2000);
alter table public.tickets drop constraint if exists tickets_environment_length;
alter table public.tickets add constraint tickets_environment_length check (environment is null or char_length(environment) <= 300);
alter table public.tickets drop constraint if exists tickets_business_impact_length;
alter table public.tickets add constraint tickets_business_impact_length check (business_impact is null or char_length(business_impact) <= 2000);
alter table public.tickets drop constraint if exists tickets_needed_by_reason_length;
alter table public.tickets add constraint tickets_needed_by_reason_length check (needed_by_reason is null or char_length(needed_by_reason) <= 300);
alter table public.tickets drop constraint if exists tickets_labels_count;
alter table public.tickets add constraint tickets_labels_count check (cardinality(labels) <= 12);

update public.tickets set last_activity_at = updated_at where last_activity_at > updated_at;

create index if not exists tickets_labels_idx on public.tickets using gin (labels);
create index if not exists tickets_last_activity_idx on public.tickets (project_id, last_activity_at);

-- ---------------------------------------------------------------------------
-- Activity rows written by automation have no human actor.
-- ---------------------------------------------------------------------------

create or replace function public.record_ticket_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := case
    when coalesce(current_setting('app.system_action', true), '') = 'true' then null
    else (select auth.uid())
  end;
begin
  if tg_op = 'INSERT' then
    insert into public.ticket_activity (ticket_id, project_id, actor_id, event, to_value)
    values (new.id, new.project_id, coalesce(actor, new.created_by), 'created', new.status::text);
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.ticket_activity (ticket_id, project_id, actor_id, event, from_value, to_value)
    values (new.id, new.project_id, actor, 'status_changed', old.status::text, new.status::text);
  end if;

  if new.approval_status is distinct from old.approval_status then
    insert into public.ticket_activity (ticket_id, project_id, actor_id, event, from_value, to_value)
    values (new.id, new.project_id, actor, 'approval_changed', old.approval_status::text, new.approval_status::text);
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    insert into public.ticket_activity (ticket_id, project_id, actor_id, event, from_value, to_value, is_internal)
    values (new.id, new.project_id, actor, 'assignee_changed', old.assignee_id::text, new.assignee_id::text, true);
  end if;

  if new.priority is distinct from old.priority then
    insert into public.ticket_activity (ticket_id, project_id, actor_id, event, from_value, to_value)
    values (new.id, new.project_id, actor, 'priority_changed', old.priority::text, new.priority::text);
  end if;

  if new.due_date is distinct from old.due_date then
    insert into public.ticket_activity (ticket_id, project_id, actor_id, event, from_value, to_value)
    values (new.id, new.project_id, actor, 'due_date_changed', old.due_date::text, new.due_date::text);
  end if;

  if new.estimated_hours is distinct from old.estimated_hours then
    insert into public.ticket_activity (ticket_id, project_id, actor_id, event, from_value, to_value)
    values (new.id, new.project_id, actor, 'estimate_changed', old.estimated_hours::text, new.estimated_hours::text);
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Labels and routing.
-- ---------------------------------------------------------------------------

create or replace function public.add_business_days(start_date date, days integer)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  result date := start_date;
  remaining integer := greatest(days, 0);
begin
  while remaining > 0 loop
    result := result + 1;
    if extract(isodow from result) < 6 then
      remaining := remaining - 1;
    end if;
  end loop;
  return result;
end;
$$;

create or replace function public.suggest_ticket_labels(
  ticket_title text,
  ticket_description text,
  ticket_page_url text,
  platforms text[]
)
returns text[]
language sql
immutable
set search_path = ''
as $$
  with source as (
    select lower(concat_ws(' ', ticket_title, ticket_description, ticket_page_url)) as text
  ),
  rules(label, pattern) as (
    values
      ('checkout', 'checkout|payment|shipping rate|discount code'),
      ('cart', '\mcart\M|add to cart|cart drawer|mini.?cart'),
      ('product-page', 'product page|\mpdp\M|/products/|variant|swatch'),
      ('collection', 'collection|/collections/|\mplp\M|filter|sort by'),
      ('navigation', '\mmenu\M|navigation|\mnav\M|header|footer|mega.?menu'),
      ('performance', '\mslow|speed|performance|\mlcp\M|\mcls\M|load time|pagespeed|lighthouse'),
      ('accessibility', 'accessib|\mada\M|wcag|screen reader|contrast|keyboard'),
      ('tracking', 'analytics|tracking|pixel|\mgtm\M|\mga4\M|conversion'),
      ('email', 'email|klaviyo|newsletter|\mflow\M'),
      ('seo', '\mseo\M|meta title|meta description|schema|sitemap|redirect'),
      ('content', '\mcopy\M|wording|banner|image|content|translation')
  )
  select coalesce(array_agg(distinct label order by label), '{}')
  from (
    select rules.label from rules, source where source.text ~ rules.pattern
    union
    select unnest(coalesce(platforms, '{}'))
  ) as matched(label);
$$;

create or replace function public.project_primary_developer(target_project_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select accounts.primary_developer_id
  from public.client_accounts as accounts
  join public.project_members as members
    on members.project_id = accounts.project_id and members.user_id = accounts.primary_developer_id
  where accounts.project_id = target_project_id;
$$;

create or replace function public.project_lead_manager(target_project_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select accounts.project_manager_id
      from public.client_accounts as accounts
      join public.project_members as members
        on members.project_id = accounts.project_id and members.user_id = accounts.project_manager_id
      where accounts.project_id = target_project_id
    ),
    (
      select members.user_id
      from public.project_members as members
      join public.user_roles as roles on roles.user_id = members.user_id
      where members.project_id = target_project_id
        and (roles.role = 'project_manager'::public.app_role or 'project_manager'::public.app_role = any(roles.additional_roles))
      order by members.added_at
      limit 1
    )
  );
$$;

revoke all on function public.project_primary_developer(uuid) from public, anon, authenticated;
revoke all on function public.project_lead_manager(uuid) from public, anon, authenticated;

-- Runs after insert because the client insert policy requires an empty
-- assignee; routing then happens with definer rights.
create or replace function public.route_new_ticket()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  from_client boolean := exists (
    select 1 from public.user_roles
    where user_id = new.created_by and role = 'client'::public.app_role
  );
  next_assignee uuid := new.assignee_id;
  next_due date := new.due_date;
  next_labels text[];
begin
  if next_assignee is null then
    next_assignee := case
      when from_client then public.project_lead_manager(new.project_id)
      else coalesce(public.project_primary_developer(new.project_id), public.project_lead_manager(new.project_id))
    end;
  end if;

  if next_due is null and from_client then
    next_due := coalesce(
      new.needed_by,
      public.add_business_days(
        (timezone('utc', now()))::date,
        case new.priority
          when 'high'::public.ticket_priority then 3
          when 'medium'::public.ticket_priority then 10
          else 20
        end
      )
    );
  end if;

  next_labels := (
    select coalesce(array_agg(distinct label order by label), '{}')
    from unnest(
      new.labels
      || public.suggest_ticket_labels(new.title, new.description, new.page_url, new.affected_platforms::text[])
      || case when from_client then array['client-request'] else '{}'::text[] end
    ) as label
  );

  perform set_config('app.system_action', 'true', true);
  update public.tickets
  set assignee_id = next_assignee,
      due_date = next_due,
      labels = next_labels[1:12]
  where id = new.id
    and (assignee_id is distinct from next_assignee or due_date is distinct from next_due or labels is distinct from next_labels[1:12]);
  perform set_config('app.system_action', 'false', true);

  return new;
end;
$$;

revoke all on function public.route_new_ticket() from public, anon, authenticated;

drop trigger if exists assign_client_request_to_project_manager on public.tickets;
drop trigger if exists route_new_ticket on public.tickets;
create trigger route_new_ticket
  after insert on public.tickets
  for each row execute procedure public.route_new_ticket();

create or replace function public.route_new_subtask()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_project_id uuid;
  next_assignee uuid;
begin
  if new.assignee_id is not null or new.subtask_type = 'general'::public.subtask_type then
    return new;
  end if;

  select project_id into parent_project_id from public.tickets where id = new.ticket_id;

  next_assignee := case new.subtask_type
    when 'qa'::public.subtask_type then public.project_lead_manager(parent_project_id)
    else coalesce(public.project_primary_developer(parent_project_id), public.project_lead_manager(parent_project_id))
  end;

  if next_assignee is not null then
    update public.ticket_subtasks set assignee_id = next_assignee where id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.route_new_subtask() from public, anon, authenticated;

drop trigger if exists route_new_subtask on public.ticket_subtasks;
create trigger route_new_subtask
  after insert on public.ticket_subtasks
  for each row execute procedure public.route_new_subtask();

create or replace function public.touch_ticket_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'tickets' then
    new.last_activity_at := timezone('utc', now());
    return new;
  end if;

  update public.tickets
  set last_activity_at = timezone('utc', now())
  where id = new.ticket_id;
  return new;
end;
$$;

revoke all on function public.touch_ticket_activity() from public, anon, authenticated;

drop trigger if exists touch_ticket_activity on public.tickets;
create trigger touch_ticket_activity
  before update on public.tickets
  for each row execute procedure public.touch_ticket_activity();

drop trigger if exists touch_ticket_activity on public.ticket_comments;
create trigger touch_ticket_activity
  after insert on public.ticket_comments
  for each row execute procedure public.touch_ticket_activity();

drop trigger if exists touch_ticket_activity on public.ticket_subtasks;
create trigger touch_ticket_activity
  after update of is_completed on public.ticket_subtasks
  for each row execute procedure public.touch_ticket_activity();

-- ---------------------------------------------------------------------------
-- Screenshot attachments.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ticket-attachments', 'ticket-attachments', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.ticket_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 200),
  content_type text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists ticket_attachments_ticket_idx on public.ticket_attachments (ticket_id, created_at);

alter table public.ticket_attachments enable row level security;

drop policy if exists "Ticket viewers can read attachments" on public.ticket_attachments;
create policy "Ticket viewers can read attachments"
  on public.ticket_attachments for select to authenticated
  using ((select public.can_access_ticket(ticket_id)));

drop policy if exists "Ticket viewers can add attachments" on public.ticket_attachments;
create policy "Ticket viewers can add attachments"
  on public.ticket_attachments for insert to authenticated
  with check (
    (select public.can_access_ticket(ticket_id))
    and uploaded_by = (select auth.uid())
    and storage_path like ticket_id::text || '/%'
  );

drop policy if exists "Uploaders and managers can remove attachments" on public.ticket_attachments;
create policy "Uploaders and managers can remove attachments"
  on public.ticket_attachments for delete to authenticated
  using (
    uploaded_by = (select auth.uid())
    or (select public.can_manage_project_tickets((select project_id from public.tickets where id = ticket_id)))
  );

drop policy if exists "Ticket viewers can read attachment files" on storage.objects;
create policy "Ticket viewers can read attachment files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'ticket-attachments'
    and (select public.can_access_ticket(((storage.foldername(name))[1])::uuid))
  );

drop policy if exists "Ticket viewers can upload attachment files" on storage.objects;
create policy "Ticket viewers can upload attachment files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ticket-attachments'
    and (select public.can_access_ticket(((storage.foldername(name))[1])::uuid))
  );

drop policy if exists "Uploaders can delete attachment files" on storage.objects;
create policy "Uploaders can delete attachment files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'ticket-attachments'
    and (
      owner_id = (select auth.uid())::text
      or (select public.can_manage_project_tickets((select project_id from public.tickets where id = ((storage.foldername(name))[1])::uuid)))
    )
  );

notify pgrst, 'reload schema';
