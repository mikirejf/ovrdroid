export const ZOD_BOUND_METHODS: readonly string[] = [
  'parse',
  'safeParse',
  'parseAsync',
  'safeParseAsync',
  'spa',
  'refine',
  'refinement',
  'superRefine',
  'optional',
  'nullable',
  'nullish',
  'array',
  'promise',
  'or',
  'and',
  'transform',
  'brand',
  'default',
  'catch',
  'describe',
  'pipe',
  'readonly',
  'isNullable',
  'isOptional',
];

const LAZY_NAMES = JSON.stringify(ZOD_BOUND_METHODS.filter((name) => name !== 'spa'));

export const STOCK_ZOD_BINDING_BODY =
  'function ie(r,s,n){Object.defineProperty(r,s,{value:n,configurable:!0,writable:!0,enumerable:!0})}' +
  'function he(r,s,n){let c=new WeakMap;function i(){if(this==null||this._def==null)return n;let o=c.get(this);if(!o)o=n.bind(this),c.set(this,o);return o}' +
  'return Object.defineProperty(r,s,{configurable:!0,get:i,set(o){if(this===L&&typeof o==="function"){n=o;return}if(ie(this,s,o),s==="safeParseAsync"&&this._def!=null)i.call(this)}}),i}' +
  'function pe(r,s){Object.defineProperty(r,"spa",{configurable:!0,get:s,set(n){ie(this,"spa",n)}})}' +
  'var me=ke.map((r)=>({name:r,get:he(L,r,L[r])})),G=me.find(({name:r})=>r==="safeParseAsync").get;pe(L,G);' +
  'function we(r){let s=Object.getPrototypeOf(r),n=G;for(let{name:c,get:i}of me)if(Object.prototype.__lookupGetter__.call(s,c)!==i){let o=he(r,c,r[c]);if(c==="safeParseAsync")n=o}' +
  'if(n!==G||Object.prototype.__lookupGetter__.call(s,"spa")!==G)pe(r,n)}';

export const STOCK_ZOD_BINDING = `var ke=${LAZY_NAMES},L=v.prototype;${STOCK_ZOD_BINDING_BODY}`;
