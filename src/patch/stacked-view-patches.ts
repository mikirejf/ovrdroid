import type { Patch } from './patches.ts';

export const STACKED_MODE = 'stacked';

export const INLINE_TOOLS: readonly string[] = [
  'Edit',
  'MultiEdit',
  'Create',
  'ApplyPatch',
  'TodoWrite',
  'Task',
  'SpawnAgent',
  'AskUser',
  'ProposeWorkstream',
  'ExitSpecMode',
  'RecommendMission',
  'ProposeMission',
  'StartMissionRun',
  'SelectFeature',
  'EndFeatureRun',
  'DismissHandoffItems',
  'StageSettingsChanges',
  'GenerateImage',
  'ConnectApp',
];

export const CALL_NOUNS: readonly (readonly [string, string])[] = [
  ['Read', 'file'],
  ['Grep', 'search'],
  ['Glob', 'pattern'],
  ['LS', 'directory'],
  ['WebSearch', 'search'],
  ['FetchUrl', 'URL'],
  ['Execute', 'command'],
];

export const TABLES =
  `var $ODinlineTools=new Set(${JSON.stringify(INLINE_TOOLS)}),` +
  `$ODcallNouns=new Map(${JSON.stringify(CALL_NOUNS)});`;

export const HOOKS_SHOW =
  'function $ODhooksShow($ODh){' +
  'if($ODh===void 0||uD($ODh))return!1;let $ODshow=f().getShowHookOutput();' +
  'return j8($ODh.before,$ODshow)||j8($ODh.after,$ODshow)}';

export const RUN_CALLS =
  'function $ODrunCalls($ODu){' +
  'if($ODu.pinnedToStatic===!0)return;' +
  'if($ODhooksShow($ODu.kind==="collapsed-group"?$ODu.group.associatedHooks:$ODu.associatedHooks))return;' +
  'let $ODcalls=$ODu.kind==="collapsed-group"?$ODu.group.tools:$ODu.kind==="item"&&va($ODu.item)?[$ODu.item]:void 0;' +
  'if($ODcalls?.every(($ODc)=>!$ODinlineTools.has($ODc.toolName)))return $ODcalls}';

export const DRAWS_NOTHING =
  'function $ODdrawsNothing($ODu,$ODopts){' +
  'return $ODu.kind==="item"&&iD($ODu.item,80,void 0,$ODopts.showThinking,$ODhooksShow($ODu.associatedHooks)?{associatedHooks:$ODu.associatedHooks}:{})===null}';

export const RUN_UNIT =
  'function $ODrunUnit($ODrun,$ODopen){' +
  'let $ODfirst=$ODrun.calls[0].id;' +
  'return{kind:"collapsed-group",unitId:"collapsed-group:"+$ODfirst,sourceIds:$ODrun.ids,signature:"stacked:"+$ODrun.ids.join(","),' +
  'group:{kind:"collapsed-tool-group",id:"tool-group-"+$ODfirst,toolName:$ODrun.calls[0].toolName,tools:$ODrun.calls,' +
  '$ODstack:!0,$ODopen:$ODopen,$ODlive:$ODopen||$ODrun.calls.some(($ODc)=>$ODc.sourceMessageStreaming===!0)}}}';

export const SUMMARIZE = String.raw`function $ODsummarize($ODtext){let $ODheads=[...$ODtext.matchAll(/^[^\S\n]*\*\*([^*\n]+)\*\*[^\S\n]*$/gm)],$ODline=$ODheads.length>0?$ODheads.at(-1)[1]:$ODtext.replaceAll("**","").trim().split(/(?<=[.?!])\s|\n/)[0];return $ODline.replace(/\s+/g," ").trim()}`;

export const THINKING_ROWS = 3;

export const THINKING_ROW =
  'function $ODThinkingRow({block:$ODb,contentWidth:$ODw}){' +
  'let $ODtext=$ODb.type==="redacted_thinking"?u().t("common:thinking.contentEncrypted"):$ODsummarize($ODb.thinking||"");' +
  'if(!$ODtext)return null;' +
  `return t(c,{marginLeft:3,width:Math.max(1,$ODw-3),maxHeight:${THINKING_ROWS},overflow:"hidden",children:` +
  't(o,{color:a.text.muted,italic:!0,wrap:"wrap",children:u().t("common:thinking.thinkingLabel")+" "+$ODtext})})}';

