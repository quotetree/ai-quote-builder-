-- Run with psql -f against an empty, disposable PostgreSQL database.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role;
create table public.projects (id int primary key, organization_id uuid not null);
create table public.quotes (
  id int generated always as identity primary key,
  project_id int references public.projects, organization_id uuid not null,
  quote_number text not null, version_number int default 1, user_id int
);
insert into projects select i, ((case when i < 3 then 1 else i end)::text::char(1)
  || '0000000-0000-0000-0000-000000000000')::uuid from generate_series(1,4) i;
insert into quotes(project_id,organization_id,quote_number)
select id,organization_id,case when id=4 then 'Q-1234-R3' else 'Q-0001' end
from projects where id <> 3 order by id;

\ir ../migrations/20261231173745_company_quote_sequence.sql

do $$
declare n text;
begin
  assert (select count(*) from quotes where quote_number='Q-0001') = 2;
  insert into quotes(project_id,user_id,quote_number) values(1,1,'Q-0001') returning quote_number into n;
  assert n='Q-1001';
  update quotes set version_number=2 where id=4 returning quote_number into n;
  assert n='Q-1001-R1';
  update quotes set version_number=3 where id=4 returning quote_number into n;
  assert n='Q-1001-R2';
  insert into quotes(project_id,user_id) values(2,2) returning quote_number into n;
  assert n='Q-1002';
  delete from quotes where id=5;
  insert into quotes(project_id) values(1) returning quote_number into n;
  assert n='Q-1003';
  insert into quotes(project_id) values(3) returning quote_number into n;
  assert n='Q-1001';
  insert into quotes(project_id) values(4) returning quote_number into n;
  assert n='Q-1235';
  update quotes set version_number=2 where id=3 returning quote_number into n;
  assert n='Q-1234-R4';
  update quotes set version_number=2 where id=1 returning quote_number into n;
  assert n='Q-0001-R1';
  delete from quotes where id=1;
  update quotes set version_number=2 where id=2 returning quote_number into n;
  assert n='Q-0001-R2';
  begin
    update quotes set quote_number='Q-1001' where id=2;
    assert false, 'Manual renumbering succeeded';
  exception when raise_exception then null;
  end;
end $$;
rollback;
