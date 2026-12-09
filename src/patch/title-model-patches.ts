import type { Patch } from './patches.ts';

export const TITLE_MODEL_SETTING = 'sessionTitleModel';
export const DEFAULT_TITLE_MODEL = 'gpt-6-luna';

export const titleModelPatches: readonly Patch[] = [
  {
    name: 'session-title-model-setting',
    find: 'let M=my(),v=bze(M),b=y().getCustomModels(),L=v.modelIds.map(',
    lookups: ['let o=jxe.filter(xl),s=Bo(n)?'],
    replace: `let M=my(),$ODwant=y().settings.general?.${TITLE_MODEL_SETTING}??"${DEFAULT_TITLE_MODEL}",$ODmodel=(y().getCustomModels().some(($ODcustom)=>$ODcustom.id===$ODwant)&&y().validateModelAccess($ODwant).allowed)||xl($ODwant)?$ODwant:void 0,v=$ODmodel?{modelIds:[$ODmodel],usesPolicyDefault:!1}:bze(M),b=y().getCustomModels(),L=v.modelIds.map(`,
  },
];
