// Writes the page's made-up agents (web/mock.js) as a state for AGENT_OFFICE_STATE: node mac/mock.mjs [query] > state.json, for example "mock=40&group=folder".
import fs from 'node:fs';
globalThis.location = { search: `?${process.argv[2] ?? 'mock'}` };
globalThis.fetch = async (file) => ({ json: async () => JSON.parse(fs.readFileSync(new URL(`../web/${file}`, import.meta.url))) });
const { watch } = await import('../web/mock.js');
watch((state) => { fs.writeSync(1, JSON.stringify(state)); process.exit(); }, () => {});
