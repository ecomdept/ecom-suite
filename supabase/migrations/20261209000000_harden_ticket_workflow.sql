-- Hardens the delivery workflow: role checks inside the workflow RPCs, a
-- transition guard for contributors, server-side subtask completion, correct
-- time attribution, a ticket activity log and missing indexes.
--
-- Depends on 20261005070000, 20261005120000 and 20261005150000. Apply those
-- first if the database was set up by pasting migrations into the SQL editor.

-- ---------------------------------------------------------------------------
-- Role helpers
-- ---------------------------------------------------------------------------

create or replace function public.user_is_agency(check_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = check_user_id
      and role in (
        'admin'::public.app_role,
        'project_manager'::public.app_role,
        'developer'::public.app_role,
        'designer'::public.app_role
      )
  );
$$;

revoke all on function public.user_is_agency(uuid) from public, anon;
grant execute on function public.user_is_agency(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Timesheet edits: `current_role` is a reserved SQL keyword, so the variable
-- of that name was shadowed by the session role and every call failed.
-- ---------------------------------------------------------------------------

create or replace function public.update_timesheet_entry(
  target_entry_id uuid,
  next_hours numeric,
  next_work_date date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_entry public.ticket_time_entries%rowtype;
  hours_delta numeric(10, 2);
  actor_role public.app_role;
begin
  if next_hours = 0 or abs(next_hours) > 24 then
    raise exception 'Timesheet entries must be non-zero and between -24 and 24 hours';
  end if;

  select * into target_entry
  from public.ticket_time_entries
  where id = target_entry_id
  for update;

  if target_entry.id is null then
    raise exception 'Timesheet entry not found';
  end if;

  select role into actor_role
  from public.user_roles
  where user_id = (select auth.uid());

  if actor_role is null or actor_role = 'client'::public.app_role then
    raise exception 'Timesheets are only available to agency team members';
  end if;

  if actor_role not in ('admin'::public.app_role, 'project_manager'::public.app_role)
    and target_entry.worker_id is distinct from (select auth.uid()) then
    raise exception 'You can only update your own timesheet';
  end if;

  hours_delta := next_hours - target_entry.hours;
  perform set_config('app.adjusting_timesheet', 'true', true);

  update public.ticket_time_entries
  set hours = next_hours,
      work_date = next_work_date,
      updated_at = timezone('utc', now())
  where id = target_entry_id;

  if hours_delta <> 0 then
    if target_entry.subtask_id is not null then
      update public.ticket_subtasks
      set logged_hours = greatest(0, logged_hours + hours_delta)
      where id = target_entry.subtask_id;
    else
      update public.tickets
      set logged_hours = greatest(0, logged_hours + hours_delta)
      where id = target_entry.ticket_id;
    end if;
  end if;

  perform set_config('app.adjusting_timesheet', 'false', true);
end;
$$;

revoke all on function public.update_timesheet_entry(uuid, numeric, date) from public, anon;
grant execute on function public.update_timesheet_entry(uuid, numeric, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Time attribution: hours belong to the assignee only when the assignee is on
-- the agency team. Tickets waiting on a client are assigned to the client, and
-- their hours must not land on the client's timesheet.
-- ---------------------------------------------------------------------------

create or replace function public.record_ticket_time_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hours_delta numeric(10, 2);
begin
  if current_setting('app.adjusting_timesheet', true) = 'true' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    hours_delta := coalesce(new.logged_hours, 0);
  else
    hours_delta := coalesce(new.logged_hours, 0) - coalesce(old.logged_hours, 0);
  end if;

  if hours_delta <> 0 then
    insert into public.ticket_time_entries (
      ticket_id, project_id, hours, recorded_by, worker_id, work_date
    ) values (
      new.id,
      new.project_id,
      hours_delta,
      (select auth.uid()),
      case
        when new.assignee_id is not null and public.user_is_agency(new.assignee_id) then new.assignee_id
        else (select auth.uid())
      end,
      current_date
    );
  end if;

  return new;
end;
$$;

create or replace function public.record_subtask_time_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hours_delta numeric(10, 2);
  parent_project_id uuid;
begin
  if current_setting('app.adjusting_timesheet', true) = 'true' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    hours_delta := coalesce(new.logged_hours, 0);
  else
    hours_delta := coalesce(new.logged_hours, 0) - coalesce(old.logged_hours, 0);
  end if;

  if hours_delta <> 0 then
    select project_id into parent_project_id
    from public.tickets
    where id = new.ticket_id;

    insert into public.ticket_time_entries (
      ticket_id, subtask_id, project_id, hours, recorded_by, worker_id, work_date
    ) values (
      new.ticket_id,
      new.id,
      parent_project_id,
      hours_delta,
      (select auth.uid()),
      case
        when new.assignee_id is not null and public.user_is_agency(new.assignee_id) then new.assignee_id
        else (select auth.uid())
      end,
      current_date
    );
  end if;

  return new;
end;
$$;

revoke all on function public.record_ticket_time_change() from public, anon, authenticated;
revoke all on function public.record_subtask_time_change() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ticket requests: clients and contributors can only open draft requests, so
-- they cannot seed a ticket that is already waiting on estimate or UAT sign-off.
-- ---------------------------------------------------------------------------

drop policy if exists "Project members can request tickets" on public.tickets;
create policy "Project members can request tickets"
  on public.tickets
  for insert
  to authenticated
  with check (
    (select public.is_project_member(project_id))
    and created_by = (select auth.uid())
    and status = 'backlog'::public.ticket_status
    and estimated_hours = 0
    and logged_hours = 0
    and billable_amount = 0
    and assignee_id is null
    and dev_notes is null
    and approval_status = 'draft'::public.ticket_approval_status
    and work_category is null
    and previous_estimated_hours is null
    and estimate_change_previous_status is null
    and estimate_change_previous_assignee_id is null
  );

-- ---------------------------------------------------------------------------
-- Board moves. Managers can place a ticket in any column. Developers and
-- designers can only move work between Backlog and In progress (and archive
-- delivered work): client approval, UAT and deployment are driven by the
-- workflow subtasks so they cannot be skipped from the board.
-- ---------------------------------------------------------------------------

create or replace function public.move_ticket_status(
  target_ticket_id uuid,
  next_status public.ticket_status
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_project_id uuid;
  current_status public.ticket_status;
  current_approval public.ticket_approval_status;
begin
  select project_id, status, approval_status
    into target_project_id, current_status, current_approval
  from public.tickets
  where id = target_ticket_id
  for update;

  if target_project_id is null then
    raise exception 'Ticket not found';
  end if;

  if current_status = next_status then
    return;
  end if;

  if (select public.can_manage_project_tickets(target_project_id)) then
    update public.tickets set status = next_status where id = target_ticket_id;
    return;
  end if;

  if not (select public.can_work_on_ticket(target_ticket_id)) then
    raise exception 'Only assigned agency team members can update ticket status';
  end if;

  if not (
    (current_status in ('backlog'::public.ticket_status, 'in_progress'::public.ticket_status)
      and next_status in ('backlog'::public.ticket_status, 'in_progress'::public.ticket_status))
    or (current_status = 'completed'::public.ticket_status
      and next_status = 'archived'::public.ticket_status)
  ) then
    raise exception 'This status change must go through the ticket workflow';
  end if;

  if next_status = 'in_progress'::public.ticket_status
    and current_approval = 'pending'::public.ticket_approval_status then
    raise exception 'The client has not approved this estimate yet';
  end if;

  update public.tickets set status = next_status where id = target_ticket_id;
end;
$$;

revoke all on function public.move_ticket_status(uuid, public.ticket_status) from public, anon;
grant execute on function public.move_ticket_status(uuid, public.ticket_status) to authenticated;

-- ---------------------------------------------------------------------------
-- Workflow subtask completion. Contributors may complete their subtasks but
-- the tickets table only accepts updates from managers, so the follow-on
-- ticket transition runs here after the caller's access is checked.
-- ---------------------------------------------------------------------------

create or replace function public.apply_subtask_completion(
  target_subtask_id uuid,
  handoff_preview_url text default null,
  handoff_notes text default null
)
returns public.ticket_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  completed_subtask public.ticket_subtasks%rowtype;
  target_ticket public.tickets%rowtype;
  qa_assignee uuid;
begin
  select * into completed_subtask
  from public.ticket_subtasks
  where id = target_subtask_id;

  if completed_subtask.id is null or not completed_subtask.is_completed then
    raise exception 'Subtask is not completed';
  end if;

  if not (select public.can_work_on_ticket(completed_subtask.ticket_id)) then
    raise exception 'You cannot update this ticket';
  end if;

  select * into target_ticket
  from public.tickets
  where id = completed_subtask.ticket_id
  for update;

  if target_ticket.status in ('completed'::public.ticket_status, 'archived'::public.ticket_status) then
    return target_ticket.status;
  end if;

  if (completed_subtask.subtask_type = 'qa'::public.subtask_type
    or (not completed_subtask.is_internal and completed_subtask.title = 'Client feedback'))
    and target_ticket.status = 'in_progress'::public.ticket_status then
    update public.tickets set
      status = 'client_uat'::public.ticket_status,
      approval_status = 'uat_pending'::public.ticket_approval_status,
      uat_requested_at = timezone('utc', now()),
      uat_approved_at = null,
      assignee_id = target_ticket.created_by
    where id = target_ticket.id;
    return 'client_uat'::public.ticket_status;
  end if;

  if completed_subtask.subtask_type = 'dev'::public.subtask_type
    and target_ticket.status in ('backlog'::public.ticket_status, 'in_progress'::public.ticket_status) then
    select assignee_id into qa_assignee
    from public.ticket_subtasks
    where ticket_id = target_ticket.id
      and subtask_type = 'qa'::public.subtask_type
    order by created_at
    limit 1;

    update public.tickets set
      status = 'in_progress'::public.ticket_status,
      assignee_id = qa_assignee,
      preview_url = coalesce(nullif(btrim(handoff_preview_url), ''), preview_url),
      dev_notes = coalesce(nullif(btrim(handoff_notes), ''), dev_notes)
    where id = target_ticket.id;
    return 'in_progress'::public.ticket_status;
  end if;

  if completed_subtask.subtask_type = 'deploy'::public.subtask_type
    and target_ticket.approval_status = 'uat_approved'::public.ticket_approval_status then
    update public.tickets set
      status = 'completed'::public.ticket_status,
      assignee_id = null
    where id = target_ticket.id;
    return 'completed'::public.ticket_status;
  end if;

  return target_ticket.status;
end;
$$;

revoke all on function public.apply_subtask_completion(uuid, text, text) from public, anon;
grant execute on function public.apply_subtask_completion(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Approval responses: only a client on the project can answer an estimate or
-- UAT request. A missing role row no longer slips through the comparison.
-- ---------------------------------------------------------------------------

create or replace function public.respond_to_ticket_estimate(target_ticket_id uuid, approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_project_id uuid;
  current_approval public.ticket_approval_status;
  actor_role public.app_role;
  assigned_pm_id uuid;
  prior_estimate numeric;
  prior_status public.ticket_status;
  prior_assignee_id uuid;
begin
  select
    project_id,
    approval_status,
    previous_estimated_hours,
    estimate_change_previous_status,
    estimate_change_previous_assignee_id
  into
    target_project_id,
    current_approval,
    prior_estimate,
    prior_status,
    prior_assignee_id
  from public.tickets
  where id = target_ticket_id
  for update;

  select role into actor_role
  from public.user_roles
  where user_id = (select auth.uid());

  if target_project_id is null
    or actor_role is distinct from 'client'::public.app_role
    or current_approval <> 'pending'::public.ticket_approval_status
    or not exists (
      select 1
      from public.project_members
      where project_id = target_project_id
        and user_id = (select auth.uid())
    ) then
    raise exception 'This estimate cannot be actioned by the current user';
  end if;

  select coalesce(
    (
      select accounts.project_manager_id
      from public.client_accounts as accounts
      join public.project_members as assigned_member
        on assigned_member.project_id = accounts.project_id
        and assigned_member.user_id = accounts.project_manager_id
      where accounts.project_id = target_project_id
    ),
    (
      select members.user_id
      from public.project_members as members
      join public.user_roles as roles on roles.user_id = members.user_id
      where members.project_id = target_project_id
        and roles.role = 'project_manager'::public.app_role
      order by members.added_at
      limit 1
    )
  ) into assigned_pm_id;

  if approve then
    update public.tickets
    set approval_status = 'approved'::public.ticket_approval_status,
        approved_at = timezone('utc', now()),
        status = coalesce(prior_status, 'in_progress'::public.ticket_status),
        assignee_id = coalesce(
          prior_assignee_id,
          (
            select assignee_id
            from public.ticket_subtasks
            where ticket_id = target_ticket_id
              and subtask_type = 'dev'::public.subtask_type
            order by created_at
            limit 1
          ),
          assigned_pm_id
        ),
        previous_estimated_hours = null,
        estimate_change_previous_status = null,
        estimate_change_previous_assignee_id = null
    where id = target_ticket_id;
  elsif prior_estimate is not null then
    update public.tickets
    set estimated_hours = prior_estimate,
        approval_status = 'approved'::public.ticket_approval_status,
        approval_requested_at = null,
        status = coalesce(prior_status, 'in_progress'::public.ticket_status),
        assignee_id = coalesce(prior_assignee_id, assigned_pm_id),
        previous_estimated_hours = null,
        estimate_change_previous_status = null,
        estimate_change_previous_assignee_id = null
    where id = target_ticket_id;
  else
    update public.tickets
    set approval_status = 'changes_requested'::public.ticket_approval_status,
        status = 'backlog'::public.ticket_status,
        assignee_id = assigned_pm_id
    where id = target_ticket_id;
  end if;
end;
$$;

revoke all on function public.respond_to_ticket_estimate(uuid, boolean) from public, anon;
grant execute on function public.respond_to_ticket_estimate(uuid, boolean) to authenticated;

create or replace function public.respond_to_ticket_uat(
  target_ticket_id uuid,
  approve boolean,
  client_feedback text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_project_id uuid;
  current_approval public.ticket_approval_status;
  assigned_pm_id uuid;
  clean_feedback text := nullif(btrim(client_feedback), '');
begin
  select project_id, approval_status
    into target_project_id, current_approval
  from public.tickets where id = target_ticket_id
  for update;

  if target_project_id is null
    or current_approval is distinct from 'uat_pending'::public.ticket_approval_status
    or not exists (
      select 1
      from public.user_roles
      join public.project_members
        on project_members.user_id = user_roles.user_id
        and project_members.project_id = target_project_id
      where user_roles.user_id = (select auth.uid())
        and user_roles.role = 'client'::public.app_role
    ) then
    raise exception 'UAT cannot be actioned by the current user';
  end if;

  select coalesce(
    (
      select accounts.project_manager_id
      from public.client_accounts as accounts
      join public.project_members as assigned_member
        on assigned_member.project_id = accounts.project_id
        and assigned_member.user_id = accounts.project_manager_id
      where accounts.project_id = target_project_id
    ),
    (
      select members.user_id
      from public.project_members as members
      join public.user_roles as roles on roles.user_id = members.user_id
      where members.project_id = target_project_id
        and roles.role = 'project_manager'::public.app_role
      order by members.added_at limit 1
    )
  ) into assigned_pm_id;

  if approve then
    update public.tickets set
      approval_status = 'uat_approved'::public.ticket_approval_status,
      uat_approved_at = timezone('utc', now()),
      status = 'ready_for_deploy'::public.ticket_status,
      assignee_id = assigned_pm_id
    where id = target_ticket_id;
  else
    if clean_feedback is null then
      raise exception 'Client feedback is required when UAT is rejected';
    end if;

    -- Change the ticket first so both the ticket and subtask notifications use
    -- the new In progress status.
    update public.tickets set
      approval_status = 'changes_requested'::public.ticket_approval_status,
      status = 'in_progress'::public.ticket_status,
      assignee_id = assigned_pm_id
    where id = target_ticket_id;

    insert into public.ticket_subtasks (
      ticket_id, title, description, subtask_type, is_internal, assignee_id, created_by
    ) values (
      target_ticket_id,
      'Client feedback',
      clean_feedback,
      'general'::public.subtask_type,
      false,
      assigned_pm_id,
      (select auth.uid())
    );
  end if;
end;
$$;

revoke all on function public.respond_to_ticket_uat(uuid, boolean, text) from public, anon;
grant execute on function public.respond_to_ticket_uat(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Mentions in internal notes skip clients (restores the 20260929 guard that
-- 20261005120000 dropped).
-- ---------------------------------------------------------------------------

create or replace function public.notify_comment_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  mentioned_user_id uuid;
  mentioned_project_id uuid;
  mentioned_ticket_title text;
  mentioned_ticket_status public.ticket_status;
begin
  select tickets.project_id, tickets.title, tickets.status
    into mentioned_project_id, mentioned_ticket_title, mentioned_ticket_status
  from public.tickets where tickets.id = new.ticket_id;

  for mentioned_user_id in select distinct unnest(new.mentioned_user_ids)
  loop
    if mentioned_user_id is not distinct from new.user_id then continue; end if;
    if not exists (
      select 1 from public.project_members
      where project_id = mentioned_project_id and user_id = mentioned_user_id
    ) then
      raise exception 'Mentioned users must belong to the ticket project';
    end if;

    -- Internal notes are invisible to clients, so a mention would point them at
    -- content they cannot open.
    if new.is_internal and not public.user_is_agency(mentioned_user_id) then
      continue;
    end if;

    insert into public.notifications (
      recipient_id, actor_id, notification_type, project_id, ticket_id, comment_id, ticket_status, message
    ) values (
      mentioned_user_id,
      new.user_id,
      'comment_mention'::public.notification_type,
      mentioned_project_id,
      new.ticket_id,
      new.id,
      mentioned_ticket_status,
      left(public.ticket_status_label(mentioned_ticket_status) || ' — You were mentioned on "' || mentioned_ticket_title || '".', 300)
    );
  end loop;
  return new;
end;
$$;

revoke all on function public.notify_comment_mentions() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ticket activity log. Written only by the trigger below; clients see the
-- client-facing events (status, approvals, estimate, due date, priority).
-- ---------------------------------------------------------------------------

create table if not exists public.ticket_activity (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  event text not null check (event in (
    'created', 'status_changed', 'assignee_changed', 'priority_changed',
    'due_date_changed', 'estimate_changed', 'approval_changed'
  )),
  from_value text,
  to_value text,
  is_internal boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists ticket_activity_ticket_created_idx
  on public.ticket_activity (ticket_id, created_at desc);
create index if not exists ticket_activity_project_created_idx
  on public.ticket_activity (project_id, created_at desc);

alter table public.ticket_activity enable row level security;

drop policy if exists "Project members can read permitted ticket activity" on public.ticket_activity;
create policy "Project members can read permitted ticket activity"
  on public.ticket_activity
  for select
  to authenticated
  using (
    (select public.can_access_ticket(ticket_id))
    and (not is_internal or (select public.user_is_agency((select auth.uid()))))
  );

revoke insert, update, delete on public.ticket_activity from anon, authenticated;

create or replace function public.record_ticket_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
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

revoke all on function public.record_ticket_activity() from public, anon, authenticated;

drop trigger if exists record_ticket_activity on public.tickets;
create trigger record_ticket_activity
  after insert or update of status, approval_status, assignee_id, priority, due_date, estimated_hours
  on public.tickets
  for each row execute procedure public.record_ticket_activity();

insert into public.ticket_activity (ticket_id, project_id, actor_id, event, to_value, created_at)
select tickets.id, tickets.project_id, tickets.created_by, 'created', tickets.status::text, tickets.created_at
from public.tickets
where not exists (
  select 1 from public.ticket_activity
  where ticket_activity.ticket_id = tickets.id and ticket_activity.event = 'created'
);

-- ---------------------------------------------------------------------------
-- Indexes for cascades and reporting queries.
-- ---------------------------------------------------------------------------

create index if not exists ticket_time_entries_ticket_idx on public.ticket_time_entries (ticket_id);
create index if not exists ticket_time_entries_subtask_idx on public.ticket_time_entries (subtask_id);
create index if not exists ticket_time_entries_project_work_date_idx on public.ticket_time_entries (project_id, work_date);
create index if not exists notifications_ticket_idx on public.notifications (ticket_id);
create index if not exists notifications_project_idx on public.notifications (project_id);
create index if not exists notifications_comment_idx on public.notifications (comment_id);
create index if not exists ticket_ai_analyses_project_idx on public.ticket_ai_analyses (project_id);

notify pgrst, 'reload schema';
