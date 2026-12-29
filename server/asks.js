import { Problem } from './lib.js';

// A pending ask is { ask, reply(option, text) }. `ask` is what the page shows; `reply` tells the tool,
// and may return the next pending ask when several questions came at once.

const LONG = 20_000;
export function showAll(text) {
  text = String(text ?? '');
  return text.length > LONG ? `${text.slice(0, LONG)}\n\n(${text.length - LONG} more characters are not shown. Open the chat to see all of it before you allow this.)` : text;
}

export const ALLOW = [
  { id: 'allow', label: 'Allow', description: 'Just this once.' },
  { id: 'deny', label: 'Deny', description: 'Type a note to say what to do instead.' },
];
export const permission = (id, text, detail, reply) => ({
  ask: { id, kind: 'permission', text, detail: showAll(detail), options: ALLOW, allowText: true },
  reply(option, note) { reply(option?.id === 'allow', note); },
});

// What an agent waiting on this ask is shown as.
export const statusOf = ask => (ask.kind === 'permission' ? 'alert' : ask.kind);
// `list` holds { text, detail, options, allowText }. `done` gets one { option, text } per question.
export function questions(id, items, done) {
  const answers = [];
  const make = n => ({
    ask: { id: `${id}:${n}`, kind: items[n].options.length ? 'question' : 'input', ...items[n] },
    reply(option, text) {
      answers.push({ option, text });
      if (n + 1 < items.length) return make(n + 1);
      done(answers);
    },
  });
  return make(0);
}

// Applies one answer from the page to an agent's list of pending asks.
export function answer(pending, { askId, optionId, text }) {
  const i = pending.findIndex(p => p.ask.id === askId);
  if (i < 0) throw new Problem('That question was already answered.', 409);
  const { ask, reply } = pending[i];
  const option = ask.options.find(o => o.id === optionId);
  text = typeof text === 'string' ? text.trim() : '';
  if (optionId !== undefined && !option) throw new Problem('That choice is no longer there. Pick another one.');
  if (!option && !(ask.allowText && text)) throw new Problem(ask.allowText ? 'Pick a choice or type an answer.' : 'Pick one of the choices.');
  const next = reply(option, text);
  if (next) pending[i] = next; else pending.splice(i, 1);
}

const MANY = 'You can pick more than one. Type them with commas between.';
const TITLES = {
  Bash: 'Can I run this command?', Edit: 'Can I change this file?', Write: 'Can I write this file?', MultiEdit: 'Can I change this file?',
  NotebookEdit: 'Can I change this notebook?', WebFetch: 'Can I open this web page?', WebSearch: 'Can I search the web for this?', ExitPlanMode: 'Is this plan OK?',
};
function claudeDetail(tool, i) {
  if (tool === 'Bash') return i.command;
  if (tool === 'WebFetch') return i.url;
  if (tool === 'WebSearch') return i.query;
  if (tool === 'ExitPlanMode' && i.plan) return i.plan;
  const minus = s => String(s ?? '').replace(/^/gm, '- '), plus = s => String(s ?? '').replace(/^/gm, '+ ');
  if (tool === 'Edit') return `${i.file_path}${i.replace_all ? ' (everywhere)' : ''}\n${minus(i.old_string)}\n${plus(i.new_string)}`;
  if (tool === 'Write') return `${i.file_path}\n${plus(i.content)}`;
  return JSON.stringify(i, null, 2);
}

// One Claude tool call that needs a person. `done` gets the decision in Claude's own shape:
// { behavior: 'allow', updatedInput } or { behavior: 'deny', message }.
export function claudeAsk(id, tool, input, done) {
  if (tool === 'AskUserQuestion' && input?.questions?.length) {
    const items = input.questions.map(q => ({
      text: q.question, detail: q.multiSelect ? MANY : '', allowText: true,
      options: (q.options || []).map((o, i) => ({ id: String(i), label: o.label, description: o.description || '' })),
    }));
    return questions(id, items, got => done({
      behavior: 'allow',
      updatedInput: { ...input, answers: Object.fromEntries(got.map((a, n) => [input.questions[n].question, a.text || a.option.label])) },
    }));
  }
  return permission(id, TITLES[tool] || `Can I use ${tool}?`, claudeDetail(tool, input || {}), (yes, note) => done(yes
    ? { behavior: 'allow', updatedInput: input }
    : { behavior: 'deny', message: note || 'The user said no. Do not try it another way. Ask what to do instead.' }));
}

// An ACP or MCP form: flat fields, each one asked as a question. `done` gets the content object.
export function formAsk(id, message, schema, done) {
  const fields = Object.entries(schema?.properties || {}).filter(([k]) => !(k.endsWith('_custom') && schema.properties[k.slice(0, -7)]));
  const custom = k => !!schema.properties[`${k}_custom`];
  const choices = f => {
    const s = f.type === 'array' ? f.items || {} : f;
    if (f.type === 'boolean') return [{ value: true, label: 'Yes' }, { value: false, label: 'No' }];
    return (s.oneOf || s.anyOf || (s.enum || []).map((c, i) => ({ const: c, title: s.enumNames?.[i] })))
      .map(o => ({ value: o.const, label: o.title || String(o.const), description: o.description }));
  };
  if (!fields.length) return permission(id, message, '', yes => done(yes ? {} : null));
  const items = fields.map(([k, f]) => {
    const options = choices(f).map((o, i) => ({ id: String(i), label: o.label, description: o.description || '' }));
    return {
      text: f.description || (fields.length === 1 ? message : f.title) || message, detail: f.type === 'array' ? MANY : '',
      options, allowText: !options.length || f.type === 'array' || custom(k),
    };
  });
  return questions(id, items, got => {
    const content = {};
    got.forEach(({ option, text }, n) => {
      const [k, f] = fields[n], opts = choices(f);
      const match = t => opts.find(o => o.label.toLowerCase() === t.toLowerCase());
      if (f.type === 'array') {
        const words = text ? text.split(',').map(t => t.trim()).filter(Boolean) : [option.label];
        content[k] = opts.length ? words.flatMap(w => match(w)?.value ?? []) : words;
        const rest = words.filter(w => opts.length && !match(w));
        if (rest.length && custom(k)) content[`${k}_custom`] = rest.join(', ');
      } else if (text && !(opts.length && match(text))) {
        content[custom(k) ? `${k}_custom` : k] = /^(number|integer)$/.test(f.type) ? Number(text) : text;
      } else content[k] = option ? opts[+option.id].value : match(text).value;
    });
    done(content);
  });
}
