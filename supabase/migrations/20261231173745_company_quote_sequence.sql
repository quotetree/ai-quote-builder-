-- Serialize cutover with writes. Never renumber historical rows, even when
-- two projects in the same organization used the same number.
lock table public.quotes in share row exclusive mode;

create schema if not exists private;
create table private.quote_counters (
  organization_id uuid not null,
  series text not null,
  last_value bigint not null,
  primary key (organization_id, series)
);
alter table private.quote_counters enable row level security;
revoke all on private.quote_counters from public, anon, authenticated, service_role;

-- No quote/project foreign key: deleting either must never free a number.
insert into private.quote_counters
select organization_id, 'base',
       greatest(1000, max(substring(quote_number from '^Q-([0-9]+)(?:-R[0-9]+)?$')::bigint))
from public.quotes
group by organization_id;

insert into private.quote_counters
select organization_id, 'revision:' || regexp_replace(quote_number, '-R[0-9]+$', ''),
       max(substring(quote_number from '-R([0-9]+)$')::bigint)
from public.quotes
where quote_number ~ '-R[0-9]+$'
group by 1, 2;

create function private.assign_quote_number() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  workspace uuid;
  base_number text;
  allocated bigint;
begin
  if tg_op = 'INSERT' then
    select organization_id into strict workspace
    from public.projects where id = new.project_id for share;
    if workspace is null then
      raise exception 'Quote project requires a workspace';
    end if;
    new.organization_id := workspace;
    new.version_number := 1;
    -- The unique counter row serializes concurrent writers until commit.
    insert into private.quote_counters as c values (workspace, 'base', 1001)
    on conflict (organization_id, series) do update
      set last_value = c.last_value + 1
    returning last_value into allocated;
    new.quote_number := 'Q-' || allocated;
    return new;
  end if;

  if new.organization_id is distinct from old.organization_id
     or new.quote_number is distinct from old.quote_number then
    raise exception 'Quote workspace and number are database managed';
  end if;
  if new.project_id is distinct from old.project_id then
    select organization_id into strict workspace
    from public.projects where id = new.project_id for share;
    if workspace is distinct from old.organization_id then
      raise exception 'Cannot transfer a quote across workspaces';
    end if;
  end if;
  if new.version_number is not distinct from old.version_number then
    return new;
  end if;
  if new.version_number is distinct from coalesce(old.version_number, 1) + 1 then
    raise exception 'Quote version must advance by one';
  end if;

  -- Legacy duplicates share a suffix counter. Unsuffixed historical quotes
  -- start at R1 regardless of how many edits predated visible revisions.
  base_number := regexp_replace(old.quote_number, '-R[0-9]+$', '');
  insert into private.quote_counters as c
    values (old.organization_id, 'revision:' || base_number, 1)
  on conflict (organization_id, series) do update
    set last_value = c.last_value + 1
  returning last_value into allocated;
  new.quote_number := base_number || '-R' || allocated;
  return new;
end;
$$;
revoke all on function private.assign_quote_number() from public, anon, authenticated, service_role;

create trigger assign_quote_number before insert or update on public.quotes
for each row execute function private.assign_quote_number();
