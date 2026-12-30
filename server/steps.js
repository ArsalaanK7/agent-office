// What an agent is doing, in a few words, and the plan it keeps: from what its tool writes down, by fixed rules and without a model.
import path from 'node:path';
import { clip } from './lib.js';

export const STEPS = 8; // how many of a turn's latest steps are kept

const file = v => path.basename(String(v || '')) || 'a file';
const bare = v => String(v || '').replace(/^\s*cd [^;&\n]+(;|&&|\n)\s*/, ''); // where it runs says little about what runs
const parsed = v => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; } };
// `input`: what the tool was given, as an object, as JSON, or as a script or patch.
export function stepOf(name = '', input) {
  const got = parsed(input), i = got && typeof got === 'object' ? got : {}, raw = typeof input === 'string' ? input : '';
  const say = () => {
    // The screen on the agent's desk shows this one, so it goes before the tool's own description.
    const run = i.cmd || i.command, sh = Array.isArray(run) ? run.at(-1) : run || (name === 'exec' ? raw : '');
    if (/\bgh\s+pr\s+create\b/.test(sh) || /(^|_)create_pull_request$/.test(name)) return 'Opening a pull request';
    const [, server, tool] = name.match(/^mcp__(.+?)__(.+)$/) || [];
    if (/(^|__)(update_plan|TodoWrite|TaskCreate|TaskUpdate)$/.test(name)) return 'Updating its plan';
    if (server === 'office') return 'Handing work to a helper';
    if (server) return `Using ${server}: ${tool.replace(/_+/g, ' ')}`;
    if (/^(Bash|shell|shell_command|exec_command|local_shell)$/.test(name)) {
      const command = i.cmd || i.command;
      return i.description || `Running ${bare(Array.isArray(command) ? command.at(-1) : command) || 'a command'}`;
    }
    if (name === 'Read') return `Reading ${file(i.file_path)}`;
    if (/^(Edit|MultiEdit|NotebookEdit)$/.test(name)) return `Editing ${file(i.file_path || i.notebook_path)}`;
    if (name === 'Write') return `Writing ${file(i.file_path)}`;
    if (/^(Grep|Glob)$/.test(name)) return `Searching for ${i.pattern || 'files'}`;
    if (name === 'WebSearch' || /^web(_search|__run)$/.test(name)) return i.query ? `Searching the web for ${i.query}` : 'Searching the web';
    if (name === 'WebFetch') return `Reading ${URL.canParse(i.url) ? new URL(i.url).host : 'a web page'}`;
    if (/^(Agent|Task)$/.test(name)) return `Handing off: ${i.description || 'a task'}`;
    if (name === 'Skill') return `Using the skill ${i.skill || ''}`;
    if (name === 'ExitPlanMode') return 'Showing its plan';
    if (name === 'AskUserQuestion') return 'Asking you';
    if (name === 'apply_patch') return `Editing ${file(raw.match(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/m)?.[1])}`;
    if (name === 'exec') { // Codex wraps its tools in a small script
      const command = raw.match(/\bcmd["']?\s*:\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/)?.[2], inner = raw.match(/\btools\.(\w+)/)?.[1];
      return command ? `Running ${bare(command.replace(/\\(.)/g, '$1'))}` : inner && inner !== 'exec' && inner !== 'exec_command' ? stepOf(inner, raw) : 'Running a script';
    }
    return `Using ${name || 'a tool'}`;
  };
  return clip(say(), 120);
}

const STATE = { completed: 'done', in_progress: 'now', inProgress: 'now' };
export const planOf = items => (Array.isArray(items) ? items : []).slice(0, 50).map(x => ({ text: clip(x?.content || x?.step || x?.text, 200), status: STATE[x?.status] || 'next' })).filter(x => x.text);

// One change to a plan, from a tool call. null for a tool that has nothing to do with it.
export function planChange(name, input) {
  const i = parsed(input) || {};
  if (name === 'TodoWrite') return { items: planOf(i.todos) };
  if (/(^|__)update_plan$/.test(name)) return i.advance ? { advance: true } : i.items || i.plan ? { items: planOf(i.items || i.plan) } : null;
  if (name === 'TaskUpdate') return { task: String(i.taskId), status: i.status, text: i.subject };
  return null;
}
export function changePlan(plan, c) {
  if (c.items) return c.items;
  if (c.turn) return plan.every(x => x.status === 'done') ? [] : plan; // a new request begins, and the old plan is behind it
  if (c.add) return [...plan, { text: clip(c.add, 200), status: 'next', task: c.task }];
  if (c.advance) {
    const now = plan.findIndex(x => x.status === 'now'), next = plan.findIndex((x, n) => n > now && x.status === 'next');
    return plan.map((x, n) => (n === now ? { ...x, status: 'done' } : n === next ? { ...x, status: 'now' } : x));
  }
  if (c.status === 'deleted') return plan.filter(x => x.task !== c.task);
  return plan.map(x => (x.task === c.task ? { ...x, ...(c.status && { status: STATE[c.status] || 'next' }), ...(c.text && { text: clip(c.text, 200) }) } : x));
}
