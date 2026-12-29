import { cwdOf, programs, ps } from '../lib.js';

// Well-known agent programs with no adapter of their own. Seen, not controlled.
const NAMES = { aider: 'Aider', goose: 'Goose', amp: 'Amp', droid: 'Droid', crush: 'Crush', qwen: 'Qwen Code', gemini: 'Gemini CLI', kimi: 'Kimi CLI', 'cursor-agent': 'Cursor', cline: 'Cline', openhands: 'OpenHands' };
const OWN_MODEL = ['qwen', 'gemini', 'kimi']; // these run their maker's model unless told otherwise

export default () => ({
  id: 'other',
  inUse: async () => 'Its window is still open. Close it there first.',
  info: async () => ({ installed: true }),
  history: async () => [],
  async list() {
    const rows = (await ps()).flatMap(p => {
      const bin = programs(p.command).find(n => Object.hasOwn(NAMES, n));
      return bin && !p.tty.startsWith('?') ? [{ ...p, bin }] : [];
    });
    const pids = new Set(rows.map(r => r.pid));
    return Promise.all(rows.filter(r => !pids.has(r.ppid)).map(async r => {
      const folder = await cwdOf(r.pid);
      return {
        id: `other:${r.pid}`, harness: 'other', program: NAMES[r.bin], name: NAMES[r.bin], folder, model: OWN_MODEL.includes(r.bin) ? r.bin : '',
        status: r.cpu >= 3 ? 'working' : 'idle', why: `Agent Office can only watch ${NAMES[r.bin]}. Use its own window to talk to it.`, startedAt: r.startedAt, updatedAt: r.startedAt,
      };
    }));
  },
});
