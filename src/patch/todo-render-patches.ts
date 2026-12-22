import type { Patch } from './patches.ts';

export const todoRenderPatches: readonly Patch[] = [
  {
    name: 'todo-panel-memo',
    find: 'function cA({todos:l,width:p,fold:S,maxVisibleRows:x}){',
    lookups: ['var qz=La(qa);qz.displayName="CursorLine";'],
    replace: 'cA=La(cA);function cA({todos:l,width:p,fold:S,maxVisibleRows:x}){',
  },
];
