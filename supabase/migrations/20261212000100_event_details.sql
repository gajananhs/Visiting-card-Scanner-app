-- Event details read from an event poster or QR code (Create Event → Scan Event
-- Poster / QR). Purely additive: new optional columns with empty defaults, so
-- existing rows and older app versions are unaffected (older clients ignore
-- columns they do not know when pulling, and never send them when pushing).
--
-- RLS is unchanged: networking_events is already owner-only through
-- requesting_user_id(), and the poster file goes to the private `card-images`
-- bucket under "<clerk user id>/<event id>/<event id>.jpg", which the existing
-- owner-folder storage policies already cover.

alter table public.networking_events
  add column if not exists organizer text not null default ''
    check (char_length(organizer) <= 200),
  add column if not exists start_time text not null default ''
    check (start_time = '' or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists end_time text not null default ''
    check (end_time = '' or end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists address text not null default ''
    check (char_length(address) <= 500),
  add column if not exists city text not null default ''
    check (char_length(city) <= 120),
  add column if not exists website text not null default ''
    check (char_length(website) <= 2048),
  add column if not exists registration_url text not null default ''
    check (char_length(registration_url) <= 2048),
  add column if not exists contact_phone text not null default ''
    check (char_length(contact_phone) <= 64),
  add column if not exists contact_email text not null default ''
    check (char_length(contact_email) <= 320),
  add column if not exists poster_path text
    check (poster_path is null or char_length(poster_path) <= 512);
