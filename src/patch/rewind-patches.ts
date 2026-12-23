import type { Patch } from './patches.ts';

export const REWIND_MOVE_GLOBAL = '__odRewindMoveTasks';

export const SUBAGENT_TAG = 'subagent';

const STORE_ANCHOR = 'function e8(t){return(R(h().invocations).byParent.get(t)??[]).map(v)}';

const STORE_LOOKUPS = [
  'async function k(t,e){let{storePath:o,backupPath:s}=x()',
  'function S(t){return t==="pending"||t==="running"}',
];

export const MOVE_TASKS =
  `globalThis.${REWIND_MOVE_GLOBAL}=async($ODfrom,$ODto,$ODkept,$ODpath)=>{let $ODmoved=[];` +
  'await k(($ODs)=>{$ODmoved=[];for(let $ODe of $ODs.invocations)' +
  'if($ODe.parentSessionId===$ODfrom&&$ODe.runInBackground&&S($ODe.status)&&$ODkept.has($ODe.parentToolUseId))' +
  '$ODe.parentSessionId=$ODto,$ODe.parentTranscriptPath=$ODpath,$ODe.updatedAt=Date.now(),$ODmoved.push(v($ODe));' +
  'return $ODmoved.length>0});return $ODmoved};';

const REWIND_FILES = 'c=await ch().rewindFiles(n,e.params);';

const FORK_LOOKUPS = [
  'u=await o.forkSession(n,{kind:"beforeMessage",messageId:t},s,n,"rewind",',
  'Kc().recoverParentBackgroundChildren(y,iet,{reconcileStale:L().reachesHostingDaemon()})',
  'R(z,"[Daemon] JSON-RPC failed to execute rewind")',
];

export const KEPT_TOOL_CALLS =
  'function $ODkeptToolCalls($ODtext){let $ODkept=new Set;for(let $ODline of $ODtext.split("\\n")){' +
  'if(!$ODline.includes(\'"tool_use"\'))continue;let $ODmsg;try{$ODmsg=JSON.parse($ODline).message}catch{continue}' +
  'for(let $ODb of Array.isArray($ODmsg?.content)?$ODmsg.content:[])if($ODb?.type==="tool_use"&&$ODb.id)$ODkept.add($ODb.id)}' +
  'return $ODkept}';

export const RETAG =
  'function $ODretag($ODtags,$ODfrom,$ODto){let $ODchanged=!1,$ODnext=$ODtags.map(($ODg)=>{' +
  `if($ODg?.name!=="${SUBAGENT_TAG}"||$ODg.metadata?.callingSessionId!==$ODfrom)return $ODg;` +
  '$ODchanged=!0;return{...$ODg,metadata:{...$ODg.metadata,callingSessionId:$ODto}}});return $ODchanged?$ODnext:void 0}';

export const HAND_OVER =
  `${KEPT_TOOL_CALLS}${RETAG}` +
  'async function $ODhandOver($ODfrom,$ODto){let $ODfs=require("fs"),$ODpath=o.getSessionTranscriptPath($ODto);if(!$ODpath)return;' +
  `let $ODmoved=await globalThis.${REWIND_MOVE_GLOBAL}($ODfrom,$ODto,$ODkeptToolCalls($ODfs.readFileSync($ODpath,"utf8")),$ODpath),` +
  '$ODclient=L();for(let $ODi of $ODmoved){let $ODchild=$ODi.childSessionId;' +
  'Kc().trackBackgroundChild({parentSessionId:$ODto,childSessionId:$ODchild,parentToolUseId:$ODi.parentToolUseId,taskInvocationId:$ODi.taskInvocationId,deliveryEligible:!0});' +
  '$ODclient.getSessionStateManager().getSessionManager($ODchild)?.getStore().setCallingSessionId($ODto);' +
  'let $ODcp=o.getSessionTranscriptPath($ODchild)?.replace(/\\.jsonl$/,".settings.json"),' +
  '$ODtags=$ODcp&&$ODfs.existsSync($ODcp)?$ODretag(JSON.parse($ODfs.readFileSync($ODcp,"utf8")).tags??[],$ODfrom,$ODto):void 0;' +
  'if($ODtags)await $ODclient.updateSessionSettings({sessionId:$ODchild,tags:$ODtags})}}' +
  'try{await $ODhandOver(n,u)}catch($ODerr){R($ODerr,"[ovrdroid] Failed to hand running tasks to the rewound session")}';

const TASK_LOOKUP_HEAD = 'let l=t.getSessionStateManager(),m=d==="kill"?a:NJt(l,a,await zWe(o));';

export const STOCK_TASK_LOOKUP = `${TASK_LOOKUP_HEAD}return GWe(l,m)??nRt(Si(m))}`;

export const TASK_LOOKUP_ATTACHING_MOVED =
  `${TASK_LOOKUP_HEAD}let $ODfound=GWe(l,m)??nRt(Si(m)),$ODtask=$ODfound?void 0:Si(m);` +
  'if(!$ODtask||$ODtask.machineId||!$ODtask.runInBackground||$ODtask.parentSessionId!==o)return $ODfound;' +
  'await(await t.adapter.ensureConnectedAndGetController()).loadSession({sessionId:m}).catch(()=>{});' +
  'return GWe(l,m)}';

export const rewindPatches: readonly Patch[] = [
  {
    name: 'rewind-task-store-moves-running-tasks',
    find: STORE_ANCHOR,
    lookups: STORE_LOOKUPS,
    replace: `${STORE_ANCHOR}${MOVE_TASKS}`,
  },
  {
    name: 'rewind-hands-running-tasks-to-new-session',
    find: `,${REWIND_FILES}`,
    lookups: FORK_LOOKUPS,
    replace: `;${HAND_OVER}let ${REWIND_FILES}`,
  },
  {
    name: 'wait-for-attaches-moved-running-task',
    find: STOCK_TASK_LOOKUP,
    replace: TASK_LOOKUP_ATTACHING_MOVED,
  },
];
