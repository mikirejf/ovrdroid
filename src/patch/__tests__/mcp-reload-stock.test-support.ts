import { isDeepStrictEqual } from 'node:util';

import { STOCK_HUB_HEADER, STOCK_HUB_METHODS } from '../mcp-hub-stock.ts';
import type { Hub, HubOptions, ServerRecord } from './mcp-hub-types.test-support.ts';

export type Identities = Record<string, string>;

export interface ReloadReport {
  stoppedServers: string[];
  startedServers: string[];
  unchangedServers: string[];
}

export type WorldHub = Omit<Hub, 'servers'> & {
  servers: Record<string, ServerRecord & { identity?: string }>;
  userConnectionIdentities: Identities;
  reloadServers: () => Promise<ReloadReport>;
};

export type WorldHubOptions = HubOptions & { userConnectionIdentities?: Identities };

export const RELOAD_STAND = {
  gV: isDeepStrictEqual,
  J_: 7000,
  $r: String,
  na: () => ({}),
  y5e: () => {
    throw new Error('no clients are subscribed in this harness');
  },
};

export const STOCK_RELOAD_KEEPS =
  'function id(s,l,d,p){return Object.hasOwn(d,s)&&gV(l.config,d[s])&&l.identity===p[s]}';

export const STOCK_RELOAD_METHOD =
  'async reloadServers(s){let l=s?.onServerSettled,d=async(N)=>{if(!l)return;try{await l(N)}catch(ce){this.logger?.error("onServerSettled callback threw",{error:ce,name:N.serverName,phase:N.phase})}},p=new Set,g=new Set,C=new Set,E=new Set,k=new Map,L=Object.entries(this.servers).filter(([N,{config:ce,identity:oe}])=>{if(s?.force)return!0;if(N in this.systemMcpConfigs&&gV(ce,this.systemMcpConfigs[N]))return E.add(N),!1;if(id(N,{config:ce,identity:oe},this.userMcpConfigs,this.userConnectionIdentities))return E.add(N),!1;return!0});this.teardownBoundMs=L.length>0?J_:0,this.logger?.info("Stopping stale MCP servers...",{count:L.length}),await Promise.all(L.map(async([N])=>{try{await this.removeServer(N),await d({phase:"stop",serverName:N,success:!0})}catch(ce){this.logger?.error("Error stopping MCP server",{error:ce,name:N}),p.add(N),C.add(N);let oe=$r(ce);k.set(N,oe),await d({phase:"stop",serverName:N,success:!1,error:oe})}}));let M=Object.entries({...this.systemMcpConfigs,...this.userMcpConfigs}).filter(([N])=>!(N in this.servers));this.logger?.info("Starting new MCP servers...",{count:M.length});let B=new Set(M.map(([N])=>N));for(let N of[...this.seeds.keys()])if(!B.has(N))this.dropSeed(N,new i("Server configuration not found",{name:N}));let W=M.filter(([,N])=>N.type==="http"||N.type==="sse"),z=M.filter(([,N])=>N.type!=="http"&&N.type!=="sse"),Q=new Set,ne=async(N,ce)=>{try{await this.addServer(N,ce),await d({phase:"start",serverName:N,success:!0})}catch(oe){if(this.shutdownController.signal.aborted){Q.add(N);return}this.logger?.warn("Error starting MCP server",{error:oe,name:N,...na(ce)}),p.add(N),g.add(N);let fe=$r(oe);k.set(N,fe),await d({phase:"start",serverName:N,success:!1,error:fe})}};for(let[N,ce]of W)await ne(N,ce);await Promise.all(z.map(([N,ce])=>ne(N,ce)));let ie={stoppedServers:L.map(([N])=>N).filter((N)=>!p.has(N)),startedServers:M.map(([N])=>N).filter((N)=>!p.has(N)&&!Q.has(N)),erroredServers:Array.from(p),unchangedServers:Array.from(E),serverErrors:k,startAttempts:M.length,stopAttempts:L.length,startErrors:g.size,stopErrors:C.size};if(L.length===0&&M.length===0)return ie;if(Object.keys(this.clientNotifiers).length===0)return ie;try{let N=await this.listAllTools(),ce=y5e(Object.entries(N).map(([fe,{tools:we}])=>({serverName:fe,toolNames:we.map((Ae)=>Ae.name)}))),oe=Object.entries(N).flatMap(([fe,{tools:we}])=>we.map((Ae)=>({...Ae,name:ce.get(fe).get(Ae.name)})));this.logger?.info("Sending toolsChange notification to all clients",{count:oe.length,toolNames:oe.map((fe)=>fe.name)}),await this.notifyAll({method:"toolsChange",params:{tools:oe}})}catch(N){this.logger?.error("Failed to broadcast toolsChange notification",{error:N})}return ie}';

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
