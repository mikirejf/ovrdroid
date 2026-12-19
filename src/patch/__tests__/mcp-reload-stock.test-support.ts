import { isDeepStrictEqual } from 'node:util';

import { STOCK_HUB_HEADER, STOCK_HUB_METHODS } from '../mcp-hub-stock.ts';
import type { Configs, Hub, HubOptions, ServerRecord } from './mcp-hub-types.test-support.ts';

export type Identities = Record<string, string>;

export interface ReloadReport {
  stoppedServers: string[];
  startedServers: string[];
  unchangedServers: string[];
}

export type WorldHub = Omit<Hub, 'servers'> & {
  servers: Record<string, ServerRecord & { identity?: string }>;
  userMcpConfigs: Configs;
  userConnectionIdentities: Identities;
  reloadServers: () => Promise<ReloadReport>;
};

export type WorldHubOptions = HubOptions & { userConnectionIdentities?: Identities };

export const RELOAD_STAND = {
  gV: isDeepStrictEqual,
  J_: 7000,
  $r: String,
  na: () => ({}),
  xS: () => 'direct',
  ux: (name: string) => new Error(`no route reaches ${name}`),
  lU: 'access mode unsupported',
  w2e: 'transport unsupported',
};

export const STOCK_RELOAD_KEEPS =
  'function id(s,l,d,p){return Object.hasOwn(d,s)&&gV(l.config,d[s])&&l.identity===p[s]}';

export const STOCK_RELOAD_METHOD =
  'async reloadServers(n){let s=n?.onServerSettled,i=async(w)=>{if(!s)return;try{await s(w)}catch(k){this.logger?.error("onServerSettled callback threw",{error:k,name:w.serverName,phase:w.phase})}},l=new Set,d=new Set,u=new Set,h=new Set,S=new Map,C=Object.entries(this.servers).filter(([w,k])=>{if(n?.force)return!0;if(this.keepsRunningConnection(w,k))return h.add(w),!1;return!0});this.teardownBoundMs=C.length>0?J_:0,this.logger?.info("Stopping stale MCP servers...",{count:C.length}),await Promise.all(C.map(async([w])=>{try{await this.removeServer(w),await i({phase:"stop",serverName:w,success:!0})}catch(k){this.logger?.error("Error stopping MCP server",{error:k,name:w}),l.add(w),u.add(w);let F=$r(k);S.set(w,F),await i({phase:"stop",serverName:w,success:!1,error:F})}}));let g=Object.entries({...this.systemMcpConfigs,...this.userMcpConfigs}).filter(([w])=>{let k=this.servers[w];return!k||!this.wants(w,k.config,k.identity)});n?.onStopped?.(g.map(([w])=>w)),this.logger?.info("Starting new MCP servers...",{count:g.length});let b=g.filter(([,w])=>w.type==="http"||w.type==="sse"),v=g.filter(([,w])=>w.type!=="http"&&w.type!=="sse"),M=new Set,R=0,E=async(w)=>{try{let k=this.configuredConfig(w);if(!k){M.add(w);return}if(this.serves(w)){h.add(w),await i({phase:"start",serverName:w,success:!0});return}R+=1;try{if(!await this.addServer(w,k,!0)){if(!this.serves(w)){M.add(w);return}h.add(w)}await i({phase:"start",serverName:w,success:!0})}catch(F){if(this.shutdownController.signal.aborted){M.add(w);return}this.logger?.warn("Error starting MCP server",{error:F,name:w,...na(k)}),l.add(w),d.add(w);let _=$r(F);S.set(w,_),await i({phase:"start",serverName:w,success:!1,error:_})}}finally{n?.onStartEnded?.(w)}},T=(w)=>{let k=this.configuredConfig(w);return k?.type==="http"||k?.type==="sse"},P=[];for(let[w]of b)if(T(w))await E(w);else P.push(E(w));let x=[];for(let[w]of v)if(T(w))x.push(w);else P.push(E(w));await Promise.all(P);for(let w of x)await E(w);return{stoppedServers:C.map(([w])=>w).filter((w)=>!l.has(w)),startedServers:g.map(([w])=>w).filter((w)=>!l.has(w)&&!M.has(w)&&!h.has(w)),erroredServers:Array.from(l),unchangedServers:Array.from(h),serverErrors:S,startAttempts:R,stopAttempts:C.length,startErrors:d.size,stopErrors:u.size}}';

const REMOVE_ANCHOR = 'async removeServer(';

function withStockReload(hubModule: string): string {
  if (hubModule.split(REMOVE_ANCHOR).length !== 2) {
    throw new Error('the hub fixture needs exactly one removeServer');
  }
  return `${STOCK_RELOAD_KEEPS}${hubModule.replace(REMOVE_ANCHOR, `${STOCK_RELOAD_METHOD}${REMOVE_ANCHOR}`)}`;
}

export const STOCK_RELOAD_HUB_MODULE = withStockReload(
  `${STOCK_HUB_HEADER}${Object.values(STOCK_HUB_METHODS).join('')}}`,
);
