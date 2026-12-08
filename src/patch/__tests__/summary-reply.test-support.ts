import { MIN_SUMMARY_SECTIONS, SUMMARY_TAG, summarySections } from '../summary-format.ts';

export function isSummary(text: string): boolean {
  return summarySections(text) >= MIN_SUMMARY_SECTIONS;
}

export function isSummaryReply(text: string): boolean {
  return text.toLowerCase().includes(SUMMARY_TAG) || isSummary(text);
}
