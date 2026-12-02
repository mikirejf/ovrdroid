import { contextRulesPatches } from './context-rules-patches.ts';
import type { Patch } from './patches.ts';
import { voiceRulesPatches } from './voice-rules-patches.ts';

export const systemPromptPatches: readonly Patch[] = [...contextRulesPatches, ...voiceRulesPatches];
