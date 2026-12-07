import type { Patch } from './patches.ts';

const APPEND =
  'globalThis.$ODofd??=process.env.OD_TRACE?require("fs").openSync(process.env.OD_TRACE,"a"):0,$ODofd&&require("fs").writeSync($ODofd,';

const PHASE_LOG = `${APPEND}\`\${process.pid}\\t\${T.phase}\\t\${T.join??""}\\t\${T.startMonoMs.toFixed(1)}\\t\${T.endMonoMs.toFixed(1)}\\n\`);`;

const BOUNDARY_LOG = `${APPEND}\`\${process.pid}\\t\${T.name}\\tboundary\\t\${T.monoMs.toFixed(1)}\\t\${T.monoMs.toFixed(1)}\\n\`);`;

export const tracePatches: readonly Patch[] = [
  {
    name: 'trace-phases',
    find: 'function $1u(T){if(T.endMonoMs===void 0)return;',
    replace: `function $1u(T){if(T.endMonoMs===void 0)return;${PHASE_LOG}`,
  },
  {
    name: 'trace-boundaries',
    find: 'function O1u(T){let R=ir().getRootSpanContext(),H=l1u(T);',
    replace: `function O1u(T){let R=ir().getRootSpanContext(),H=l1u(T);${BOUNDARY_LOG}`,
  },
];

const CHARGE =
  'function $ODoe($ODk,$ODf,$ODs){let $ODd=performance.now()-$ODs,$ODc=$ODos.pop();$ODot[$ODk]=($ODot[$ODk]||0)+($ODd-$ODc);if($ODos.length)$ODos[$ODos.length-1]+=$ODd;$ODon[$ODk]=$ODf}';

const DUMP = `process.env.OD_MODULES&&setTimeout(()=>require("fs").writeFileSync(process.env.OD_MODULES,$ODot.map(($ODv,$ODi)=>\`\${$ODv.toFixed(2)}\\t\${String($ODon[$ODi]??"").slice(0,140).replace(/[\\t\\n]/g," ")}\\n\`).join("")),0),`;

export const modulePatches: readonly Patch[] = [
  {
    name: 'module-timing-cjs',
    find: 'var yT=(T,R)=>()=>(R||T((R={exports:{}}).exports,R),R.exports);',
    replace: `var $ODoi=0,$ODos=[];globalThis.$ODot=[];globalThis.$ODon=[];${CHARGE}var yT=(T,R,$ODk=$ODoi++)=>()=>{if(!R){let $ODf=T,$ODs=performance.now();$ODos.push(0);try{T((R={exports:{}}).exports,R)}finally{$ODoe($ODk,$ODf,$ODs)}}return R.exports};`,
  },
  {
    name: 'module-timing-esm',
    find: 'var o=(T,R,H)=>()=>{if(T)try{R=T(T=0)}catch(E){H=[E]}if(H)throw H[0];return R};',
    replace:
      'var o=(T,R,H,$ODk=$ODoi++)=>()=>{if(T){let $ODf=T,$ODs=performance.now();$ODos.push(0);try{R=T(T=0)}catch(E){H=[E]}finally{$ODoe($ODk,$ODf,$ODs)}}if(H)throw H[0];return R};',
  },
  {
    name: 'module-timing-dump',
    find: 'if(!T||R)return;ClT("input_mounted")',
    replace: `if(!T||R)return;(${DUMP}ClT("input_mounted"))`,
  },
];
