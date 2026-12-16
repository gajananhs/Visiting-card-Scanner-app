import type { FollowUpStatus } from './status';

/**
 * One follow-up: what happened when someone contacted the card holder.
 * Records are history and never change once saved; the latest one (by the
 * date of the follow-up) gives the contact's current status.
 */
export interface FollowUpRecord {
  id: string;
  /** Private records: the contact. Shared records: the shared card. */
  subjectId: string;
  /** Set for records on a card shared with an event. */
  eventId: string | null;
  /** Clerk id of the person who followed up (null for a local row not yet claimed by sync). */
  userId: string | null;
  /** Their display name in the event (filled in by the server); '' for private records. */
  actorName: string;
  status: FollowUpStatus;
  /** Status before this record (the server decides it for shared records). */
  previousStatus: FollowUpStatus | null;
  notes: string;
  followedUpAt: string;
  nextFollowUpAt: string | null;
  /** When the server stored it (shared records); null while waiting to upload. */
  recordedAt: string | null;
  createdAt: string;
  /** Saved on this phone, not uploaded yet. */
  pending?: boolean;
}

/** The current follow-up state of one contact or shared card. */
export interface CurrentFollowUp {
  status: FollowUpStatus;
  lastFollowUpAt: string | null;
  nextFollowUpAt: string | null;
  lastActorName: string;
  records: number;
}

export const NO_FOLLOW_UP: CurrentFollowUp = {
  status: 'pending',
  lastFollowUpAt: null,
  nextFollowUpAt: null,
  lastActorName: '',
  records: 0,
};
