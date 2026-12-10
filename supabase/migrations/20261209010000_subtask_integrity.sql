-- Logged time on a step belongs to the person who did it. The subtask update
-- policy only checks can_work_on_ticket, so without this any contributor could
-- rewrite a colleague's hours through the API.
create or replace function public.guard_subtask_logged_hours()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  parent_project_id uuid;
begin
  if actor is null
    or new.logged_hours is not distinct from old.logged_hours
    or coalesce(current_setting('app.adjusting_timesheet', true), '') = 'true'
    or actor = old.assignee_id then
    return new;
  end if;

  select project_id into parent_project_id
  from public.tickets
  where id = old.ticket_id;

  if (select public.can_manage_project_tickets(parent_project_id)) then
    return new;
  end if;

  raise exception 'Only the assignee or a project manager can change logged time';
end;
$$;

revoke all on function public.guard_subtask_logged_hours() from public, anon, authenticated;

drop trigger if exists guard_subtask_logged_hours on public.ticket_subtasks;
create trigger guard_subtask_logged_hours
  before update of logged_hours on public.ticket_subtasks
  for each row execute procedure public.guard_subtask_logged_hours();

-- Completing a step and advancing its ticket happen in one transaction, so a
-- failure can no longer leave a step ticked while the ticket stays put.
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
  where id = target_subtask_id
  for update;

  if completed_subtask.id is null then
    raise exception 'Subtask not found';
  end if;

  if not (select public.can_work_on_ticket(completed_subtask.ticket_id)) then
    raise exception 'You cannot update this ticket';
  end if;

  select * into target_ticket
  from public.tickets
  where id = completed_subtask.ticket_id
  for update;

  if completed_subtask.subtask_type = 'dev'::public.subtask_type then
    if completed_subtask.dev_pr_url is null or completed_subtask.dev_preview_url is null then
      raise exception 'Development must be completed from its handoff form';
    end if;
    if completed_subtask.assignee_id is distinct from (select auth.uid())
      and not (select public.can_manage_project_tickets(target_ticket.project_id)) then
      raise exception 'Only the assigned developer or a project manager can complete development';
    end if;
  end if;

  if not completed_subtask.is_completed then
    update public.ticket_subtasks
    set is_completed = true
    where id = completed_subtask.id;
  end if;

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
