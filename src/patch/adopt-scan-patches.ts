import type { Patch } from './patches.ts';

const MINTED_KEY = '$ODminted';

const SEED = '$ODseedSessionPath';

const PATH_CACHE =
  'var P=new Map,de=4096;function fe(r,t){if(P.size>=de){let s=P.keys().next().value;if(s!==void 0)P.delete(s)}P.set(r,t)}';

const TRANSCRIPT_WRITTEN =
  ')});let rt=sC(Bt);if(En.addToCounter("droid.session.count",1,{"session.id":u}),';

export const adoptScanPatches: readonly Patch[] = [
  {
    name: 'minted-session-skips-adopt-scan-mark',
    find: 'createNewSession(t){let s=be();return this.createSessionWithId({sessionId:s,',
    replace: `createNewSession(t){let s=be();return this.createSessionWithId({${MINTED_KEY}:!0,sessionId:s,`,
  },
  {
    name: 'minted-session-skips-adopt-scan',
    find: 'Ir=await this.findTranscriptToAdopt({sessionId:u,cwd:W,searchFrom:U(),importsHistory:Boolean(St)}),{orgPolicyAsk:wr}=t;',
    replace: `Ir=t.${MINTED_KEY}?null:await this.findTranscriptToAdopt({sessionId:u,cwd:W,searchFrom:U(),importsHistory:Boolean(St)}),{orgPolicyAsk:wr}=t;`,
  },
  {
    name: 'session-path-lookup-seedable',
    find: PATH_CACHE,
    lookups: ['import S from"path";'],
    replace:
      `${PATH_CACHE}globalThis.${SEED}=($ODid,$ODpath)=>{let $ODdir=S.dirname($ODpath);` +
      `if(S.basename($ODdir).startsWith("-"))fe(\`\${S.resolve(S.dirname($ODdir))}\\x00\${$ODid}\`,$ODpath)};`,
  },
  {
    name: 'new-transcript-seeds-session-path-lookup',
    find: TRANSCRIPT_WRITTEN,
    replace: `)});let rt=sC(Bt);globalThis.${SEED}(u,Bt);if(En.addToCounter("droid.session.count",1,{"session.id":u}),`,
  },
];
