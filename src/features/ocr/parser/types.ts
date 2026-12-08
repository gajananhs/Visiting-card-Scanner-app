import type { EmailEntry, PhoneEntry, PostalAddress, SocialEntry, WebsiteEntry } from '@/types/models';

export interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Engine-agnostic OCR output (ML Kit blocks/lines are mapped to this). */
export interface OcrLineInput {
  text: string;
  frame?: Frame;
  blockIndex: number;
}

export interface OcrDocument {
  text: string;
  lines: OcrLineInput[];
}

export interface Line {
  index: number;
  text: string;
  frame?: Frame;
  blockIndex: number;
  /** Line height relative to the median line height (1 = typical). */
  relSize: number;
  /** Vertical position 0 (top) … 1 (bottom), when geometry is known. */
  relTop: number;
  script: 'latin' | 'other';
}

/** Confidence is 0…1. `lines` are the source line indices. */
export interface Scored<T> {
  value: T;
  confidence: number;
  lines: number[];
}

export type ScoredPhone = PhoneEntry & { confidence: number; lines: number[] };
export type ScoredEmail = EmailEntry & { confidence: number; lines: number[] };
export type ScoredWebsite = WebsiteEntry & { confidence: number; lines: number[] };
export type ScoredSocial = SocialEntry & { confidence: number; lines: number[] };

export interface ParsedCard {
  prefix: string;
  fullName: Scored<string> | null;
  firstName: string;
  lastName: string;
  jobTitle: Scored<string> | null;
  department: Scored<string> | null;
  company: Scored<string> | null;
  phones: ScoredPhone[];
  emails: ScoredEmail[];
  websites: ScoredWebsite[];
  socials: ScoredSocial[];
  address: (PostalAddress & { confidence: number; lines: number[] }) | null;
  customFields: { label: string; value: string; confidence: number }[];
  /** Text the parser could not classify — offered to the user as tap-to-assign chips. */
  unassigned: { text: string; line: number }[];
  rawText: string;
  lines: Line[];
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export function levelOf(confidence: number): ConfidenceLevel {
  if (confidence >= 0.8) return 'high';
  if (confidence >= 0.5) return 'medium';
  return 'low';
}
