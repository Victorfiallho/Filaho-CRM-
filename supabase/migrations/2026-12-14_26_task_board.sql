-- Tasks board (Trello-style) for the team: columns each company names and
-- orders itself, cards with members, labels, due date, checklists and
-- "waiting on <person>". Comments are rows in `notes` with
-- entity_type = 'task' (same table, policies and audit trail as every other
-- note), so no comments table here.
--
-- member_ids / waiting_on hold users.id (the app profile id, like
-- leads.owner_user_id). checklists is jsonb:
--   [{ "id", "title", "items": [{ "id", "text", "done" }] }]
-- kept on the task row because it's always read and written with it.

create table if not exists task_columns (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  name text not null,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  -- Target of tasks' composite FK below.
  unique (id, company_id)
);

create table if not exists tasks (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  -- FK on (column_id, company_id), not column_id alone: a card can only sit
  -- in a column of its own company, so no cross-company link a member could
  -- forge (and no other company's column delete cascading into it). The
  -- board refuses to delete a column that still has cards; cascade only
  -- covers deleting the company.
  column_id text not null,
  title text not null,
  description text not null default '',
  position double precision not null default 0,
  member_ids text[] not null default '{}',
  labels text[] not null default '{}',
  due_date date,
  waiting_on text references users(id) on delete set null,
  checklists jsonb not null default '[]'::jsonb check (jsonb_typeof(checklists) = 'array'),
  created_by text references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (column_id, company_id) references task_columns (id, company_id) on delete cascade
);

create index if not exists task_columns_company_idx on task_columns (company_id, position);
create index if not exists tasks_company_idx on tasks (company_id, column_id, position);

alter table task_columns enable row level security;
alter table tasks enable row level security;

drop policy if exists task_columns_member on task_columns;
create policy task_columns_member on task_columns for all
  using (company_id in (select company_id from company_members where user_id = auth.uid()))
  with check (company_id in (select company_id from company_members where user_id = auth.uid()));

drop policy if exists tasks_member on tasks;
create policy tasks_member on tasks for all
  using (company_id in (select company_id from company_members where user_id = auth.uid()))
  with check (company_id in (select company_id from company_members where user_id = auth.uid()));
