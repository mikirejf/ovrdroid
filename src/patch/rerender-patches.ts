import type { Patch } from './patches.ts';

export const CHAT_INPUT_CALLBACKS = [
  'onSubmit',
  'onModelCycle',
  'onWarning',
  'onCopied',
  'onDownArrowAtBottom',
] as const;

const SAME_DATA =
  'function $ODsame($ODx,$ODy){' +
  'if($ODx===$ODy)return!0;' +
  'if($ODx===null||$ODy===null||typeof $ODx!=="object"||typeof $ODy!=="object")return!1;' +
  'let $ODp=Object.getPrototypeOf($ODx);' +
  'if($ODp!==Object.getPrototypeOf($ODy)||$ODp!==Object.prototype&&$ODp!==Array.prototype)return!1;' +
  'let $ODk=Object.keys($ODx);' +
  'return $ODk.length===Object.keys($ODy).length&&$ODk.every(($ODj)=>Object.hasOwn($ODy,$ODj)&&$ODsame($ODx[$ODj],$ODy[$ODj]))}';

const CHAT_INPUT_WRAPPER =
  'var $ODHm=SA(Hc);' +
  'function $ODIn($ODp){' +
  'let $ODr=b(null);' +
  'if($ODr.current===null){$ODr.current={props:$ODp,calls:{}};' +
  `for(let $ODk of ${JSON.stringify(CHAT_INPUT_CALLBACKS)})` +
  '$ODr.current.calls[$ODk]=(...$ODa)=>$ODr.current.props[$ODk]?.(...$ODa)}' +
  '$ODr.current.props=$ODp;' +
  'let $ODn={...$ODp};' +
  'for(let $ODk of Object.keys($ODr.current.calls))if(typeof $ODp[$ODk]==="function")$ODn[$ODk]=$ODr.current.calls[$ODk];' +
  'return t($ODHm,$ODn)}';

const PROGRESS_UPDATES = 'progressUpdates:l.progressUpdates?.map(jbt),';

export const rerenderPatches: readonly Patch[] = [
  {
    name: 'pr-state-same-skip',
    find: 'publish(t,s){return this.state=t,this.stateCwd=s,this.emitStateChange(),t}',
    replace:
      'publish(t,s){let $ODo=this.state,$ODk=Object.keys(t);this.stateCwd=s;' +
      'if($ODk.length===Object.keys($ODo).length&&$ODk.every(($ODj)=>Object.hasOwn($ODo,$ODj)&&t[$ODj]===$ODo[$ODj]))return t;' +
      'return this.state=t,this.emitStateChange(),t}',
  },
  {
    name: 'footer-memo',
    find: 'sG.displayName="MessageList";',
    lookups: [
      'var sG=Qc(({',
      'function wge({state:g,chrome:k,statusLine:A,width:O}){',
      'function q71({processCount:g}){',
      'function USe({sessionId:g,width:k}){let{t:A}=ee();if(!XB(',
    ],
    replace: `sG.displayName="MessageList";${SAME_DATA}wge=Qc(wge,$ODsame);q71=Qc(q71);USe=Qc(USe);`,
  },
  {
    name: 'footer-memo-key',
    find: 'hasSelection:un},statusLine:qYe,',
    lookups: ['return f().getNerdFont()?['],
    replace:
      'hasSelection:un},$ODsettings:f().getShowTokenUsageIndicator()+"|"+f().getNerdFont(),statusLine:qYe,',
  },
  {
    name: 'chat-input-stable',
    find: 'a8.displayName="InputLine";',
    lookups: [
      'var a8=SA(s8,(f,y)=>{',
      'To=b({showSuggestions:',
      't(E0,{id:"ChatInput",children:t(Hc,{',
    ],
    replace: `a8.displayName="InputLine";${CHAT_INPUT_WRAPPER}`,
  },
  {
    name: 'chat-input-stable-use',
    find: 't(E0,{id:"ChatInput",children:t(Hc,{',
    replace: 't(E0,{id:"ChatInput",children:t($ODIn,{',
  },
  {
    name: 'model-cycle-memo-key',
    find: '[XL,r3e,gO]),_j=E(()=>gp?b().getModelCycleCandidates(XL,gO,{excludeRouterModels:!0}).modelIds:Dj.modelIds,[XL,gp,Dj,r3e,gO])',
    replace:
      '[XL.join("\\x00"),r3e,gO,b().getCustomModels()]),_j=E(()=>gp?b().getModelCycleCandidates(XL,gO,{excludeRouterModels:!0}).modelIds:Dj.modelIds,[XL.join("\\x00"),gp,Dj,r3e,gO,b().getCustomModels()])',
  },
  {
    name: 'tool-progress-sanitize-cache',
    find: PROGRESS_UPDATES,
    replace:
      'progressUpdates:l.progressUpdates?.map(($ODu)=>{let $ODcache=globalThis.$ODprogressSane??=new WeakMap,$ODhit=$ODcache.get($ODu);' +
      'if($ODhit===void 0)$ODcache.set($ODu,$ODhit=jbt($ODu));return $ODhit}),',
  },
  {
    name: 'progress-notify-100ms',
    find: 'static COALESCED_NOTIFY_FALLBACK_MS=50;',
    replace: 'static COALESCED_NOTIFY_FALLBACK_MS=100;',
  },
];
