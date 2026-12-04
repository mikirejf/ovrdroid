import type { Patch } from './patches.ts';

export const TITLE_MODEL_SETTING = 'sessionTitleModel';
export const DEFAULT_TITLE_MODEL = 'gpt-6-luna';

export const titleModelPatches: readonly Patch[] = [
  {
    name: 'session-title-model-setting',
    find: 'let S=Iy(),v=S.customModel?{modelIds:[S.modelId],usesPolicyDefault:!1}:qr(S.modelId),',
    lookups: ['let o=yOe.filter(fl),s=Zi(t)?', 'f().getFirstAllowedModel((u)=>!tt(u))'],
    replace: `let S=Iy(),$ODwant=f().settings.general?.${TITLE_MODEL_SETTING}??"${DEFAULT_TITLE_MODEL}",$ODmodel=(f().getCustomModels().some(($ODcustom)=>$ODcustom.id===$ODwant)&&f().validateModelAccess($ODwant).allowed)||fl($ODwant)?$ODwant:void 0,v=$ODmodel?{modelIds:[$ODmodel],usesPolicyDefault:!1}:S.customModel?{modelIds:[S.modelId],usesPolicyDefault:!1}:qr(S.modelId),`,
  },
];