export const STACK =
  'function $ODstack($ODunits,$ODopts){' +
  'let $ODout=[],$ODrun;' +
  'for(let $ODu of $ODunits){' +
  'if($ODdrawsNothing($ODu,$ODopts)){$ODout.push($ODu);continue}' +
  'if($ODu.kind==="item"&&!va($ODu.item)&&$ODu.item.messageType==="thinking"&&$ODu.item.thinkingBlock!==void 0){' +
  '$ODrun=void 0,$ODout.push({...$ODu,item:{...$ODu.item,$ODsummary:!0}});continue}' +
  'let $ODcalls=$ODrunCalls($ODu);' +
  'if($ODcalls?.some(($ODc)=>$ODopts.awaiting($ODc.id))){$ODout.push($ODu);continue}' +
  'if($ODcalls){if(!$ODrun)$ODrun={$ODrun:!0,calls:[],ids:[]},$ODout.push($ODrun);$ODrun.calls.push(...$ODcalls),$ODrun.ids.push(...$ODu.sourceIds);continue}' +
  '$ODrun=void 0,$ODout.push($ODu)}' +
  'return $ODout.map(($ODu)=>$ODu.$ODrun===!0?$ODrunUnit($ODu,$ODu===$ODrun&&$ODopts.open):$ODu)}';

export const SUBTITLE =
  'function $ODsubtitle($ODc){' +
  'if($ODc.toolName!=="Execute")return Jxe($ODc);' +
  'let $ODcmd=$ODc.toolInput?.command;' +
  'return typeof $ODcmd==="string"?$ODcmd.split("\\n").map(($ODp)=>$ODp.trim()).filter(Boolean).join(" ")||null:null}';

export const SEGMENTS =
  'function $ODsegments($ODtools){' +
  'let $ODout=[];' +
  'for(let $ODc of $ODtools){let $ODlast=$ODout.at(-1);if($ODc.toolName!=="Skill"&&$ODlast?.[0]===$ODc.toolName)$ODlast[1].push($ODc);else $ODout.push([$ODc.toolName,[$ODc]])}' +
  'return $ODout}';

export const STACK_VIEW =
  'function $ODStack({group:$ODg,contentWidth:$ODw}){' +
  'let $ODlist=$ODsegments($ODg.tools),$ODsub=$ODg.$ODopen?$ODsubtitle($ODg.tools.at(-1)):null;' +
  'return l(c,{flexDirection:"column",marginLeft:3,children:[' +
  't(c,{flexDirection:"row",flexWrap:"wrap",children:$ODlist.map(([$ODname,$ODcalls],$ODi)=>{' +
  'let $ODfailed=$ODcalls.filter(($ODc)=>$ODc.isError===!0).length,$ODstate=cbe($ODcalls),$ODcount=$ODcalls.length,' +
  '$ODskill=$ODname==="Skill"?$ODcalls[0].toolInput?.skill:void 0,' +
  '$ODsep=$ODi<$ODlist.length-1?t(o,{color:a.text.muted,children:" \\u203A "}):null;' +
  'return l(c,{children:[t(S2,{text:Uu($ODname),isPending:$ODstate==="active",color:$ODstate==="not-executed"?a.text.muted:Xxe}),' +
  't(o,{color:VW,children:" "+(typeof $ODskill==="string"?$ODskill:$ODcount+" "+LA($ODcallNouns.get($ODname)??"call",$ODcount))}),' +
  '$ODfailed>0?t(o,{color:a.error,children:" ("+$ODfailed+" failed)"}):null,$ODsep]},$ODi)})}),' +
  '$ODsub?t(c,{marginLeft:1,children:t(o,{color:a.text.muted,wrap:"truncate-end",children:"\\u21B3 "+zW($ODsub,$ODw-tbe)})}):null]})}';

const SESSION_STATIC_KEY = `B===void 0||B===Fe?O:\`\${O}@\${B}\``;
const MODE_FIND =
  'Ee=ge(ad,()=>f().getToolOutputDisplay()),we=ge(ad,()=>f().getShowHookOutput()),De=Ee!=="expanded",' +
  `Pe=S(void 0),Fe=Pe.current?.staticKey===O?Pe.current.drawnSessionId??B:B,He=${SESSION_STATIC_KEY},`;

