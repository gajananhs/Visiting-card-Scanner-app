import type { EmailEntry, LeadStatus, PhoneEntry, PostalAddress, WebsiteEntry } from '@/types/models';

/** An event the signed-in user owns (and has shared) or has joined. */
export interface SharedEventSummary {
  eventId: string;
  name: string;
  location: string;
  city: string;
  address: string;
  description: string;
  organizer: string;
  startsOn: string | null;
  endsOn: string | null;
  startTime: string;
  endTime: string;
  role: 'owner' | 'member';
  ownerId: string;
  ownerName: string;
  memberCount: number;
  contactCount: number;
  joinedAt: string;
  lastActivityAt: string | null;
}

export interface EventMember {
  userId: string;
  role: 'owner' | 'member';
  status: 'active' | 'removed' | 'left';
  displayName: string;
  joinedAt: string;
  /** Clerk id of the member whose invitation they used (null for the owner and older joins). */
  invitedBy: string | null;
}

export interface EventInvitation {
  id: string;
  /** Clerk id of whoever created it (the owner or a member). */
  createdBy: string;
  expiresAt: string;
  revokedAt: string | null;
  maxUses: number | null;
  useCount: number;
  createdAt: string;
}

export type ActivityKind =
  | 'event_shared'
  | 'event_updated'
  | 'invitation_created'
  | 'invitation_revoked'
  | 'member_joined'
  | 'member_removed'
  | 'member_left'
  | 'contact_shared'
  | 'contact_scanned'
  | 'contact_updated'
  | 'contact_removed'
  | 'follow_up_recorded'
  | 'follow_up_status_changed'
  | 'lead_converted'
  | 'customer_converted'
  | 'follow_up_scheduled';

export interface EventActivity {
  id: number;
  /** A kind this app version doesn't know is shown generically. */
  kind: ActivityKind | (string & {});
  userId: string | null;
  actorName: string;
  subjectName: string;
  sharedContactId: string | null;
  createdAt: string;
  /** Structured extras: statuses, dates, who invited whom. */
  details: ActivityDetails;
}

export interface ActivityDetails {
  status?: string;
  previousStatus?: string;
  statusLabel?: string;
  nextFollowUpAt?: string;
  company?: string;
  invitedBy?: string;
  invitedById?: string;
  singleUse?: boolean;
}

/** A business card shared with an event (from the server, or this phone's not-yet-synced copy). */
export interface SharedContact {
  id: string;
  eventId: string;
  /** Clerk id of the member who scanned it; null for a local row not yet claimed by sync. */
  userId: string | null;
  sourceContactId: string | null;
  fullName: string;
  company: string;
  jobTitle: string;
  department: string;
  phones: PhoneEntry[];
  emails: EmailEntry[];
  websites: WebsiteEntry[];
  address: PostalAddress;
  leadStatus: LeadStatus;
  cardImagePath: string | null;
  /** Device copy of the image, for cards shared from this phone. */
  cardImageLocalUri: string | null;
  scannedAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** Editable fields of a shared card (only its scanner may change them). */
export type SharedContactPatch = Partial<
  Pick<SharedContact, 'fullName' | 'company' | 'jobTitle' | 'department' | 'phones' | 'emails' | 'websites' | 'address' | 'leadStatus'>
>;

export type InvitationPreview =
  | {
      status: 'valid' | 'member' | 'owner';
      expiresAt: string;
      ownerName: string;
      /** Who created this invitation (the owner or a member). */
      inviterName?: string;
      memberCount: number;
      event: {
        id: string;
        name: string;
        location: string;
        city: string;
        address: string;
        startsOn: string | null;
        endsOn: string | null;
        startTime: string;
        endTime: string;
        organizer: string;
        description: string;
      };
    }
  | { status: 'invalid' | 'expired' | 'revoked' | 'used_up' | 'removed' };

/** `get_public_event_invitation`: what someone without an account may see. */
export type PublicInvitationPreview =
  | {
      status: 'valid';
      expiresAt: string;
      singleUse: boolean;
      inviterName: string;
      event: {
        name: string;
        location: string;
        city: string;
        startsOn: string | null;
        endsOn: string | null;
        startTime: string;
        endTime: string;
        organizer: string;
      };
    }
  | { status: 'invalid' | 'expired' | 'revoked' | 'used_up' };

/** `event_follow_up_overview`: follow-up statistics for one event, from the records. */
export interface FollowUpOverview {
  totals: {
    cards: number;
    followedUp: number;
    followUps: number;
    overdue: number;
    byStatus: Record<string, number>;
  };
  statuses: { key: string; label: string; category: string; isConversion: boolean }[];
  members: MemberPerformance[];
  /** Current follow-up state per live shared card. */
  contacts: {
    id: string;
    status: string;
    lastFollowUpAt: string | null;
    nextFollowUpAt: string | null;
    lastActorName: string;
    records: number;
  }[];
  generatedAt: string;
}

export interface MemberPerformance {
  userId: string;
  name: string;
  role: 'owner' | 'member';
  status: 'active' | 'removed' | 'left';
  cardsScanned: number;
  /** Follow-up records other than "pending". */
  followUps: number;
  /** Records that moved a card to a converting status (lead, customer). */
  conversions: number;
}

/** `my_event_overview`: what the home screen shows for each event the user is in. */
export interface EventOverview {
  eventId: string;
  name: string;
  location: string;
  city: string;
  startsOn: string | null;
  endsOn: string | null;
  startTime: string;
  endTime: string;
  role: 'owner' | 'member';
  ownerName: string;
  memberCount: number;
  contactCount: number;
  followedUpCount: number;
  lastActivity: EventActivity | null;
  joinedAt: string;
}
