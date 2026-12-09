import type { Patch } from './patches.ts';

export const TRANSCRIPTS_GLOBAL = '__odTranscripts';

export const ALWAYS_APPLY =
  String.raw`function $ODalways($ODtext){let $ODs=$ODtext.replace(/^\uFEFF/,""),$ODm=/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec($ODs);` +
  String.raw`if(!$ODm||!/^alwaysApply:[ \t]*true[ \t]*(?:#.*)?$/m.test($ODm[1]))return;return $ODs.slice($ODm[0].length).trim()||void 0}`;

export const RULES_LOADER =
  'async function $ODrules($ODstart){let $ODhome=K.resolve(Q.homedir()),$ODpersonal=$ODstart===void 0,' +
  '$ODroot=$ODpersonal?$ODhome:K.resolve(En($ODstart)||$ODstart),$ODfound=[];' +
  'if(!$ODpersonal&&$ODroot===$ODhome)return $ODfound;' +
  'let $ODdir=K.join($ODroot,".cursor","rules"),$ODnames;' +
  'try{$ODnames=(await tt.promises.readdir($ODdir)).filter(($ODname)=>$ODname.endsWith(".mdc")).sort()}catch{return $ODfound}' +
  'for(let $ODname of $ODnames){try{let $ODfile=K.join($ODdir,$ODname),$ODbody=$ODalways(await tt.promises.readFile($ODfile,"utf8"));' +
  'if($ODbody)$ODfound.push({filePath:$ODfile,fileName:$ODname,content:$ODbody,isPersonal:$ODpersonal,odCmd:$ODpersonal?"~/.cursor/rules/"+$ODname:void 0})}catch{}}' +
  'return $ODfound}';

export const TRANSCRIPTS_LINE =
  `(()=>{try{let $ODdir=l&&globalThis.${TRANSCRIPTS_GLOBAL}?.(l);` +
  'return $ODdir?"Agent transcripts for this project: "+$ODdir+"/ (one <session-id>.jsonl per session)":""}catch{return""}})()';

const PR_URL = 'g=kt(),m=i?.find((R)=>R.name===kg)?.metadata?.prUrl';

const PERSONAL_GUIDELINES =
  '"coding_guidelines","Personal guidelines truncated due to size limit").blocks';

export const contextRulesPatches: readonly Patch[] = [
  {
    name: 'cursor-rules-join-agents-md',
    find: 'async function Ge(e){let{guidelines:t,skipped:i,complete:n}=await Hve({startPath:e,surface:"project"}),{blocks:s,includedFilePaths:a}=H(t,"coding_guidelines","Guidelines truncated due to size limit");',
    lookups: [
      'import tt from"fs";import Q from"os"',
      'import K from"path";import*as w from"fs"',
      'findSessionGitRoot(){let o=En(this.cwd);',
    ],
    replace: `${ALWAYS_APPLY}${RULES_LOADER}async function Ge(e){let{guidelines:t,skipped:i,complete:n}=await Hve({startPath:e,surface:"project"}),{blocks:s,includedFilePaths:a}=H([...t,...await $ODrules(e)],"coding_guidelines","Guidelines truncated due to size limit");`,
  },
  {
    name: 'cursor-rules-show-home-path',
    find: 'function z(e){if(!e.isPersonal)return e.filePath;return',
    replace: 'function z(e){if(e.odCmd)return e.odCmd;if(!e.isPersonal)return e.filePath;return',
  },
  {
    name: 'cursor-rules-count-as-personal',
    find: `return[...N(t.guidelines,${PERSONAL_GUIDELINES}`,
    replace: `return[...N([...t.guidelines,...await $ODrules()],${PERSONAL_GUIDELINES}`,
  },
  {
    name: 'transcripts-line-in-system-info',
    find: `l=Re(e),h=l?f4t(l):"",${PR_URL}`,
    replace: `l=Re(e),h=[l?f4t(l):"",${TRANSCRIPTS_LINE}].filter(Boolean).join("\\n"),${PR_URL}`,
  },
  {
    name: 'transcripts-folder-lookup',
    find: 'constructor(){this.sessionsDir=sn.join(L(),w(),"sessions"),this.ensureSessionsDirectory(),',
    replace: `constructor(){this.sessionsDir=sn.join(L(),w(),"sessions"),globalThis.${TRANSCRIPTS_GLOBAL}=($ODcwd)=>this.getSessionsDirectory($ODcwd),this.ensureSessionsDirectory(),`,
  },
];
