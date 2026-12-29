// Where a project runs: a Kubernetes namespace through `kubectl`, or an Azure Container Apps environment through `az`.
// Both use the user's own sign-in, and only look. Nothing here changes a cluster.
import { clip, Problem, run, which } from './lib.js';

const LOG = 40_000, NAME = /^[a-z0-9]([-a-z0-9.]{0,251}[a-z0-9])?$/i;
const isText = (v, most = 300) => typeof v === 'string' && v.length <= most && !/[\x00-\x1f\x7f]/.test(v);
// What can be saved for a project.
export const isCluster = c => !!c && typeof c === 'object' && (c.kind === 'kubernetes' ? isText(c.context) && !!c.context && NAME.test(c.namespace || '')
  : c.kind === 'azure' && NAME.test(c.environment || '') && isText(c.group, 90) && /^[\w.()-]+$/.test(c.group) && isText(c.subscription ?? '') && !/^-/.test(c.subscription ?? ''));

async function tool(bin, args, hint) {
  if (!which(bin)) throw new Problem(hint, 409);
  try { return await run(which(bin), args, { timeout: 45_000, env: { AZURE_CORE_ONLY_SHOW_ERRORS: '1', AZURE_CORE_NO_COLOR: '1', AZURE_EXTENSION_USE_DYNAMIC_INSTALL: 'no' } }); } catch (e) {
    const said = clip(e.killed ? 'It took too long. Check that you can reach it, for example over your VPN.' : e.err || e.message, 400);
    throw new Problem(/az login|AADSTS|not logged in/i.test(said) ? 'Azure wants you to sign in. Run az login in a terminal, then look again.' : /Unauthorized|must be logged in|credentials/i.test(said) ? `The cluster wants you to sign in again. ${said}` : said, 502);
  }
}
const kubectl = (c, ...args) => tool('kubectl', [`--context=${c.context}`, ...(c.namespace ? [`--namespace=${c.namespace}`] : []), '--request-timeout=20s', ...args], 'kubectl is not installed. Install it, then look again.');
const azure = (c, ...args) => tool('az', [...args, ...(c.subscription ? [`--subscription=${c.subscription}`] : [])], 'The Azure command line, az, is not installed. Install it, sign in with az login, then look again.');

// What there is to pick from. -> { contexts, namespaces, environments, why }
export async function choices({ kind, context }) {
  if (kind === 'azure') {
    const rows = JSON.parse(await azure({}, 'containerapp', 'env', 'list', '--output=json') || '[]');
    return { environments: rows.map(e => ({ environment: e.name, group: e.resourceGroup, subscription: String(e.id || '').match(/^\/subscriptions\/([^/]+)/)?.[1] || '' })) };
  }
  if (context) {
    if (!isText(context)) throw new Problem('Pick a cluster from the list.');
    return { namespaces: JSON.parse(await kubectl({ context }, 'get', 'namespaces', '--output=json')).items.map(n => n.metadata.name) };
  }
  return { contexts: (await tool('kubectl', ['config', 'get-contexts', '--output=name'], 'kubectl is not installed. Install it, then look again.')).split('\n').filter(Boolean) };
}

const at = t => Date.parse(t) || 0;
export function podOf(p) {
  const all = p.status?.containerStatuses || [], stuck = [...(p.status?.initContainerStatuses || []), ...all].map(c => c.state?.waiting?.reason || (c.state?.terminated && c.state.terminated.exitCode ? c.state.terminated.reason || 'Error' : '')).find(r => r && !['ContainerCreating', 'PodInitializing'].includes(r));
  const status = p.metadata.deletionTimestamp ? 'Stopping' : stuck || p.status?.reason || p.status?.phase || 'Unknown', wanted = p.spec?.containers?.length || 0, ready = all.filter(c => c.ready).length;
  return { name: p.metadata.name, status, state: status === 'Succeeded' ? 'done' : status === 'Running' && ready === wanted ? 'good' : stuck || ['Failed', 'Unknown', 'Evicted'].includes(status) ? 'bad' : 'waiting',
    ready, wanted, restarts: all.reduce((n, c) => n + (c.restartCount || 0), 0), since: at(p.status?.startTime || p.metadata.creationTimestamp), containers: (p.spec?.containers || []).map(c => c.name) };
}
export function workloadOf(w) {
  const s = w.status || {}, daemon = w.kind === 'DaemonSet', wanted = daemon ? s.desiredNumberScheduled || 0 : w.spec?.replicas ?? 1, ready = (daemon ? s.numberReady : s.readyReplicas) || 0;
  return { name: w.metadata.name, kind: w.kind, ready, wanted, state: ready >= wanted ? 'good' : ready ? 'waiting' : 'bad', image: (w.spec?.template?.spec?.containers || []).map(c => c.image).join(', ') };
}
export function appOf(a) {
  const p = a.properties || {}, status = p.runningStatus?.state || p.runningStatus || p.provisioningState || '', scale = p.template?.scale || {};
  return { name: a.name, kind: 'Container app', status: String(status), state: /running|succeeded|ready/i.test(status) ? 'good' : /fail|error|degraded/i.test(status) ? 'bad' : 'waiting', image: (p.template?.containers || []).map(c => c.image).join(', '), revision: p.latestReadyRevisionName || p.latestRevisionName || '',
    url: p.configuration?.ingress?.fqdn ? `https://${p.configuration.ingress.fqdn}` : '', least: scale.minReplicas ?? 0, most: scale.maxReplicas ?? 0 };
}

export async function cluster(c) {
  if (!isCluster(c)) return { set: null };
  if (c.kind === 'azure') return { set: c, workloads: JSON.parse(await azure(c, 'containerapp', 'list', `--resource-group=${c.group}`, `--environment=${c.environment}`, '--output=json') || '[]').map(appOf), pods: [] };
  const { items } = JSON.parse(await kubectl(c, 'get', 'deployments,statefulsets,daemonsets,pods', '--output=json'));
  return { set: c, workloads: items.filter(i => i.kind !== 'Pod').map(workloadOf), pods: items.filter(i => i.kind === 'Pod').map(podOf).sort((a, b) => (a.state === 'bad' ? 0 : 1) - (b.state === 'bad' ? 0 : 1) || a.name.localeCompare(b.name)) };
}
export async function logs(c, { name, container = '', before = '' }) {
  if (!isCluster(c)) throw new Problem('Say where this project runs first.', 409);
  if (!NAME.test(name || '') || (container && !NAME.test(container))) throw new Problem('Pick one from the list.');
  const text = c.kind === 'azure' ? await azure(c, 'containerapp', 'logs', 'show', `--name=${name}`, `--resource-group=${c.group}`, '--type=console', '--tail=300', '--format=text')
    : await kubectl(c, 'logs', name, ...(container ? [`--container=${container}`] : ['--all-containers=true']), '--tail=600', ...(before ? ['--previous=true'] : []));
  return { text: text.slice(-LOG) || 'It has not written anything yet.' };
}
