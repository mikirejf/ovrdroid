import type { Patch } from './patches.ts';

export const todoRenderPatches: readonly Patch[] = [
  {
    name: 'todo-panel-memo',
    find: 'function zI({todos:g,width:k,maxVisibleRows:A,viewAllShortcut:O=!0}){',
    lookups: ['var sG=Qc(({groupedMessages:'],
    replace: 'zI=Qc(zI);function zI({todos:g,width:k,maxVisibleRows:A,viewAllShortcut:O=!0}){',
  },
];
