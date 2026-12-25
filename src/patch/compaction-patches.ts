import type { Patch } from './patches.ts';
import { skillCarryPatches } from './skill-carry-patches.ts';
import {
  HEADING_FLAGS,
  HEADING_SOURCE,
  MIN_SUMMARY_SECTIONS,
  PARENT_BRIEF_LEAD,
  PARENT_NOTE,
  SUMMARY_SECTIONS,
  SUMMARY_TAG,
  TASK_BRIEF_HEADER,
} from './summary-format.ts';
import { USAGE_LOG_OPEN } from './usage-patches.ts';

export const REUSE_GLOBAL = '__odReuse';

const EXTENDER_KEY = 'odExtend';

export const ASK_ID_PREFIX = 'od-compaction-';

const SYSTEM_REQUEST = 'This message is a system request, not part of the conversation';

const SUMMARIZE_ORDER =
  'Summarize the entire conversation above in the required <summary> format and call no tools. ' +
  "Where the format asks for the user's latest message, use the last user message before this request.";

export const SUMMARIZE_LINE = `${SYSTEM_REQUEST}, so do not mention it. ${SUMMARIZE_ORDER}`;

export const NO_MENTION_LINE = `${SYSTEM_REQUEST}. ${SUMMARIZE_ORDER}`;

const CLAUDE_MODEL_SOURCE = 'claude|haiku|sonnet|opus';

export const NOT_SUMMARY_HEAD_CHARS = 600;

export const CUSTOM_INSTRUCTIONS_LEAD =
  'The user has provided the following instructions for this summary:';

const INSTRUCTION =
  `B+(new RegExp(${JSON.stringify(CLAUDE_MODEL_SOURCE)},"i").test($ODsnap.modelId)` +
  `?${JSON.stringify(`\n\n${NO_MENTION_LINE}`)}:${JSON.stringify(`\n\n${SUMMARIZE_LINE}`)})` +
  `+(k?${JSON.stringify(`\n\n${CUSTOM_INSTRUCTIONS_LEAD}\n`)}+k:"")`;

const EXTEND =
  'async($ODsnap,$ODunseen,$ODtext)=>{' +
  `let $ODnow=Date.now(),$ODask={id:"${ASK_ID_PREFIX}"+$ODnow,role:"user",content:[{type:"text",text:$ODtext}],createdAt:$ODnow,updatedAt:$ODnow},` +
  `$ODbuilt=await $ODsnap.${EXTENDER_KEY}($ODask),$ODprefix=$ODsnap.preparedHistory,` +
  '$ODkey=($ODmsg)=>JSON.stringify([$ODmsg.role,$ODmsg.content],($ODk,$ODv)=>$ODk==="cache_control"?void 0:$ODv);' +
  'if($ODbuilt.length<=$ODprefix.length||$ODbuilt.at(-1).id!==$ODask.id||' +
  '$ODprefix.some(($ODmsg,$ODat)=>$ODkey($ODmsg)!==$ODkey($ODbuilt[$ODat])))return"prefix-mismatch";' +
  'let $ODtail=$ODbuilt.slice($ODprefix.length,-1),$ODids=new Set($ODtail.map(($ODmsg)=>$ODmsg.id));' +
  'if($ODunseen.some(($ODmsg)=>!$ODids.has($ODmsg.id)))return"unseen-messages";' +
  'return[...$ODprefix,...$ODtail]}';

const LOG =
  '$ODlog=($ODhow,$ODhead)=>{try{' +
  `${USAGE_LOG_OPEN}__odUsage({t:Date.now(),s:r,m:$ODattempt.modelId,compact:$ODhow,...$ODhead?{head:$ODhead}:{}})}catch{}}`;

