// A tiny stand-in for the Claude API on this computer, so the real `claude` program can be tested
// with no sign-in, no cost and no network. `reply(body)` returns content blocks: {text} or {tool, input}.
import http from 'node:http';

export async function fakeModel(reply) {
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    if (!req.url.startsWith('/v1/messages') || req.url.includes('count_tokens')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end('{"input_tokens":1}');
    }
    const body = JSON.parse(raw);
    const blocks = await reply(body);
    const content = blocks.map((b, i) => b.tool
      ? { type: 'tool_use', id: `toolu_${Date.now()}${i}`, name: b.tool, input: b.input }
      : { type: 'text', text: b.text });
    const message = {
      id: `msg_${Date.now()}`, type: 'message', role: 'assistant', model: body.model, content,
      stop_reason: blocks.some(b => b.tool) ? 'tool_use' : 'end_turn', stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    };
    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(message));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send('message_start', { message: { ...message, content: [], stop_reason: null } });
    content.forEach((b, index) => {
      const tool = b.type === 'tool_use';
      send('content_block_start', { index, content_block: tool ? { ...b, input: {} } : { type: 'text', text: '' } });
      send('content_block_delta', { index, delta: tool ? { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } : { type: 'text_delta', text: b.text } });
      send('content_block_stop', { index });
    });
    send('message_delta', { delta: { stop_reason: message.stop_reason, stop_sequence: null }, usage: message.usage });
    send('message_stop', {});
    res.end();
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

// Everything said since the model last spoke, tool results included.
const words = c => (typeof c === 'string' ? c : (c || []).map(b => b.text ?? words(b.content)).join('\n'));
export const lastText = body => body.messages.slice(body.messages.findLastIndex(m => m.role === 'assistant') + 1).map(m => words(m.content)).join('\n');
