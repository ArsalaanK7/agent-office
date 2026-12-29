// The skills on this Mac, read from the tools' own folders. Their text is only ever used as prompt text.
import fs from 'node:fs';
import path from 'node:path';
import { head, home, isDir, list, readJson, stat } from './lib.js';

const claude = () => process.env.CLAUDE_CONFIG_DIR || home('.claude');
const codex = () => process.env.CODEX_HOME || home('.codex');

function roots(folder) {
  const out = [
    [path.join(claude(), 'skills'), ['claude', 'copilot', 'opencode']], [home('.agents/skills'), ['codex', 'copilot', 'opencode']], [path.join(codex(), 'skills'), ['codex']],
    [home('.copilot/skills'), ['copilot']], [home('.config/opencode/skills'), ['opencode']],
  ];
  if (folder && isDir(folder)) {
    for (const [dir, who] of [['.claude', ['claude', 'copilot', 'opencode']], ['.agents', ['codex', 'copilot', 'opencode']], ['.codex', ['codex']], ['.github', ['copilot']], ['.opencode', ['opencode']]]) {
      out.push([path.join(folder, dir, 'skills'), who, '', fs.realpathSync(folder)]);
    }
  }
  // Only the installed and enabled version of each plugin: marketplaces and caches hold other copies.
  const enabled = { ...readJson(path.join(claude(), 'settings.json'))?.enabledPlugins, ...(folder && readJson(path.join(folder, '.claude/settings.json'))?.enabledPlugins) };
  for (const [key, installs] of Object.entries(readJson(path.join(claude(), 'plugins/installed_plugins.json'))?.plugins || {})) {
    const at = enabled[key] && installs.find(i => !i.projectPath || i.projectPath === folder)?.installPath;
    if (at) out.push([path.join(at, 'skills'), ['claude'], `${key.split('@')[0]}:`]);
  }
  return out;
}

export function skills(folder = '') {
  const found = new Map();
  for (const [root, harnesses, prefix = '', within] of roots(folder)) {
    for (const d of list(root)) {
      const file = path.join(root, d, 'SKILL.md'), s = stat(file);
      // A project's skill must not be a link to some other file of the user's.
      if (!s?.isFile() || (within && !fs.realpathSync(file).startsWith(within + path.sep))) continue;
      const front = head(file, 8192).match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] || '';
      const field = k => (front.match(new RegExp(`^${k}:[ \\t]*(?:[>|]-?\\r?\\n)?(.*(?:\\n[ \\t]+.*)*)`, 'm'))?.[1] || '').replace(/\s+/g, ' ').trim().replace(/^["']|["']$/g, '');
      const id = prefix + (field('name') || d).replace(/[^\w.:-]+/g, '-');
      const old = found.get(id);
      if (old) old.harnesses = [...new Set([...old.harnesses, ...harnesses])];
      else found.set(id, { id, name: id, description: field('description').slice(0, 300), harnesses, file });
    }
  }
  const later = s => !/review/i.test(s.name);
  return [...found.values()].sort((a, b) => later(a) - later(b) || a.name.localeCompare(b.name));
}

// "/name do this" as the user types it, in the way the agent's own tool starts a skill. Anything else stays as it is.
export function spellOut(words, harness, folder) {
  const [, name, rest = ''] = words.match(/^\/([\w.:-]+)(?:\s+([\s\S]*))?$/) || [];
  const all = name ? skills(folder) : [], skill = all.find(s => s.id === name) || all.find(s => s.id.split(':').pop() === name);
  return skill ? withSkill(skill, harness, rest, 'Work').trim() : words;
}

// How each tool is told to use a skill it has. One it lacks travels as text.
export function withSkill(skill, harness, words, verb = 'Review') {
  if (!skill.harnesses.includes(harness)) {
    return `${verb} the way these instructions say:\n\n<instructions name="${skill.name}">\n${head(skill.file, 100_000).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')}\n</instructions>\n\n${words}`;
  }
  if (harness === 'claude' || harness === 'copilot') return `/${skill.name} ${words}`;
  if (harness === 'codex') return `$${skill.name} ${words}`;
  return `Use your "${skill.name}" skill. ${words}`;
}
