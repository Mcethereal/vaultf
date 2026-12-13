/**
 * What an agent sees of the hub, and the one door through which it calls an
 * upstream tool. Every call is checked against the owner's allow-list and
 * written to the audit log (tool name, outcome and duration; never the
 * arguments or the result).
 */
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { writeAudit } from '../server/audit.js';
import { redactText } from '../shared/redact.js';
import { cachedTools, findServerByName, hubRev, listAccess, listServers, mayUse, namespaced, splitName } from './store.js';
import { callUpstream, discoverTools, scrubFor, upstreamStatus } from './manager.js';
import { ALL_TOOLS, HubError } from './types.js';
import type { HubServer, HubToolInfo } from './types.js';

export interface AgentHubTool {
  /** Namespaced name to call: <server>__<tool>. */
  name: string;
  server: string;
  tool: string;
  title?: string;
  description: string;
  input_schema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export interface AgentHubServer {
  name: string;
  description?: string;
  state: string;
  tools: number;
  error?: string;
}

function hubEnabled(): boolean {
  return process.env['HUB_ENABLED'] !== 'false';
}
export { hubEnabled as isHubEnabled };

/** Servers this agent has any access to. */
function serversFor(agentId: string): HubServer[] {
  const granted = new Set(listAccess().filter((a) => a.agent_id === agentId).map((a) => a.server_id));
  return listServers().filter((s) => s.enabled && granted.has(s.id));
}

async function toolsOf(server: HubServer, discover: boolean): Promise<{ tools: HubToolInfo[]; error?: string }> {
  // The cache is refreshed whenever the upstream reports its tools
  const cached = cachedTools(server.id);
  if (cached) return { tools: cached };
  if (!discover) return { tools: [] };
  try {
    return { tools: await discoverTools(server.id) };
  } catch (e) {
    return { tools: [], error: e instanceof HubError ? e.message : 'Could not start the server' };
  }
}

export function describeTool(server: string, t: HubToolInfo): string {
  // Upstream descriptions are text from another program: label where they come from
  return `[${server} via VaultF hub] ${t.description ?? t.title ?? t.name}`.slice(0, 4000);
}

export async function listAgentTools(agentId: string, opts: { server?: string; discover?: boolean } = {}): Promise<{
  rev: string; servers: AgentHubServer[]; tools: AgentHubTool[];
}> {
  const servers: AgentHubServer[] = [];
  const tools: AgentHubTool[] = [];
  if (!hubEnabled()) return { rev: hubRev(), servers, tools };
  for (const s of serversFor(agentId)) {
    if (opts.server && s.name !== opts.server) continue;
    const { tools: list, error } = await toolsOf(s, opts.discover ?? true);
    const allowed = list.filter((t) => mayUse(agentId, s, t.name));
    const st = upstreamStatus(s.id);
    servers.push({
      name: s.name,
      ...(s.config.description ? { description: s.config.description } : {}),
      state: st.state, tools: allowed.length,
      ...(error ?? st.last_error ? { error: error ?? st.last_error ?? '' } : {}),
    });
    for (const t of allowed) {
      tools.push({
        name: namespaced(s.name, t.name),
        server: s.name,
        tool: t.name,
        ...(t.title ? { title: t.title } : {}),
        description: describeTool(s.name, t),
        input_schema: t.inputSchema,
        ...(t.annotations ? { annotations: t.annotations } : {}),
      });
    }
  }
  return { rev: hubRev(), servers, tools };
}

/** Finds the server and the upstream tool name behind "<server>__<tool>". */
function resolve(full: string): { server: HubServer; tool: string } {
  const parts = splitName(full);
  if (!parts) throw new HubError(`"${full}" is not a hub tool name. Hub tools are named <server>__<tool>; see vaultf_hub_tools.`);
  const server = findServerByName(parts.server);
  if (!server) throw new HubError(`No hub server named "${parts.server}"`);
  // Names with characters MCP does not allow were renamed: map back
  const known = cachedTools(server.id) ?? [];
  const match = known.find((t) => namespaced(server.name, t.name) === full);
  return { server, tool: match?.name ?? parts.tool };
}

export interface CallCtx { agent_id: string; agent_name: string; ip: string }

export async function callHubTool(ctx: CallCtx, full: string, args: Record<string, unknown>): Promise<CallToolResult> {
  if (!hubEnabled()) throw new HubError('The MCP hub is turned off (HUB_ENABLED=false)');
  let target: { server: HubServer; tool: string };
  try {
    target = resolve(full);
  } catch (e) {
    await writeAudit({ profile_id: null, item_id: null, item_label: `hub: ${full.slice(0, 120)} (unknown)`, action: 'hub_denied', caller: ctx.agent_name, ip: ctx.ip });
    throw e;
  }
  const { server, tool } = target;
  if (!mayUse(ctx.agent_id, server, tool)) {
    await writeAudit({ profile_id: null, item_id: server.id, item_label: `hub: ${namespaced(server.name, tool)} (not allowed)`, action: 'hub_denied', caller: ctx.agent_name, ip: ctx.ip });
    const granted = listAccess(server.id).some((a) => a.agent_id === ctx.agent_id);
    throw new HubError(granted
      ? `You may not use ${server.name}'s "${tool}" tool. The owner can allow it under MCP hub in VaultF.`
      : `You have no access to the "${server.name}" hub server. The owner can allow it under MCP hub in VaultF.`);
  }
  const started = Date.now();
  try {
    const result = await callUpstream(server.id, tool, args);
    await writeAudit({
      profile_id: null, item_id: server.id,
      item_label: `hub: ${namespaced(server.name, tool)} (${result.isError ? 'tool error' : 'ok'}, ${Date.now() - started} ms)`,
      action: 'hub_call', caller: ctx.agent_name, ip: ctx.ip,
    });
    return result;
  } catch (e) {
    const msg = scrubFor(server.id, e instanceof Error ? e.message : String(e));
    await writeAudit({
      profile_id: null, item_id: server.id,
      item_label: `hub: ${namespaced(server.name, tool)} (failed, ${Date.now() - started} ms)`,
      action: 'hub_call', caller: ctx.agent_name, ip: ctx.ip,
    });
    throw new HubError(redactText(msg));
  }
}

/** Agents that may use anything on this server, for the UI. */
export function accessSummary(serverId: string): Array<{ agent_id: string; tools: string[]; all: boolean }> {
  return listAccess(serverId).map((a) => ({ agent_id: a.agent_id, tools: a.tools, all: a.tools.includes(ALL_TOOLS) }));
}
