import type { Patch } from './patches.ts';

const STATUS_LINE_UNMOUNT = 'cr(()=>()=>h.request(null)),';
const STATUS_LINE_RESULT =
  'l&&C&&b&&mke(b.job,{config:C,sessionId:D})?{config:C,display:b.display}:null';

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
    name: 'settings-held-while-session-starts',
    find: 'let t3=Q2?ct.getSessionManager(Q2)?.getStore():null;if(t3)iBe(t3,S2);',
    lookups: ['||Ze.current)return!0;return!(await '],
    replace:
      'let t3=Q2?ct.getSessionManager(Q2)?.getStore():null;if(t3)iBe(t3,S2);' +
      'if(Ze.current&&Q2){let $ODmanager=ct.getSessionManager(Q2);if($ODmanager){' +
      'let $ODid=crypto.randomUUID(),$ODsettle=()=>$ODmanager.settleLocalSettingsUpdate($ODid,!1);' +
      '$ODmanager.beginLocalSettingsUpdate($ODid,S2),Ze.current.then($ODsettle,$ODsettle)}}',
  },
  {
    name: 'session-init-keeps-pending-settings',
    find: 'ut("[Daemon] Session initialized",{sessionId:n.sessionId}),r){let d=r.getStore(),l=n.settings;',
    replace:
      'ut("[Daemon] Session initialized",{sessionId:n.sessionId}),r){let d=r.getStore(),l=r.reconcileDaemonSettings(n);',
  },
  {
    name: 'model-picker-search-selects-top-match',
    find: 'anchorKey:V1==="spec"&&X&&q?"clear-spec-model":T2?"fusion":!J2?null:',
    lookups: ['searchValue:u2,onSearchChange:d4,searchPlaceholder:"Filter models..."'],
    replace: 'anchorKey:u2.trim()?null:V1==="spec"&&X&&q?"clear-spec-model":T2?"fusion":!J2?null:',
  },
  {
    name: 'status-line-stays-across-clear',
    find: `${STATUS_LINE_UNMOUNT}${STATUS_LINE_RESULT}}`,
    lookups: ['return E().getNerdFont()?['],
    replace:
      `${STATUS_LINE_UNMOUNT}h.$ODline=(${STATUS_LINE_RESULT})??` +
      '(h.$ODline&&JSON.stringify(E().getStatusLine())===JSON.stringify(h.$ODline.config)?h.$ODline:null)}',
  },
];
