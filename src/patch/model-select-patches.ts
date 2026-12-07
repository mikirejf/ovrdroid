import type { Patch } from './patches.ts';

export const modelSelectPatches: readonly Patch[] = [
  {
    name: 'display-effort-follows-default',
    find: 'getDisplayReasoningEffort(){return this.sessionSettings.reasoningEffort??oh(this.getDisplayModel(),void 0)}',
    lookups: ['getDisplayModel(){return this.sessionSettings.model??C().getModel()}'],
    replace:
      'getDisplayReasoningEffort(){return this.sessionSettings.reasoningEffort??oh(this.getDisplayModel(),' +
      'this.sessionSettings.model===void 0?C().getConfiguredReasoningEffort():void 0)}',
  },
  {
    name: 'model-picker-search-selects-top-match',
    find: 'hasSearchRegion:!0,anchorKey:V1==="spec"&&X&&q?"clear-spec-model":T2?"fusion":!J2?null:',
    lookups: ['searchValue:u2,onSearchChange:d4,searchPlaceholder:"Filter models..."'],
    replace:
      'hasSearchRegion:!0,anchorKey:u2.trim()?null:V1==="spec"&&X&&q?"clear-spec-model":T2?"fusion":!J2?null:',
  },
  {
    name: 'status-line-stays-mounted-under-menu',
    find: '!z1&&t(kwe,{sessionId:j5,modelId:',
    replace: 't(kwe,{$ODhidden:z1,sessionId:j5,modelId:',
  },
  {
    name: 'status-line-takes-hidden-flag',
    find: 'function Qd1({sessionId:p,modelId:h,reasoningEffort:y,width:b,lastTokenUsage:E,contextUsageRatio:A=null,prState:O,remote:B}){',
    replace:
      'function Qd1({$ODhidden,sessionId:p,modelId:h,reasoningEffort:y,width:b,lastTokenUsage:E,contextUsageRatio:A=null,prState:O,remote:B}){',
  },
  {
    name: 'status-line-gate-uses-peek-unless-hidden',
    find: ',q===null||!H)return null;let Ce=C().getStatusLine(),',
    lookups: [
      'Ue=await tae().execute({...De,remote:De.remote&&{...De.remote,tokenLimit:',
      'ie=I(oe);ie.current=oe;let se=k(async()=>{let ve=C().getStatusLine();',
    ],
    replace:
      ',$ODhidden||q===null||!(H??=tae().$ODpeek(oe)))return null;let Ce=C().getStatusLine(),',
  },
  {
    name: 'status-line-signature-starts-from-config',
    find: 'let[H,z]=g(null),[q,X]=g(null),Q=I(null)',
    lookups: ['if(Ewe(C().getStatusLine())!==q)'],
    replace: 'let[H,z]=g(null),[q,X]=g(()=>Ewe(C().getStatusLine())),Q=I(null)',
  },
  {
    name: 'status-line-service-peeks-cached-text',
    find: 'clearCache(){this.cachedResult=null,',
    lookups: [
      'async execute(t){if(Un().isTrustGateActive())return null;let e=C().getStatusLine();',
    ],
    replace:
      '$ODpeek($ODsnapshot){if(Un().isTrustGateActive())return null;let $ODconfig=C().getStatusLine();' +
      'if(!$ODconfig||this.pendingExecution)return null;' +
      'return this.cachedResult?.kind==="text"&&this.buildSnapshotKey($ODsnapshot,$ODconfig)===this.cachedSnapshotKey?this.cachedResult.text:null}' +
      'clearCache(){this.cachedResult=null,',
  },
];