const IS_SUMMARY =
  `$ODisSummary=($ODbody,$ODlower=$ODbody.toLowerCase())=>$ODlower.includes(${JSON.stringify(SUMMARY_TAG)})||new Set([...$ODlower.matchAll(` +
  `new RegExp(${JSON.stringify(HEADING_SOURCE)},${JSON.stringify(HEADING_FLAGS)}))].flatMap(([,$ODheading=""])=>` +
  `${JSON.stringify(SUMMARY_SECTIONS)}.filter(($ODsection)=>$ODheading.startsWith($ODsection)))).size>=${MIN_SUMMARY_SECTIONS}`;

const REUSE =
  '$ODreuse=async($ODattempt)=>{' +
  `let ${LOG},${IS_SUMMARY},$ODsnap=globalThis.${REUSE_GLOBAL}.snapshot(r);` +
  'if(!$ODsnap){$ODlog("no-snapshot");return}' +
  'if($ODsnap.modelId!==$ODattempt.modelId){$ODlog("other-model");return}' +
  `let $ODtext=${INSTRUCTION},` +
  '$ODunseen=s.filter(($ODmsg)=>$ODmsg.content?.length&&!$ODsnap.citableMessageIds.has($ODmsg.id)),' +
  '$ODcore=ta({emitLlmRetryStatus:!0,messageCallType:"compaction",tools:$ODsnap.tools}),$ODsend=$ODcore.sendMessage,$ODseen,' +
  '$ODstop=()=>$ODcore.abortStreaming(),$ODhow,$ODhead;' +
  '$ODcore.sendMessage=async($ODarg)=>$ODseen=await $ODsend($ODarg);' +
  'S?.addEventListener("abort",$ODstop,{once:!0});' +
  `try{let $ODhist=$ODunseen.length?await globalThis.${REUSE_GLOBAL}.extend($ODsnap,$ODunseen,$ODtext):$ODsnap.preparedHistory;` +
  'if(typeof $ODhist==="string")$ODhow=$ODhist;else{qe=$ODsnap.modelId;y?.($ODsnap.modelId);' +
  `let $ODres=await globalThis.${REUSE_GLOBAL}.send($ODcore,{modelId:$ODsnap.modelId,isSpecMode:$ODsnap.isSpecMode,` +
  'reasoningEffort:$ODsnap.reasoningEffort,systemMessage:$ODsnap.systemMessage,preparedHistory:$ODhist,' +
  'instruction:$ODtext,maxTokensOverride:fe,sessionId:r,turnId:tu});' +
  'if(S?.aborted)throw new DOMException("Compaction aborted","AbortError");' +
  'if(!$ODres.content)$ODhow="empty";else if($ODseen?.toolUses?.length)$ODhow="tool-call";' +
  `else if(!$ODisSummary($ODres.content))$ODhow="not-summary",$ODhead=$ODres.content.slice(0,${NOT_SUMMARY_HEAD_CHARS});` +
  'else{$ODlog($ODunseen.length?"reuse-extended":"reuse");return $ODres}}}' +
  'catch($ODerr){if(S?.aborted)throw $ODerr;$ODhow="error"}' +
  'finally{S?.removeEventListener("abort",$ODstop)}' +
  '$ODlog($ODhow,$ODhead);if(S?.aborted)throw new DOMException("Compaction aborted","AbortError")}';

const STOCK_SEND_HEAD = 'me=async(W)=>{';

const STOCK_SEND_BODY =
  'let L=z(W).userContent;return qe=W.modelId,y?.(W.modelId),await hl(g,{providerRoutingOperation:X,systemPrompt:B,userContent:L,modelId:W.modelId,maxTokensOverride:fe,sessionId:r,turnId:tu,abortSignal:S,';

const PARENT_BRIEF =
  'try{let $ODsession=p();if($ODsession.getCallingSessionId(a)){' +
  'let $ODbrief=(await $ODsession.getAllMessageEvents(a))' +
  '.flatMap(($ODevent)=>$ODevent.message.role==="user"?$ODevent.message.content:[])' +
  `.find(($ODblock)=>$ODblock.type==="text"&&$ODblock.text?.startsWith(${JSON.stringify(TASK_BRIEF_HEADER)}))?.text;` +
  `ae+="\\n\\n"+($ODbrief?${JSON.stringify(PARENT_BRIEF_LEAD)}+"\\n\\n"+$ODbrief+"\\n\\n":"")+${JSON.stringify(PARENT_NOTE)}}}catch{}`;

