import type { Patch } from './patches.ts';

const COMMUNICATION_START = 'nxe=`# Communication\n';

const LEAD_RULES =
  '- In final responses, lead with the outcome. When parts failed, were skipped, or are blocked, state those before what succeeded.\n' +
  '- Make the final response stand alone: restate caveats, unverified behavior, and judgment calls you mentioned earlier, and include only what the user needs to understand or verify the outcome.\n' +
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

export const FINAL_RESPONSE_GLOBAL = '$ODfinalResponseCommunication';

const DEFINITION_SECTION = 'if(n)return n.promptSection;';

const FINAL_RESPONSE_EDITS =
  '.replace("These rules cover prose shown to the user: progress updates, questions, and final responses.","These rules cover prose shown in your final response.")' +
  `.replace(\`\${Iue}\n\`,"")`;

const PROGRESS_NOTE_SWAP = '$ODnote&&L.includes(DAe)?L.replace(DAe,Fun):L';

const PLAIN_PROSE_APPEND = `l.has("plain-prose")?\`\${w}\n\n\${$un}\`:w`;

const STOCK_NOTE_SWAP = 'L.includes(DAe)?L.replace(DAe,Fun):L';

const SYSTEM_BLOCKS = `L=Pe(n??Yke(),y),a=!Hg(T)&&CWe(i?.provider,t)&&${STOCK_NOTE_SWAP},E=Le(l,n),w=E?a.replace(DBe,MBe):a,x=[{type:"text",text:Oo},{type:"text",text:${PLAIN_PROSE_APPEND}}]`;

const PLAIN_WITH_NOTE = '$ODnote?$ODplainText.replace(DAe,Fun):$ODplainText';

const PLAIN_FINAL = `globalThis.${FINAL_RESPONSE_GLOBAL}($ODplainText)`;

const FINAL_PROMPT_END = `Do not download protected media from sites that require authentication unless the user explicitly requested it.\n\n\${Uun}\n\n\${Twt}\`}function`;

const INTERACTIVE_PROMPT_COMMUNICATION = `\${MAe}\n\${SYe}\n\${yYe}\n\n\${Twt}\n\n# Rich terminal output`;

function stockUnlessPlain(text: string): string {
  return `\${$ODplain?"":${JSON.stringify(text)}}`;
}

export const voiceRulesPatches: readonly Patch[] = [
  {
    name: 'voice-rules-communication-variants',
    find: COMMUNICATION_START,
    replace: `nxe=(($ODcommunication)=>(globalThis.${PLAIN_COMMUNICATION_GLOBAL}=$ODcommunication(!0),$ODcommunication(!1)))(($ODplain)=>\`# Communication\n`,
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
    replace: `\${$ODplain?${JSON.stringify(OBSERVED_RESULT_RULE)}:${JSON.stringify(VALIDATION_RULE)}}\`)`,
  },
  {
    name: 'voice-rules-final-response-variant',
    find: `que=DUe${FINAL_RESPONSE_EDITS}`,
    replace: `$ODfinal=globalThis.${FINAL_RESPONSE_GLOBAL}=($ODtext)=>$ODtext${FINAL_RESPONSE_EDITS},que=$ODfinal(DUe)`,
  },
  {
    name: 'voice-rules-mark-custom-style',
    find: DEFINITION_SECTION,
    replace: `if(n)return(globalThis.${CUSTOM_STYLES_GLOBAL}??=new Set).add(n.promptSection),n.promptSection;`,
  },
  {
    name: 'voice-rules-custom-style-prompt',
    find: SYSTEM_BLOCKS,
    lookups: [
      'outputStylePrompt:s,personalInstructions:',
      INTERACTIVE_PROMPT_COMMUNICATION,
      FINAL_PROMPT_END,
    ],
    replace:
      `$ODcustom=!!(s&&globalThis.${CUSTOM_STYLES_GLOBAL}?.has(s)),L=Pe(n??Yke(),y),` +
      `$ODnote=!Hg(T)&&CWe(i?.provider,t),$ODplainText=globalThis.${PLAIN_COMMUNICATION_GLOBAL},` +
      `a=$ODcustom?L.replace(MAe,()=>${PLAIN_WITH_NOTE}).replace(Uun,()=>${PLAIN_FINAL}):${PROGRESS_NOTE_SWAP},` +
      `E=!$ODcustom&&Le(l,n),w=E?a.replace(DBe,MBe):a,` +
      `x=[{type:"text",text:Oo},{type:"text",text:!$ODcustom&&${PLAIN_PROSE_APPEND}}]`,
  },
];
