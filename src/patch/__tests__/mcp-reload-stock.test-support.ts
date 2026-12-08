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
  y5e: () => {
    throw new Error('no clients are subscribed in this harness');
  },
};

export const STOCK_RELOAD_KEEPS =
  'function id(s,l,d,p){return Object.hasOwn(d,s)&&gV(l.config,d[s])&&l.identity===p[s]}';

export const STOCK_RELOAD_METHOD =
  'async reloadServers(n){let o=n?.onServerSettled,a=async(b)=>{if(!o)return;try{await o(b)}catch(I){this.logger?.error("onServerSettled callback threw",{error:I,name:b.serverName,phase:b.phase})}},c=new Set,d=new Set,u=new Set,f=new Set,y=new Map,g=Object.entries(this.servers).filter(([b,{config:I,identity:H}])=>{if(n?.force)return!0;if(b in this.systemMcpConfigs&&gV(I,this.systemMcpConfigs[b]))return f.add(b),!1;if(id(b,{config:I,identity:H},this.userMcpConfigs,this.userConnectionIdentities))return f.add(b),!1;return!0});this.teardownBoundMs=g.length>0?J_:0,this.logger?.info("Stopping stale MCP servers...",{count:g.length}),await Promise.all(g.map(async([b])=>{try{await this.removeServer(b),await a({phase:"stop",serverName:b,success:!0})}catch(I){this.logger?.error("Error stopping MCP server",{error:I,name:b}),c.add(b),u.add(b);let H=$r(I);y.set(b,H),await a({phase:"stop",serverName:b,success:!1,error:H})}}));let m=Object.entries({...this.systemMcpConfigs,...this.userMcpConfigs}).filter(([b])=>{let I=this.servers[b];return!I||!this.wants(b,I.config,I.identity)});this.logger?.info("Starting new MCP servers...",{count:m.length});let v=m.filter(([,b])=>b.type==="http"||b.type==="sse"),S=m.filter(([,b])=>b.type!=="http"&&b.type!=="sse"),E=new Set,_=0,O=async(b)=>{let I=this.configuredConfig(b);if(!I){E.add(b);return}if(this.serves(b)){f.add(b),await a({phase:"start",serverName:b,success:!0});return}_+=1;try{if(!await this.addServer(b,I,!0)){if(!this.serves(b)){E.add(b);return}f.add(b)}await a({phase:"start",serverName:b,success:!0})}catch(H){if(this.shutdownController.signal.aborted){E.add(b);return}this.logger?.warn("Error starting MCP server",{error:H,name:b,...na(I)}),c.add(b),d.add(b);let x=$r(H);y.set(b,x),await a({phase:"start",serverName:b,success:!1,error:x})}},A=(b)=>{let I=this.configuredConfig(b);return I?.type==="http"||I?.type==="sse"},k=[];for(let[b]of v)if(A(b))await O(b);else k.push(O(b));let L=[];for(let[b]of S)if(A(b))L.push(b);else k.push(O(b));await Promise.all(k);for(let b of L)await O(b);let F={stoppedServers:g.map(([b])=>b).filter((b)=>!c.has(b)),startedServers:m.map(([b])=>b).filter((b)=>!c.has(b)&&!E.has(b)&&!f.has(b)),erroredServers:Array.from(c),unchangedServers:Array.from(f),serverErrors:y,startAttempts:_,stopAttempts:g.length,startErrors:d.size,stopErrors:u.size};if(g.length===0&&m.length===0)return F;if(Object.keys(this.clientNotifiers).length===0)return F;try{let b=await this.listAllTools(),I=y5e(Object.entries(b).map(([x,{tools:q}])=>({serverName:x,toolNames:q.map((W)=>W.name)}))),H=Object.entries(b).flatMap(([x,{tools:q}])=>q.map((W)=>({...W,name:I.get(x).get(W.name)})));this.logger?.info("Sending toolsChange notification to all clients",{count:H.length,toolNames:H.map((x)=>x.name)}),await this.notifyAll({method:"toolsChange",params:{tools:H}})}catch(b){this.logger?.error("Failed to broadcast toolsChange notification",{error:b})}return F}';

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