export const MODE = MODE_FIND.replace(
  'De=Ee!=="expanded",',
  `$ODstacked=Ee==="${STACKED_MODE}",De=Ee!=="expanded"&&!$ODstacked,`,
).replace(
  `He=${SESSION_STATIC_KEY}`,
  `$ODsessionStaticKey=${SESSION_STATIC_KEY},He=$ODstacked?$ODsessionStaticKey+":stacked":$ODsessionStaticKey`,
);

const CUTS_FIND =
  's1=y(()=>ND(Pe.current?.state.baseStaticKey===He?Pe.current.cuts:new Map,pe.filter((c2)=>!(("toolName"in c2)&&("status"in c2)))),[pe,He]),';

export const CUTS = CUTS_FIND.replace(
  'pe.filter((c2)=>!(("toolName"in c2)&&("status"in c2)))',
  'pe.filter((c2)=>!(("toolName"in c2)&&("status"in c2))&&!($ODstacked&&c2.messageType==="thinking"))',
).replace('[pe,He]', '[pe,He,$ODstacked]');

const UNITS_OPTIONS =
  '{includeHeader:!0,reskin:!0,staticToolIds:c1,view:{kind:"chat",showThinking:q},images:_1,' +
  'streamingCuts:T1,toolOutputMode:L1,hookRowsShown:x1,shellSearchDialect:e1}';

const UNITS_CALL = `Qs(d1,${UNITS_OPTIONS},k1.current?.state.baseStaticKey===A1?k1.current.state.committedUnits:void 0)`;

const UNITS_DEPS = '[A1,c1,x1,_1,D1,d1,e1,q,T1,L1]';

const UNITS_STACKED =
  'return $ODstacked?$ODstack($ODunits,{open:$ODturn,showThinking:q,awaiting:($ODid)=>Z?.has($ODid)===!0}):$ODunits}';

const LIVE_FIND =
  'function Wr1(C){return Xhe(C)||(C.kind==="item"||C.kind==="proposal-body"||C.kind==="ask-user-context")&&C.item.awaitsEarlierRows===!0}';

const REPRINT_FIND =
  'ln(()=>{let c2=Pe.current?.state;if(Pe.current={state:E1,cuts:s1,staticKey:O,drawnSessionId:Fe},' +
  'c2?.baseStaticKey===E1.baseStaticKey&&E1.epoch>c2.epoch){let{resetReason:h2}=E1;oe?.(h2===void 0||h2==="initial"?"base-key":h2)}' +
  'ie?.(E1.committedUnits,s1)},[E1,s1,oe,ie,O,Fe]);';

export const REPRINT = REPRINT_FIND.replace(
  'let c2=Pe.current?.state;',
  'let $ODprevious=Pe.current,c2=$ODprevious?.state;',
)
  .replace('drawnSessionId:Fe}', 'drawnSessionId:Fe,$ODstacked:$ODstacked}')
  .replace(
    '&&E1.epoch>c2.epoch)',
    '&&E1.epoch>c2.epoch||$ODprevious&&$ODprevious.$ODstacked!==$ODstacked)',
  )
  .replace('[E1,s1,oe,ie,O,Fe]', '[E1,s1,oe,ie,O,Fe,$ODstacked]');

const HISTORY_SEGMENT_HEAD =
  'hookRowsShown:B,showThinking:H=!1,images:V,onPageHeight:q})=>{let K=S(null),Q=S(new Map),Z=sY(V),e1=t2(),';

const HISTORY_UNIT_CALL =
  'Qs(ic(UB(C.messages)),{includeHeader:!1,reskin:!0,view:{kind:"chat",showThinking:H},images:V,toolOutputMode:P,hookRowsShown:B,shellSearchDialect:e1})';

const HISTORY_UNITS_DEPS = '[B,V,Z,C.messages,e1,H,P]';

const HISTORY_SEGMENT_FIND = `${HISTORY_SEGMENT_HEAD}t1=k(()=>${HISTORY_UNIT_CALL},${HISTORY_UNITS_DEPS});`;

const HISTORY_UNITS =
  `let $ODunits=${HISTORY_UNIT_CALL};` +
  'return $ODstacked?$ODstack($ODunits,{open:!1,showThinking:H,awaiting:()=>!1}):$ODunits';

const HISTORY_SEGMENT =
  `$ODstacked:$ODstacked,${HISTORY_SEGMENT_HEAD}` +
  `t1=k(()=>{${HISTORY_UNITS}},${HISTORY_UNITS_DEPS.replace(']', ',$ODstacked]')});`;

