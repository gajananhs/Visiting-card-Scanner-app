-- Lead pipeline, richer events, recurring reminders, message templates and
-- a document library. Mirrors SQLite schema v2 (src/db/schema.ts).
--
-- Additive only: new columns have defaults, so apps built before this
-- migration keep syncing (they never send these columns, and PostgREST
-- upserts leave unsent columns untouched).

-- ------------------------------------------------------- existing tables --

alter table public.contacts
  add column lead_status text not null default 'new'
    check (lead_status in ('new', 'contacted', 'interested', 'qualified', 'proposal_sent', 'converted', 'not_interested', 'lost')),
  add column deal_value numeric(14, 2) check (deal_value is null or deal_value >= 0),
  add column deal_currency text not null default '' check (char_length(deal_currency) <= 8),
  add column status_changed_at timestamptz;

alter table public.networking_events
  add column exhibition text not null default '',
  add column category text not null default '',
  add column notes text not null default '';

alter table public.contact_notes
  add column event_id uuid;

alter table public.follow_up_reminders
  add column recurrence text not null default 'none'
    check (recurrence in ('none', 'daily', 'weekly', 'monthly'));

create index contacts_user_status_idx on public.contacts (user_id, lead_status) where deleted_at is null;
create index notes_event_idx on public.contact_notes (event_id) where event_id is not null;

-- ------------------------------------------------------------ new tables --

create table public.message_templates (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  channel text not null default 'any' check (channel in ('whatsapp', 'email', 'any')),
  subject text not null default '' check (char_length(subject) <= 200),
  body text not null default '' check (char_length(body) <= 4000),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.documents (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  category text not null default '' check (char_length(category) <= 60),
  company text not null default '' check (char_length(company) <= 120),
  file_name text not null check (char_length(file_name) between 1 and 200),
  mime_type text not null,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  -- Object path in the private "documents" bucket: <uid>/<document id>/<document id>.<ext>
  storage_path text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table public.document_links (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  document_id uuid not null,
  contact_id uuid not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

-- Same owner-only model as every other synced table (see the init migration):
-- server clock trigger, owner enforcement, RLS select/insert/update for the
-- owner, no DELETE policy (soft deletes), pull index.
do $$
declare
  t text;
begin
  foreach t in array array['message_templates', 'documents', 'document_links']
  loop
    execute format('create trigger %I before insert or update on public.%I
                    for each row execute function public.set_server_updated_at()', t || '_server_ts', t);
    execute format('create trigger %I before insert or update on public.%I
                    for each row execute function public.enforce_owner()', t || '_owner', t);

    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated
                    using (user_id = (select auth.uid()))', t || ': owner can read', t);
    execute format('create policy %I on public.%I for insert to authenticated
                    with check (user_id = (select auth.uid()))', t || ': owner can insert', t);
    execute format('create policy %I on public.%I for update to authenticated
                    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || ': owner can update', t);

    execute format('create index %I on public.%I (user_id, server_updated_at)', t || '_pull_idx', t);

    execute format('grant select, insert, update on table public.%I to authenticated', t);
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end;
$$;

create index document_links_contact_idx on public.document_links (contact_id);
create index document_links_document_idx on public.document_links (document_id);

-- --------------------------------------------------------------- storage --
--
-- documents  private  brochures, catalogues, PDFs   <uid>/<document_id>/<document_id>.<ext>

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents', 'documents', false, 26214400,
  array[
    'application/pdf',
    'image/jpeg', 'image/png', 'image/webp',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/msword', 'application/vnd.ms-excel'
  ]
)
on conflict (id) do nothing;

-- Separate policies so the existing ones are left exactly as they were.
create policy "documents: owner can read own files"
  on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "documents: owner can upload own files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "documents: owner can replace own files"
  on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "documents: owner can delete own files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
