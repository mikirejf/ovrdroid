import type { Patch } from './patches.ts';

export const SUBAGENT_TAB_ID = 'subagents';

export const SUBAGENT_ROWS =
  'function $ODsubagentRows($ODall,$ODfilter,$ODneedle){' +
  'let $ODkey=($ODid)=>$ODid?$ODid.toLowerCase():"",' +
  '$ODbyId=new Map($ODall.map(($ODs)=>[$ODkey($ODs.id),$ODs])),' +
  '$ODkids=new Map,$ODtops=new Map,$ODattached=new Set,' +
  '$ODnewest=($ODa,$ODb)=>$ODb.modifiedTime.getTime()-$ODa.modifiedTime.getTime(),' +
  '$ODstamp=($ODr)=>($ODkids.get($ODr.id)?.[0]??$ODr).modifiedTime.getTime();' +
  'for(let $ODs of $ODall){if(!$ODfilter($ODs))continue;' +
  'let $ODp=$ODbyId.get($ODkey($ODs.callingSessionId));' +
  'if($ODneedle&&!$ODs.title.toLowerCase().includes($ODneedle)&&!$ODp?.title.toLowerCase().includes($ODneedle))continue;' +
  'if(!$ODp){if(!$ODtops.has($ODs.id))$ODtops.set($ODs.id,$ODs);continue}' +
  '$ODtops.set($ODp.id,{...$ODp,$ODhead:!0});$ODattached.add($ODs.id);' +
  'if(!$ODkids.has($ODp.id))$ODkids.set($ODp.id,[]);$ODkids.get($ODp.id).push($ODs)}' +
  'for(let $ODk of $ODkids.values())$ODk.sort($ODnewest);' +
  'return{listed:[...$ODtops.values()].filter(($ODs)=>!$ODattached.has($ODs.id)).sort(($ODa,$ODb)=>$ODstamp($ODb)-$ODstamp($ODa)),subagentsByCaller:$ODkids,subagentCounts:new Map}}';

const ACTIVE_TAB = 'Fe=Se??(ke("currentFolder")?"currentFolder":ke("archived")?"archived":"all")';
const ARCHIVED_TAB = '{id:"archived",labelKey:"sessions.tabs.archived",showsLocation:!0,filter:dP}';
const SUBAGENT_VIEW = `Fe==="${SUBAGENT_TAB_ID}"`;

export const subagentsTabPatches: readonly Patch[] = [
  {
    name: 'subagent-tab-exclude-from-primary-tabs',
    find: 'if(!s3)s3=c7e(m,WVe(o3)),St.set(V2,s3);return s3',
    replace:
      'if(!s3)s3=c7e(o3.tab==="currentFolder"||o3.tab==="all"&&(o3.filter===null||o3.filter==="exec")?m.filter(($ODs)=>!$ODs.isSubagent):m,WVe(o3)),St.set(V2,s3);return s3',
  },
  {
    name: 'subagent-tab-def',
    find: `${ARCHIVED_TAB}]`,
    replace: `${ARCHIVED_TAB},{id:"${SUBAGENT_TAB_ID}",labelKey:"sessions.filters.subagents",showsLocation:!0,filter:($ODs)=>Boolean($ODs.isSubagent)&&!dP($ODs)}]`,
  },
  {
    name: 'subagent-tab-rows-fn',
    find: 'function K2e({terminalWidth:g,',
    replace: `${SUBAGENT_ROWS}function K2e({terminalWidth:g,`,
  },
  {
    name: 'subagent-tab-rows',
    find: 'ot=$Ve(Fe),tt=Pe(He),{listed:Q1,subagentsByCaller:R1}=tt,T1=We.trim().toLowerCase(),st=k((St)=>!T1||St.title.toLowerCase().includes(T1),[T1])',
    lookups: ['ut=S(()=>u7e(g,m),[g,m]),xt=S(()=>Z1??new Set(ut),[Z1,ut])'],
    replace: `ot=$Ve(Fe),T1=We.trim().toLowerCase(),tt=S(()=>${SUBAGENT_VIEW}?$ODsubagentRows(m,ot.filter,T1):null,[Fe,m,ot,T1])??Pe(He),{listed:Q1,subagentsByCaller:R1}=tt,st=k((St)=>${SUBAGENT_VIEW}||!T1||St.title.toLowerCase().includes(T1),[Fe,T1])`,
  },
  {
    name: 'subagent-tab-grey',
    find: 'Ln=je==="archive-confirm"&&x3(St),F6={bold:X3,color:Ln?k4.color:X3?a.text.primary:Y4?a.text.secondary:a.text.muted}',
    lookups: ['P4.map(({row:St,index:o3})=>{let{session:V2}=St,'],
    replace:
      'Ln=je==="archive-confirm"&&x3(St),F6={bold:X3,color:Ln?k4.color:X3?a.text.primary:V2.$ODhead?a.diff.unchanged.dimText:Y4?a.text.secondary:a.text.muted}',
  },
  {
    name: 'subagent-tab-keeps-tree-order',
    find: '{sessions:lt,forkIndentById:yt}=S(()=>gVe(h1,m),[h1,m])',
    lookups: [ACTIVE_TAB],
    replace: `{sessions:lt,forkIndentById:yt}=S(()=>${SUBAGENT_VIEW}?{sessions:h1,forkIndentById:new Map}:gVe(h1,m),[Fe,h1,m])`,
  },
  {
    name: 'subagent-tab-shows-all-matching-branches',
    find: 'Ft=S(()=>mit(lt,tt,(St,o3)=>xt.has(St)||_1.has(St)?o3.filter(ct):[]),[lt,tt,xt,_1,ct])',
    lookups: [ACTIVE_TAB],
    replace: `Ft=S(()=>mit(lt,tt,(St,o3)=>${SUBAGENT_VIEW}?o3:xt.has(St)||_1.has(St)?o3.filter(ct):[]),[Fe,lt,tt,xt,_1,ct])`,
  },
  {
    name: 'subagent-tab-fixed-branches',
    find: 'if(a4.shownSubagentCount>0)return z1((s3)=>s3.delete(o3)),!0;if(a4.indent>0&&V2)',
    lookups: [ACTIVE_TAB],
    replace: `if(a4.shownSubagentCount>0&&Fe!=="${SUBAGENT_TAB_ID}")return z1((s3)=>s3.delete(o3)),!0;if(a4.indent>0&&V2)`,
  },
  {
    name: 'subagent-tab-no-expand-hint',
    find: 'let B2=!We&&R1.size>0,F1=We.trim(),',
    lookups: [ACTIVE_TAB],
    replace: `let B2=Fe!=="${SUBAGENT_TAB_ID}"&&!We&&R1.size>0,F1=We.trim(),`,
  },
  {
    name: 'session-rewind-marker',
    find: `$2=V1.get(Vt.session.id)??0,Ut=Math.min(Math.max($2-1,0),Math.floor(B2/4)),i3=$2>0?\`\${"  ".repeat(Ut)}\\u21B3 \`:"";`,
    replace: `$2=V1.get(Vt.session.id)??0,Ut=Math.min(Math.max($2-1,0),Math.floor(B2/4)),i3=$2>0?\`\${"  ".repeat(Ut)}\${Vt.session.tags.includes("rewind")?"\\u27F2 rewind ":"\\u21B3 "}\`:"";`,
  },
];
