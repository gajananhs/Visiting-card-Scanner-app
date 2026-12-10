import type { LeadRating, LeadStatus } from '@/types/models';

/** Pipeline order, from first touch to outcome. */
export const LEAD_STATUSES: readonly LeadStatus[] = [
  'new',
  'contacted',
  'interested',
  'qualified',
  'proposal_sent',
  'converted',
  'not_interested',
  'lost',
];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  interested: 'Interested',
  qualified: 'Qualified',
  proposal_sent: 'Proposal sent',
  converted: 'Converted',
  not_interested: 'Not interested',
  lost: 'Lost',
};

export const LEAD_STATUS_HINTS: Record<LeadStatus, string> = {
  new: 'Not contacted yet',
  contacted: 'First message or call done',
  interested: 'Showed interest',
  qualified: 'Fits and has a real need',
  proposal_sent: 'Quote or proposal shared',
  converted: 'Became a customer',
  not_interested: 'Declined',
  lost: 'Went elsewhere or went quiet',
};

/** Hot / warm / cold, presented as the lead's priority. */
export const PRIORITY_LABELS: Record<LeadRating, string> = { hot: 'High', warm: 'Medium', cold: 'Low' };

export type StatusTone = 'neutral' | 'info' | 'accent' | 'success' | 'warning' | 'danger';

export const LEAD_STATUS_TONE: Record<LeadStatus, StatusTone> = {
  new: 'neutral',
  contacted: 'info',
  interested: 'info',
  qualified: 'accent',
  proposal_sent: 'warning',
  converted: 'success',
  not_interested: 'danger',
  lost: 'danger',
};

/**
 * How far along the pipeline a status is. Used when two records disagree
 * (merge, import): the further-along status wins. Outcomes rank with the
 * stage they usually follow.
 */
export const PIPELINE_RANK: Record<LeadStatus, number> = {
  new: 0,
  contacted: 1,
  interested: 2,
  not_interested: 2,
  qualified: 3,
  lost: 3,
  proposal_sent: 4,
  converted: 5,
};

/** Statuses where the deal is still being worked. */
export const OPEN_STATUSES: readonly LeadStatus[] = ['new', 'contacted', 'interested', 'qualified', 'proposal_sent'];

export function isLeadStatus(v: unknown): v is LeadStatus {
  return typeof v === 'string' && (LEAD_STATUSES as readonly string[]).includes(v);
}

/** Accepts labels or keys in any case ("Proposal Sent", "proposal_sent", "proposal-sent"). */
export function parseLeadStatus(v: unknown): LeadStatus | null {
  if (typeof v !== 'string') return null;
  const key = v.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return isLeadStatus(key) ? key : null;
}

/** Counts per status, plus `all`. Missing statuses count as zero. */
export function countByStatus(items: { leadStatus: LeadStatus }[]): Record<LeadStatus | 'all', number> {
  const out = Object.fromEntries([...LEAD_STATUSES, 'all'].map((k) => [k, 0])) as Record<LeadStatus | 'all', number>;
  for (const i of items) {
    out[i.leadStatus] += 1;
    out.all += 1;
  }
  return out;
}
