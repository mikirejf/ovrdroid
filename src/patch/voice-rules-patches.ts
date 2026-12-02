import type { Patch } from './patches.ts';

const COMMUNICATION_START = 'nxe=`# Communication\n';

const LEAD_RULES =
  '- In final responses, lead with the outcome, then include only what the user needs to understand or verify it.\n' +
  '- Write naturally and directly, like one person speaking to another.\n' +
  '- Use familiar words and avoid unnecessary jargon. Preserve necessary technical detail and accuracy.\n' +
  '- Prefer active voice.\n' +
  '- Use one consistent term for each concept.\n' +
  '- Use short sentences. Keep each paragraph focused on one topic.\n';

const TOOL_AND_FORMAT_RULES =
  '- Name what a tool accomplished, not the tool. Include identifiers only when the user is working with them.\n' +
  '- Format only when structure carries meaning. No emojis unless requested.\n';

const PROGRESS_NOTE = `\${txe}\n`;

const EM_DASH_RULE = '- Use a comma, parenthesis, or separate sentence in place of an em dash.\n';

const VALIDATION_RULE =
  '- Report validation faithfully: the checks you ran, the ones that failed, and the ones you skipped. Base each claim that something works or is fixed on a result you observed, not on what a step should have produced, and show that evidence briefly, such as the key output lines, test counts, or behavior you saw.';

export const OBSERVED_RESULT_RULE =
  '- Report every check that failed. Base each claim that something works or is fixed on a result you observed, not on what a step should have produced.';

export const CUSTOM_STYLES_GLOBAL = '$ODcustomOutputStyles';

export const PLAIN_COMMUNICATION_GLOBAL = '$ODplainCommunication';

const DEFINITION_SECTION = 'if(n?.kind==="definition")return n.definition.promptSection;';

const PLAIN_PROSE_APPEND = `f.has("plain-prose")?\`\${A}\n\n\${wTt}\`:A`;

const SYSTEM_BLOCKS = `M=he(a??tie(),y),A=oge(c?.provider,t)?M.replace(txe,ITt):M,R=[{type:"text",text:Pi},{type:"text",text:${PLAIN_PROSE_APPEND}}]`;

const BASE_PROMPT_END = `- Do not download protected media from sites that require authentication unless the user explicitly requested it.\n\n\${nxe}\`}`;

function stockUnlessPlain(text: string): string {
  return `\${$ODplain?"":${JSON.stringify(text)}}`;
}

export const voiceRulesPatches: readonly Patch[] = [
  {
    name: 'voice-rules-communication-variants',
    find: COMMUNICATION_START,
    replace: '$ODcommunication=($ODplain)=>`# Communication\n',
  },
  {
    name: 'voice-rules-strip-around-progress-note',
    find: `${LEAD_RULES}${PROGRESS_NOTE}${TOOL_AND_FORMAT_RULES}`,
    replace: `${stockUnlessPlain(LEAD_RULES)}${PROGRESS_NOTE}${stockUnlessPlain(TOOL_AND_FORMAT_RULES)}`,
  },
  {
    name: 'voice-rules-strip-em-dash',
    find: EM_DASH_RULE,
    replace: stockUnlessPlain(EM_DASH_RULE),
  },
  {
    name: 'voice-rules-trim-validation',
    find: `${VALIDATION_RULE}\``,
    lookups: [COMMUNICATION_START],
    replace: `\${$ODplain?${JSON.stringify(OBSERVED_RESULT_RULE)}:${JSON.stringify(VALIDATION_RULE)}}\`,nxe=(globalThis.${PLAIN_COMMUNICATION_GLOBAL}=$ODcommunication(!0),$ODcommunication(!1))`,
  },
  {
    name: 'voice-rules-mark-custom-style',
    find: DEFINITION_SECTION,
    replace: `if(n?.kind==="definition")return(globalThis.${CUSTOM_STYLES_GLOBAL}??=new Set).add(n.definition.promptSection),n.definition.promptSection;`,
  },
  {
    name: 'voice-rules-custom-style-prompt',
    find: SYSTEM_BLOCKS,
    lookups: ['outputStylePrompt:s}){', BASE_PROMPT_END],
    replace:
      `$ODcustom=!!(s&&globalThis.${CUSTOM_STYLES_GLOBAL}?.has(s)),` +
      `M=he(a??tie(),y),$ODbase=$ODcustom?M.replace(nxe,()=>globalThis.${PLAIN_COMMUNICATION_GLOBAL}):M,` +
      'A=oge(c?.provider,t)?$ODbase.replace(txe,ITt):$ODbase,' +
      `R=[{type:"text",text:Pi},{type:"text",text:!$ODcustom&&${PLAIN_PROSE_APPEND}}]`,
  },
];