const HISTORY_MODE_FIND = 'let K=f().getToolOutputDisplay(),Q=f().getShowHookOutput()';

const HISTORY_PAGE_FIND =
  'toolOutputMode:K,hookRowsShown:Q,showThinking:B,images:Z,onPageHeight:V}';

const LABEL_FIND =
  'var D3e={compact:"common:settings.toolResultCompact",concise:"common:settings.toolResultConcise",' +
  'minimal:"common:settings.toolResultMinimal",expanded:"common:settings.toolResultExpanded"};' +
  'function QD(g,y){return y(D3e[g])}';

export const stackedViewPatches: readonly Patch[] = [
  {
    name: 'stacked-view-setting-value',
    find: 'var $ce;((a)=>{a.Expanded="expanded";a.Compact="compact"})($ce||={});',
    replace:
      'var $ce;((a)=>{a.Expanded="expanded";a.Compact="compact";a.Stacked="stacked"})($ce||={});',
  },
  {
    name: 'stacked-view-setting-output-value',
    find: 'a.Compact="compact";a.Concise="concise";a.Minimal="minimal"',
    replace: 'a.Compact="compact";a.Concise="concise";a.Minimal="minimal";a.Stacked="stacked"',
  },
  {
    name: 'stacked-view-setting-legacy-map',
    find: 'function CW(e){return e==="expanded"?"expanded":"compact"}',
    replace: 'function CW(e){return e==="stacked"?"stacked":e==="expanded"?"expanded":"compact"}',
  },
  {
    name: 'stacked-view-setting-legacy-read',
    find: 'switch(n){case"expanded":return"expanded";case"compact":return"compact";default:return}',
    replace:
      'switch(n){case"expanded":return"expanded";case"compact":return"compact";case"stacked":return"stacked";default:return}',
  },
  {
    name: 'stacked-view-setting-resolve',
    find: 'resolveToolOutputDisplay(e){if(!e)return this.settings.general?.toolResultDisplay==="compact"?"compact":"expanded";',
    replace:
      'resolveToolOutputDisplay(e){if(!e)return this.settings.general?.toolResultDisplay==="stacked"?"stacked":this.settings.general?.toolResultDisplay==="compact"?"compact":"expanded";',
  },
  {
    name: 'stacked-view-setting-cycle',
    find: 'function I3e(C,y){let A=y?["expanded","concise","minimal"]:["expanded","compact"],P=A.indexOf(C);return A[(P+1)%A.length]}',
    replace:
      'function I3e(C,y){let A=y?["expanded","concise","minimal","stacked"]:["expanded","compact","stacked"],P=A.indexOf(C);return A[(P+1)%A.length]}',
  },
  {
    name: 'stacked-view-setting-row-mode',
    find: 'action:()=>{let V1=f(),B2=I3e(V1.getToolOutputDisplay(),n1);V1.setToolOutputDisplay(B2);let v3=CW(B2);A2(n1?{toolOutputDisplay:B2,toolResultDisplay:v3}:{toolResultDisplay:v3})}',
    replace:
      'action:(($ODmode)=>()=>{let V1=f(),B2=I3e($ODmode,n1);V1.setToolOutputDisplay(B2);let v3=CW(B2);A2(n1?{toolOutputDisplay:B2,toolResultDisplay:v3}:{toolResultDisplay:v3})})(f().getToolOutputDisplay())',
  },
  {
    name: 'stacked-view-setting-label',
    find: LABEL_FIND,
    replace: LABEL_FIND.replace('return y(', 'return g==="stacked"?"Stacked":y('),
  },
  {
    name: 'stacked-view-helpers',
    find: 'var Xxe=a.toolName,VW=a.toolParam;',
    lookups: [
      'function va(g){return"toolName"in g&&"status"in g}function Pz(h,k){return{...h,toolName:k.toolName,toolInput:k.input,',
      'return iD(g,y,void 0,v.showThinking,v)}',
      'function Jxe(g,y){let S=g.toolInput;if(!S)return null;switch(g.toolName){case"Read":',
      'var tbe=6;function zW(g,y){return Gc(he(g),y)}',
      'if(!j8(g,f().getShowHookOutput()))return 0;',
      'function uD(g){if(!g)return!1;return(Array.isArray(g)?g:QS(g)).some((S)=>S.hookStatus==="executing")}',
      'function cbe(g){let y=g.map((S)=>Xw({status:S.status,result:S.result,isError:S.isError,executionPhase:S.executionPhase}));',
      'function LA(g,y){if(y===1)return g;if(g==="search")return"searches";',
      're=oe?.name??Uu(v)',
      'l(c,{flexDirection:"row",children:[t(S2,{text:re,isPending:A==="active",color:L}),l(o,{color:VW,children:[" ",ie," ",LA(le,ie)]})',
      't(c,{children:p0.type==="redacted_thinking"?t(o,{color:a.text.muted,italic:!0,children:u().t("common:thinking.contentEncrypted")})',
    ],
    replace:
      `var Xxe=a.toolName,VW=a.toolParam;${TABLES}` +
      `${HOOKS_SHOW}${RUN_CALLS}${DRAWS_NOTHING}${RUN_UNIT}${SUMMARIZE}${THINKING_ROW}${STACK}${SUBTITLE}${SEGMENTS}${STACK_VIEW}`,
  },
  {
    name: 'stacked-view-draw',
    find: 't(iM,{group:g,contentWidth:y,compact:v.compact})',
    replace:
      'g.$ODstack===!0?t($ODStack,{group:g,contentWidth:y}):t(iM,{group:g,contentWidth:y,compact:v.compact})',
  },
  {
    name: 'stacked-view-thinking-row',
    find: 'if(g.messageType==="thinking"&&g.thinkingBlock){if(!S)return null;return t(oV,{thinking:{thinkingBlocks:[g.thinkingBlock]},contentWidth:y,',
    replace:
      'if(g.messageType==="thinking"&&g.thinkingBlock){if(!S)return null;if(g.$ODsummary===!0)return t($ODThinkingRow,{block:g.thinkingBlock,contentWidth:y});return t(oV,{thinking:{thinkingBlocks:[g.thinkingBlock]},contentWidth:y,',
  },
  {
    name: 'stacked-view-open-run-live',
    find: LIVE_FIND,
    replace: LIVE_FIND.replace(
      'return ',
      'return C.kind==="collapsed-group"&&C.group.$ODlive===!0||',
    ),
  },
  {
    name: 'stacked-view-turn-prop',
    find: 'showThinking:A=!1,permissionToolIds:L,staticToolIds:V,pendingPermissionToolIds:K,',
    replace:
      'showThinking:A=!1,$ODturn:$ODturn=!1,permissionToolIds:L,staticToolIds:V,pendingPermissionToolIds:K,',
  },
  {
    name: 'stacked-view-mode',
    find: MODE_FIND,
    replace: MODE,
  },
  {
    name: 'stacked-view-mode-cuts',
    find: CUTS_FIND,
    replace: CUTS,
  },
  {
    name: 'stacked-view-units',
    find: `P1=k(()=>${UNITS_CALL},${UNITS_DEPS});`,
    lookups: ['showThinking:q=!1,permissionToolIds:K,staticToolIds:Q,pendingPermissionToolIds:Z,'],
    replace: `P1=k(()=>{let $ODunits=${UNITS_CALL};${UNITS_STACKED},${UNITS_DEPS.replace(']', ',$ODstacked,$ODturn,Z]')});`,
  },
  {
    name: 'stacked-view-mode-reprint',
    find: REPRINT_FIND,
    replace: REPRINT,
  },
  {
    name: 'stacked-view-turn-running',
    find: 'liveTailMaxRows:Lr.activePane?FM:Tre,onStaticEpochReset:Vr,',
    lookups: ['xs=bD(SP),rb=xs!=="idle"'],
    replace: 'liveTailMaxRows:Lr.activePane?FM:Tre,$ODturn:rb,onStaticEpochReset:Vr,',
  },
  {
    name: 'stacked-view-history-mode',
    find: HISTORY_MODE_FIND,
    replace: HISTORY_MODE_FIND.replace(
      'let K=f().getToolOutputDisplay()',
      'let $ODmode=f().getToolOutputDisplay(),K=$ODmode',
    ),
  },
  {
    name: 'stacked-view-history-page-prop',
    find: HISTORY_PAGE_FIND,
    replace: HISTORY_PAGE_FIND.replace('}', `,$ODstacked:$ODmode==="${STACKED_MODE}"}`),
  },
  {
    name: 'stacked-view-history-units',
    find: HISTORY_SEGMENT_FIND,
    replace: HISTORY_SEGMENT,
  },
];