const SUMMARIZER_END =
  'return s("[Compaction] Summarizer response OK, extracted summary",{length:ae.length}),';

export const compactionPatches: readonly Patch[] = [
  {
    name: 'compaction-reuse-exports',
    find: 'function wZ(t,o=LJ){let a=yi.get(t)?.snapshot;if(!a)return;if(Date.now()-a.capturedAt>o)return;return a}',
    replace:
      'function wZ(t,o=LJ){let a=yi.get(t)?.snapshot;if(!a)return;if(Date.now()-a.capturedAt>o)return;return a}' +
      `Object.assign(globalThis.${REUSE_GLOBAL}??={},{snapshot:wZ,extend:${EXTEND}});`,
  },
  {
    name: 'compaction-reuse-send',
    find: 'async function Jte(t,{systemMessage:o,preparedHistory:i,instruction:c,...l}){',
    replace:
      `(globalThis.${REUSE_GLOBAL}??={}).send=Jte;` +
      'async function Jte(t,{systemMessage:o,preparedHistory:i,instruction:c,...l}){',
  },
  {
    name: 'compaction-reuse-extender',
    find: 'capturedAt:Date.now()};DJ(jn);',
    lookups: [
      'js=Yn({rawHistory:ae,lastSummary:this.lastSummaryRef,reminders:Ot,keepHistoryReminders:jt,includeUserMessageIds:Yt,chatThreadOf:Ni,senderTitleOf:Tf,mentionsMembers:ss,shedMedia:Sm,stripThinkingSignedBeforeSummary:wt.compactThroughLatestSignedThinking===!0})',
      'this.llmCore.prepareMessagesWithCaching(js,_t)}catch(',
      'Di=async()=>{if(!Yt)return;',
    ],
    replace:
      `capturedAt:Date.now(),${EXTENDER_KEY}:(($ODrem,$ODkeep,$ODopts,$ODsum,$ODids,$ODthread,$ODsender,$ODmentions,$ODshed,$ODstrip)=>async($ODask)=>{` +
      'let $ODraw=[...this.params.getConversationHistory(),$ODask];return this.llmCore.prepareMessagesWithCaching(' +
      'Yn({rawHistory:$ODraw,lastSummary:$ODsum,reminders:$ODrem,keepHistoryReminders:$ODkeep,includeUserMessageIds:$ODids,' +
      'chatThreadOf:await $ODthread(),senderTitleOf:$ODsender,mentionsMembers:$ODmentions,shedMedia:$ODshed,stripThinkingSignedBeforeSummary:$ODstrip}),$ODopts)})' +
      '(Ot,jt,_t,this.lastSummaryRef,Yt,Di,Tf,ss,Sm,wt.compactThroughLatestSignedThinking===!0)};DJ(jn);',
  },
  {
    name: 'compaction-reuse-prefix',
    find: `${STOCK_SEND_HEAD}${STOCK_SEND_BODY}`,
    lookups: [
      'g=ta({emitLlmRetryStatus:!0,messageCallType:"compaction"})',
      'signal:S,customInstructions:k,contextLimitFallbackModelId:',
      'return async function({messages:s,sessionId:r,',
    ],
    replace: `$ODfirst=!0,${REUSE},${STOCK_SEND_HEAD}if($ODfirst){$ODfirst=!1;let $ODdone=await $ODreuse(W);if($ODdone)return $ODdone}${STOCK_SEND_BODY}`,
  },
  {
    name: 'compaction-parent-brief',
    find: SUMMARIZER_END,
    lookups: ['h=f(),Te=p(),{requestedModelId:', 'return async function({messages:r,sessionId:a,'],
    replace: `${PARENT_BRIEF}${SUMMARIZER_END}`,
  },
  ...skillCarryPatches,
];
