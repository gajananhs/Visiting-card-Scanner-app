-- Rolls back 20261217000000_public_invitation_preview.sql (the web invitation page stops showing details).
drop function if exists public.get_public_event_invitation(text);
