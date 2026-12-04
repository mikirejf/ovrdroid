import { carriedLead } from '../skill-carry-patches.ts';

export function carriedSkill(name: string, block: string): string {
  return `<system-notification>\n${carriedLead(name)}\n${block}\n</system-notification>`;
}
