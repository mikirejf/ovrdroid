import { HEAP_ANCHOR } from './heap-patches.ts';
import type { Patch } from './patches.ts';

export const TIMER_VARIABLE = 'OD_TIMERS';

const WRAP = `${HEAP_ANCHOR}
globalThis.$ODtimers??=(($ODfs)=>{
let $ODfd=process.env.${TIMER_VARIABLE}?$ODfs.openSync(process.env.${TIMER_VARIABLE},"a"):0;
let $ODsite=($ODfunction)=>{try{return String($ODfunction).slice(0,120).replace(/[\\t\\n]/g," ")}catch{return"?"}};
let $ODlog=($ODrow)=>{if($ODfd)$ODfs.writeSync($ODfd,performance.now().toFixed(0)+"\\t"+process.pid+"\\t"+$ODrow+"\\n")};
let $ODwrap=(kind,original)=>function($ODfn,$ODms,...rest){
let where=$ODsite($ODfn);
let seen=typeof $ODfn==="function"?function(...args){$ODlog("fire\\t"+kind+"\\t"+$ODms+"\\t"+where);return $ODfn.apply(this,args)}:$ODfn;
$ODlog("arm\\t"+kind+"\\t"+$ODms+"\\t"+where);
return original.call(this,seen,$ODms,...rest)};
globalThis.setInterval=$ODwrap("interval",globalThis.setInterval);
globalThis.setTimeout=$ODwrap("timeout",globalThis.setTimeout);
return $ODlog})(require("fs"));
`;

export const timerPatches: readonly Patch[] = [
  {
    name: 'timer-census',
    find: HEAP_ANCHOR,
    replace: WRAP,
  },
];
