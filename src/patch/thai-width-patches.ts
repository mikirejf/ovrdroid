import type { Patch } from './patches.ts';

const HELPER_OPEN = String.raw`function w0(e,a){let o=0;if(e.length>1){for(let g of e.slice(1))if(g>="\uFF00"&&g<="\uFFEF")o+=YS(g.codePointAt(0),a)`;

const AM_VOWELS = String.raw`;else if(g==="\u0E33"||g==="\u0EB3")o+=1`;

const HELPER_CLOSE = '}return o}';

const SEGMENTER_AND_FILTERS = String.raw`var cy=new Intl.Segmenter,Ey=/^(?:\p{Default_Ignorable_Code_Point}|\p{Control}|\p{Format}|\p{Mark}|\p{Surrogate})+$/v,By=/^[\p{Default_Ignorable_Code_Point}\p{Control}\p{Format}\p{Mark}\p{Surrogate}]+/v,Iy=/^\p{RGI_Emoji}$/v;function Cy(e){return e.replace(By,"")}function Qy(e){return Ey.test(e)}`;

const WIDTH_HEAD =
  'function De(e,a={}){if(typeof e!=="string"||e.length===0)return 0;let{ambiguousIsNarrow:o=!0,countAnsiEscapeCodes:g=!1}=a';

const CACHED_WIDTH_HEAD = `${WIDTH_HEAD};if(XI(e))`;

const STRIPPING_WIDTH_HEAD = `${WIDTH_HEAD},c=e;if(!g)c=Gs(c);if(c.length===0)return 0;let B=0,`;

const AFTER_GUARDED_RETURN = 'return e;return e.replace(sy,"")}';

const AFTER_TEMPLATE_RETURN = ');return e.replace(f0,"")}';

function amVowelsCounted(name: string, before: string, head: string): Patch {
  return {
    name,
    find: `${before}${HELPER_OPEN}${HELPER_CLOSE}${head}`,
    replace: `${before}${HELPER_OPEN}${AM_VOWELS}${HELPER_CLOSE}${head}`,
  };
}

const SLICE_WIDTH_OF_CLUSTER =
  'function _C(e){let a=0;for(let o of e){let g=o.codePointAt(0);if(pu(g))return 2;if(Yp(g))a++}if(a>=1)return 2;if(kp(e))return 2;return 1}';

const SLICE_WIDTH_WITH_AM_VOWELS = String.raw`function _C(e){let a=0;for(let o of e){let g=o.codePointAt(0);if(pu(g))return 2;if(Yp(g))a++}if(a>=1)return 2;if(kp(e))return 2;let $ODam=1;for(let $ODc of e.slice(1))if($ODc==="\u0E33"||$ODc==="\u0EB3")$ODam++;return $ODam}`;

const TEXT_WIDTH_OF_CLUSTER = String.raw`function w(e){if(v.test(e))return 0;if(T.test(e))return 2;let t=e.replace(R,""),n=YS(t.codePointAt(0));for(let i of e.slice(1))if(i>="\uFF00"&&i<="\uFFEF")n+=YS(i.codePointAt(0))`;

const TEXT_WIDTH_WITH_AM_VOWELS = String.raw`${TEXT_WIDTH_OF_CLUSTER};else if(i==="\u0E33"||i==="\u0EB3")n+=1`;

export const thaiWidthPatches: readonly Patch[] = [
  amVowelsCounted('thai-am-width-ink', '', CACHED_WIDTH_HEAD),
  amVowelsCounted(
    'thai-am-width-truncate',
    `${AFTER_GUARDED_RETURN}${SEGMENTER_AND_FILTERS}`,
    STRIPPING_WIDTH_HEAD,
  ),
  amVowelsCounted(
    'thai-am-width-mcp-list',
    `${AFTER_TEMPLATE_RETURN}${SEGMENTER_AND_FILTERS}`,
    STRIPPING_WIDTH_HEAD,
  ),
  {
    name: 'thai-am-width-slice',
    find: SLICE_WIDTH_OF_CLUSTER,
    replace: SLICE_WIDTH_WITH_AM_VOWELS,
  },
  {
    name: 'thai-am-width-text-module',
    find: `${TEXT_WIDTH_OF_CLUSTER};return n}`,
    replace: `${TEXT_WIDTH_WITH_AM_VOWELS};return n}`,
  },
];
