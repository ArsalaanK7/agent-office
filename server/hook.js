// Runs inside Claude Code sessions the user started elsewhere, once they click Connect.
// First rule: never get in the way. On any trouble it says nothing and leaves with 0, and Claude goes on as usual.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const leave = () => process.exit(0);
process.on('uncaughtException', leave);
process.on('unhandledRejection', leave);
if (process.env.AGENT_OFFICE_AGENT) leave(); // the app started this one and already talks to it

const { port, token, pid } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'live.json'), 'utf8'));
process.kill(pid, 0); // throws when the app is gone
const { session_id, agent_id, hook_event_name, tool_name, tool_input } = JSON.parse(fs.readFileSync(0, 'utf8'));
const asks = hook_event_name === 'PermissionRequest';
const mode = process.argv[2] || '';

const req = http.request({ host: '127.0.0.1', port, path: '/hook', method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } }, async res => {
  let text = '';
  for await (const d of res) text += d;
  const { out, wake } = JSON.parse(text) || {};
  if (wake) { process.stderr.write(wake); process.exitCode = 2; } // exit code 2 is what wakes an idle session
  else if (out) process.stdout.write(JSON.stringify(out));
});
req.on('error', leave);
if (!asks && mode !== 'wait') req.setTimeout(2000, leave);
req.end(JSON.stringify({ mode, session_id, agent_id, hook_event_name, ...(asks && { tool_name, tool_input }) }));
