export async function call(method, path, body) {
  let r;
  try {
    r = await fetch('/api' + path, { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch {
    throw new Error('Agent Office is not answering. Check that it is still running, then try again.');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `That did not work (error ${r.status}). Try again.`), { status: r.status });
  return data;
}

// The browser reconnects by itself after a dropped line, but gives up for good when the server answers with an error.
export function watch(onState, onLost) {
  const es = new EventSource('/api/events');
  es.addEventListener('state', (e) => onState(JSON.parse(e.data)));
  es.onerror = async () => {
    onLost('Lost the connection to Agent Office. Trying again.');
    if (es.readyState !== EventSource.CLOSED) return;
    const err = await call('GET', '/state').then(() => null, (e) => e);
    if (err?.status === 401 || err?.status === 403) onLost('Agent Office was restarted. Open it again from the link it printed.');
    setTimeout(watch, 3000, onState, onLost);
  };
}
