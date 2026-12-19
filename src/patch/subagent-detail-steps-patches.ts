import type { Patch } from './patches.ts';

const STOCK_TASK_UPDATES = 'function zSt({input:l,progressUpdates:p,result:S,toolUseId:x}){';

const STOCK_WINDOW = 'function $ve(R,P){let _=Math.max(0,R.length-P);return';

const DETAIL_STEPS =
  'function $ODDetailSteps({input:$ODin,toolUseId:$ODid,progressUpdates:$ODpu,step:$ODstep,limit:$ODlimit,empty:$ODempty}){' +
  'let{updates:$ODup}=zSt({input:$ODin,progressUpdates:$ODpu,toolUseId:$ODid}),' +
  '$ODrows=$ODup.map($ODstep).filter(Boolean);' +
  'return $ODrows.length>0?$ve($ODrows,$ODlimit):$ODempty}';

const STOCK_DETAIL_ARGS = 'renderDetailedView({input:l,result:p,isError:S,progressUpdates:x,';

const STOCK_DETAIL_HEAD =
  'oe=x??[],se=[];if(oe.forEach((ae,le)=>{let ce=null;switch(ae.type){case"status":{';

const PATCHED_DETAIL_HEAD =
  'oe=x??[],se=[],$ODstep=(ae,le)=>{let ce=null;switch(ae.type){case"status":{';

const STOCK_DETAIL_TAIL =
  'default:break}if(ce)se.push(ce)}),Eu({hideHeader:P,outputLineLimit:_})){' +
  'if(!Q)return se.length>0?$ve(se,_??1/0):null;return n(ld,{text:';

const PATCHED_DETAIL_TAIL =
  'default:break}return ce};if(Eu({hideHeader:P,outputLineLimit:_})){' +
  'if(!Q)return n($ODDetailSteps,{input:l,toolUseId:$ODtid,progressUpdates:x,step:$ODstep,limit:_??1/0,empty:null});return n(ld,{text:';

const STOCK_DETAIL_TOOL =
  '{toolName:l.toolName,toolInput:l.toolInput,status:l.status,result:l.detailedContent||l.result,';

const INITIALIZING =
  'n(i,{color:s.text.muted,children:h().t("common:toolDisplay.task.initializingDetail")})';

const STOCK_DETAIL_OUTPUT = `children:!Q?se.length>0?$ve(se,Vve):${INITIALIZING}:`;

const PATCHED_DETAIL_OUTPUT =
  'children:!Q?n($ODDetailSteps,{input:l,toolUseId:$ODtid,progressUpdates:x,step:$ODstep,limit:Vve,' +
  `empty:${INITIALIZING}}):`;

export const subagentDetailStepsPatches: readonly Patch[] = [
  {
    name: 'subagent-detail-steps-component',
    find: STOCK_TASK_UPDATES,
    lookups: [STOCK_WINDOW],
    replace: `${DETAIL_STEPS}${STOCK_TASK_UPDATES}`,
  },
  {
    name: 'subagent-ui-detail-tool-use-id',
    find: STOCK_DETAIL_ARGS,
    replace: `${STOCK_DETAIL_ARGS}toolUseId:$ODtid,`,
  },
  {
    name: 'subagent-ui-detail-step',
    find: STOCK_DETAIL_HEAD,
    replace: PATCHED_DETAIL_HEAD,
  },
  {
    name: 'subagent-ui-detail-step-returns',
    find: STOCK_DETAIL_TAIL,
    lookups: [STOCK_DETAIL_ARGS],
    replace: PATCHED_DETAIL_TAIL,
  },
  {
    name: 'subagent-ui-detail-knows-tool-use',
    find: STOCK_DETAIL_TOOL,
    replace: STOCK_DETAIL_TOOL.replace(
      '{toolName:l.toolName,',
      '{toolUseId:l.toolName==="Task"?l.id:void 0,toolName:l.toolName,',
    ),
  },
  {
    name: 'subagent-ui-detail-live-steps',
    find: STOCK_DETAIL_OUTPUT,
    lookups: [STOCK_DETAIL_ARGS],
    replace: PATCHED_DETAIL_OUTPUT,
  },
];
