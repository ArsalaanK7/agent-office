// An agent's office tools, `agents` and, when there is a model to hand work to, `delegate`, in MCP's words. app.js serves it; delegate-mcp.js does for tools that cannot reach an address.
const AGENTS = {
  name: 'agents',
  description: 'See the other agents in Agent Office, in any folder and of any provider, or read one\'s chat. Use it only when the user asks you to look at another agent, never on your own. Without "agent" it lists them.',
  inputSchema: { type: 'object', properties: { agent: { type: 'string', description: 'Name or id of the agent whose chat to read' }, before: { type: 'string', description: 'For older messages: the value the last page gave' } } },
};
const delegate = models => ({
  name: 'delegate',
  description: `Hand one self-contained task to a helper in this folder and wait for its answer. It costs extra, so only for work that really needs it. Models: ${models.join(', ')}.`,
  inputSchema: { type: 'object', properties: { task: { type: 'string', description: 'Everything the helper needs to know' }, model: { type: 'string', enum: models } }, required: ['task', 'model'] },
});
export const line = m => JSON.stringify({ jsonrpc: '2.0', ...m });
export const answered = (id, text, isError = false) => ({ id, result: { content: [{ type: 'text', text }], isError } });
export const beat = (token, n) => ({ method: 'notifications/progress', params: { progressToken: token, progress: n, message: 'The helper is still working.' } });
export const BEAT = 15_000; // progress keeps a client from giving up on a long wait

// The answer to anything but a call of a tool. null when none is due.
export function reply(m, models) {
  if (m.id === undefined || !m.method) return null;
  if (m.method === 'initialize') return { id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'office', version: '1' } } };
  if (m.method === 'tools/list') return { id: m.id, result: { tools: models.length ? [delegate(models), AGENTS] : [AGENTS] } };
  return m.method === 'ping' ? { id: m.id, result: {} } : { id: m.id, error: { code: -32601, message: 'Not supported.' } };
}
