-- Table privileges for the signed-in role.
--
-- Row Level Security decides WHICH rows a user may touch, but Postgres also
-- requires the role to hold table privileges first. Projects whose default
-- privileges for `public` do not include them (as on the hosted project this
-- app is deployed to) answer every client query with "permission denied".
--
-- Scope is deliberately narrow:
--   * `authenticated` gets SELECT/INSERT/UPDATE, matching the RLS policies
--     (there is no DELETE policy: rows are soft-deleted via deleted_at).
--   * `anon` gets nothing; public cards are served by get_public_card().
--   * ai_usage stays unreachable from clients (see 20261208000100).
-- RLS stays enabled on every table, so these grants never widen row access.

grant select, insert, update on table
  public.profiles,
  public.contacts,
  public.contact_card_images,
  public.contact_notes,
  public.contact_interactions,
  public.tags,
  public.contact_tags,
  public.networking_events,
  public.event_contacts,
  public.follow_up_reminders,
  public.digital_cards
to authenticated;

revoke all on table
  public.profiles, public.contacts, public.contact_card_images, public.contact_notes,
  public.contact_interactions, public.tags, public.contact_tags, public.networking_events,
  public.event_contacts, public.follow_up_reminders, public.digital_cards
from anon;
