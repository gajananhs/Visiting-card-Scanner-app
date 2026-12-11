/**
 * Who owns a local row, in SQL.
 *
 * Account ids are Clerk user ids (`user_…`). A row is *unclaimed* when it was
 * created signed out (`user_id` NULL) or by a legacy Supabase Auth account (a
 * UUID). Supabase Auth was retired before any account existed in the cloud, so
 * no such account can sign in again: its rows are adopted by the next Clerk
 * user on this phone instead of being treated as someone else's and deleted.
 */
export const UNCLAIMED_ROW_SQL = `(user_id IS NULL OR user_id NOT LIKE 'user\\_%' ESCAPE '\\')`;

/** Rows that belong to a different Clerk account than the `?` parameter. */
export const OTHER_ACCOUNT_ROW_SQL = `(user_id LIKE 'user\\_%' ESCAPE '\\' AND user_id <> ?)`;
