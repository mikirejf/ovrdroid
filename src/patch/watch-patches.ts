import type { Patch } from './patches.ts';

export const WATCH_VARIABLE = 'OD_WATCH';

const OPEN =
  `globalThis.__owd??=(($ODfs)=>{let $ODfd=process.env.${WATCH_VARIABLE}?$ODfs.openSync(process.env.${WATCH_VARIABLE},"a"):0;` +
  'return($ODrow)=>{if($ODfd)$ODfs.writeSync($ODfd,performance.now().toFixed(0)+"\\t"+$ODrow+"\\n")}})(require("fs"));';

export const watchPatches: readonly Patch[] = [
  {
    name: 'watch-fsevent',
    find: 'onMemberEvent:(s,l)=>{if(l===null||this.isRelevantChange(l)||this.isRelevantRootEntry(l)||$r(s,this.folderPath,l))this.scheduleChange(s==="rename")}',
    replace:
      `onMemberEvent:(s,l)=>{${OPEN}` +
      'let $ODrelevant=l===null||this.isRelevantChange(l)||this.isRelevantRootEntry(l)||$r(s,this.folderPath,l);' +
      '__owd("fsevent\\t"+($ODrelevant?"relevant":"ignored")+"\\t"+(l??"(unknown)"));' +
      'if($ODrelevant)this.scheduleChange(s==="rename")}',
  },
  {
    name: 'watch-settings-schedule',
    find: 'if(!this.links)return;if(t)this.links.refreshLinks();if(this.debounceTimer)clearTimeout(this.debounceTimer);',
    replace:
      `if(!this.links)return;${OPEN}__owd("schedule\\tsettings\\t"+this.folderPath);` +
      'if(t)this.links.refreshLinks();if(this.debounceTimer)clearTimeout(this.debounceTimer);',
  },
  {
    name: 'watch-tree-schedule',
    find: 'let{root:o,collect:s,isRelevant:l,onChange:d}=t,u=null,g,p=(w)=>{if(w)g.refreshLinks();if(u)clearTimeout(u);',
    replace:
      'let{root:o,collect:s,isRelevant:l,onChange:d}=t,u=null,g,' +
      `p=(w)=>{${OPEN}__owd("schedule\\ttree\\t"+o);` +
      'if(w)g.refreshLinks();if(u)clearTimeout(u);',
  },
  {
    name: 'watch-catalog-status',
    find: 'if(t.snapshot.status===a.status&&t.snapshot.skillsCount===a.skillsCount&&m(t.snapshot.commands,a.commands))return!1;',
    replace:
      `${OPEN}if(t.snapshot.status!==a.status)__owd("status\\t"+t.snapshot.status+"->"+a.status+"\\t"+t.snapshot.commands.length+" commands");` +
      'if(t.snapshot.status===a.status&&t.snapshot.skillsCount===a.skillsCount&&m(t.snapshot.commands,a.commands))return!1;',
  },
  {
    name: 'watch-catalog-write',
    find: 'try{await C.mkdir(y,{recursive:!0});let G=(await Promise.allSettled([C.writeFile(h,s,{encoding:"utf8",mode:384,flag:"wx"}),',
    lookups: ['let a=VSe(t),o=XSe(t),'],
    replace:
      `try{${OPEN}__owd("cache-write\\t"+a);` +
      'await C.mkdir(y,{recursive:!0});let G=(await Promise.allSettled([C.writeFile(h,s,{encoding:"utf8",mode:384,flag:"wx"}),',
  },
];
