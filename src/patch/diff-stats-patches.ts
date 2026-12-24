import type { Patch } from './patches.ts';

const DIFF_STATS_METHOD =
  'async $ODstats($ODcwd){' +
  'let $ODhead=await f($ODcwd,"git",["symbolic-ref","--short","refs/remotes/origin/HEAD"]),$ODbase="HEAD";' +
  'if($ODhead.ok&&$ODhead.stdout){' +
  'let $ODfork=await f($ODcwd,"git",["merge-base",$ODhead.stdout,"HEAD"]);' +
  '$ODbase=$ODfork.ok&&$ODfork.stdout?$ODfork.stdout:$ODhead.stdout}' +
  'let $ODformat=vn()?void 0:await f($ODcwd,"git",["rev-parse","--show-object-format"]),' +
  '$ODattr=$ODformat?["--attr-source="+kTe(Object.values(OXe).find(($ODk)=>$ODformat.ok&&$ODk===$ODformat.stdout))]:[],' +
  '$ODdiff=await f($ODcwd,"git",[...$ODattr,"diff","--shortstat",$ODbase,"--"]);' +
  'if(!$ODdiff.ok)return{};' +
  'let $ODadd=$ODdiff.stdout.match("([0-9]+) insertion"),$ODdel=$ODdiff.stdout.match("([0-9]+) deletion");' +
  'return{additions:$ODadd?+$ODadd[1]:0,deletions:$ODdel?+$ODdel[1]:0}}';

const PUBLISH_WITH_STATS_METHOD =
  'async $ODpublishWithStats($ODstate,$ODcwd){' +
  'let $ODrun=this.pendingDetection;' +
  'if($ODstate.status!=="found"){' +
  'let $ODcounts=await this.$ODstats($ODcwd);' +
  'if(this.pendingDetection!==$ODrun)return this.state;' +
  '$ODstate={...$ODstate,...$ODcounts}}' +
  'return this.publish($ODstate,$ODcwd)}';

const NO_PR_STATS =
  '[rt("+"+f.additions,{color:a.gitAdditions,bold:!0}),rt(" "),rt("-"+f.deletions,{color:a.gitDeletions,bold:!0})]';

export const diffStatsPatches: readonly Patch[] = [
  {
    name: 'diff-stats-without-pr',
    find: 'return this.lookupFailing=!0,this.publish(this.takeStaleFound(t)??{status:"error"},t);case"absent":return this.lookupFailing=!1,this.lastFound=null,this.publish({status:"not-found"},t);default:return re(s)}}takeStaleFound(',
    lookups: [
      `u=vn()?void 0:await f(n,"git",["rev-parse","--show-object-format"]),h=u&&[\`--attr-source=\${kTe(Object.values(OXe).find((b)=>u.ok&&b===u.stdout))}\`]`,
    ],
    replace:
      'return this.lookupFailing=!0,this.$ODpublishWithStats(this.takeStaleFound(t)??{status:"error"},t);' +
      'case"absent":return this.lookupFailing=!1,this.lastFound=null,this.$ODpublishWithStats({status:"not-found"},t);' +
      `default:return re(s)}}${PUBLISH_WITH_STATS_METHOD}${DIFF_STATS_METHOD}takeStaleFound(`,
  },
  {
    name: 'diff-stats-reach-footer',
    find: '{state:Rj,chrome:{chatDraftEmpty:',
    lookups: ['prState:Nt,lastTokenUsage:'],
    replace:
      '{state:Rj.pullRequest||Rj.machine.kind==="remote"||Nt.additions===void 0?Rj:{...Rj,pullRequest:{changes:Nt}},chrome:{chatDraftEmpty:',
  },
  {
    name: 'diff-stats-footer-without-pr',
    find: 'let C=rt(l.label,{color:a.toolName,bold:!0}),{changes:f}=l;',
    replace: `let{changes:f}=l;if(!l.url)return ${NO_PR_STATS};let C=rt(l.label,{color:a.toolName,bold:!0});`,
  },
];
