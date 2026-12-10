import { LEAD_STATUSES } from '@/features/leads/status';
import type { LeadStatus } from '@/types/models';

export type ReportPeriod = '7d' | '30d' | '90d' | '365d';

export const PERIOD_LABELS: Record<ReportPeriod, string> = { '7d': '7 days', '30d': '30 days', '90d': '90 days', '365d': '12 months' };

export function periodStart(period: ReportPeriod, now: Date = new Date()): string {
  const days = { '7d': 7, '30d': 30, '90d': 90, '365d': 365 }[period];
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}

/** All eight statuses in pipeline order, zero-filled. */
export function pipelineCounts(rows: { status: LeadStatus; count: number }[]): { status: LeadStatus; count: number }[] {
  const by = new Map(rows.map((r) => [r.status, r.count]));
  return LEAD_STATUSES.map((s) => ({ status: s, count: by.get(s) ?? 0 }));
}

/**
 * Share of decided leads that converted: converted / (converted + lost +
 * not interested). Null until at least one lead is decided, so a new account
 * does not show a misleading 0 %.
 */
export function conversionRate(rows: { status: LeadStatus; count: number }[]): number | null {
  const n = (s: LeadStatus) => rows.find((r) => r.status === s)?.count ?? 0;
  const decided = n('converted') + n('lost') + n('not_interested');
  return decided ? n('converted') / decided : null;
}

export function percent(x: number | null): string {
  return x === null ? '—' : `${Math.round(x * 100)}%`;
}

/** Bar length 0…1 relative to the largest value; tiny non-zero values stay visible. */
export function barFraction(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.max(0.02, value / max);
}
