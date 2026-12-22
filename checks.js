function requireValue(ok, message) {
  if (!ok) throw Error(message);
}

function number(value, name, minimum = 0) {
  requireValue(Number.isFinite(value) && value >= minimum, 'Invalid ' + name);
  return value;
}

function list(value, name) {
  requireValue(Array.isArray(value) && value.length, 'Expected a nonempty list for ' + name);
  return value;
}

function indexPorts(ports) {
  const index = new Map();
  for (const item of list(ports, 'ports')) {
    const {port, peer, vlan, up} = item;
    requireValue([port, peer].every(s => typeof s === 'string' && s.trim()), 'Missing port or peer');
    requireValue(Number.isInteger(vlan) && vlan > 0 && vlan < 4095, 'Invalid VLAN for ' + port);
    requireValue(typeof up === 'boolean', 'Expected boolean up for ' + port);
    requireValue(!index.has(port), 'Duplicate port ' + port);
    index.set(port, {peer, vlan, up});
  }
  return index;
}

// Port names are local to a single switch pair or normalized site template.
function compareSites({expected, observed}) {
  const before = indexPorts(expected);
  const after = indexPorts(observed);
  const rows = [];
  for (const port of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(port), b = after.get(port);
    if (!a || !b) {
      rows.push([port, a ? 'Missing' : 'Unexpected', a?.peer ?? '—', b?.peer ?? '—']);
      continue;
    }
    for (const field of Object.keys(a)) {
      if (a[field] !== b[field]) rows.push([port, field, a[field], b[field]]);
    }
  }
  return {columns: ['Port', 'Difference', 'Expected', 'Observed'], rows,
    warnings: rows.length ? [rows.length + ' differences across the two snapshots.'] : []};
}

function failover({members, loadGbps, minLinks}) {
  number(loadGbps, 'loadGbps');
  requireValue(Number.isInteger(minLinks) && minLinks > 0, 'Invalid minLinks');
  const active = [];
  const ids = new Set();
  for (const {id, gbps, up} of list(members, 'members')) {
    requireValue(typeof id === 'string' && id.trim() && !ids.has(id), 'Missing or duplicate member ID');
    requireValue(typeof up === 'boolean' && number(gbps, 'gbps') > 0, 'Invalid member ' + id);
    ids.add(id);
    if (up) active.push({id, gbps});
  }
  const total = active.reduce((sum, m) => sum + m.gbps, 0);
  const warnings = [];
  const rows = [null, ...active].map(lost => {
    const left = active.length - Number(Boolean(lost));
    const capacity = left < minLinks ? 0 : total - (lost?.gbps ?? 0);
    const scenario = lost ? 'Lose ' + lost.id : 'Current';
    const state = left < minLinks ? 'Below min-links' : loadGbps > capacity ? 'Overloaded' : 'Fits';
    if (state !== 'Fits') warnings.push(scenario + ' — ' + state);
    return [scenario, left, capacity, +(capacity - loadGbps).toFixed(3), state];
  });
  return {columns: ['Scenario', 'Active', 'Gb/s', 'Spare Gb/s', 'Result'], rows, warnings};
}

function octets(value) {
  requireValue(typeof value === 'string' && /^\d{1,20}$/.test(value), 'Use a decimal string for each 64-bit counter');
  const n = BigInt(value);
  requireValue(n < 2n ** 64n, 'Counter exceeds 64 bits');
  return n;
}

function traffic({speedMbps, samples}) {
  requireValue(number(speedMbps, 'speedMbps') > 0, 'Expected a positive speed');
  requireValue(list(samples, 'samples').length > 1, 'Need at least two samples');
  const warnings = [], rows = [];
  let previous;
  for (const sample of samples) {
    const t = number(sample.seconds, 'seconds');
    const rx = octets(sample.rx), tx = octets(sample.tx);
    if (previous) {
      const dt = t - previous.t;
      requireValue(dt > 0, 'Sample times must increase');
      const rates = [rx - previous.rx, tx - previous.tx].map(delta =>
        delta < 0n ? null : Number(delta) * 8 / dt / 1e6);
      const peak = Math.max(...rates) / speedMbps * 100;
      if (rates.includes(null)) warnings.push('At ' + t + 's a counter fell. Check reset or wrap.');
      if (peak > 100) warnings.push('At ' + t + 's check speed and timestamps. Rate exceeds line speed.');
      rows.push([t, dt, ...rates.map(r => r === null ? '—' : r.toFixed(3)),
        rates.includes(null) ? '—' : peak.toFixed(2) + '%']);
    }
    previous = {t, rx, tx};
  }
  return {columns: ['End (s)', 'Δ seconds', 'RX Mb/s', 'TX Mb/s', 'Peak load'], rows, warnings};
}

function budget({targetPercent, windows}) {
  requireValue(number(targetPercent, 'targetPercent') > 0 && targetPercent < 100, 'Target must be between 0 and 100');
  let requests = 0, failures = 0;
  const warnings = [];
  const rows = list(windows, 'windows').map(({label, total, failed}) => {
    requireValue(typeof label === 'string' && label.trim(), 'Missing interval label');
    requireValue(Number.isSafeInteger(total) && Number.isSafeInteger(failed) &&
      total > 0 && failed >= 0 && failed <= total, 'Invalid counts in ' + label);
    requests += total;
    failures += failed;
    requireValue(Number.isSafeInteger(requests), 'Request total too large');
    const burn = failed / total / (1 - targetPercent / 100);
    return [label, total, failed, burn.toFixed(2) + '×'];
  });
  // Compare integer counts against a decimal target without rounding the SLO first.
  const digits = String(targetPercent).split('.')[1]?.length ?? 0;
  requireValue(digits <= 8 && !String(targetPercent).includes('e'), 'Use up to eight decimal places');
  const scale = 10n ** BigInt(digits);
  const target = BigInt(Math.round(targetPercent * Number(scale)));
  const allowed = Number(BigInt(requests) * (100n * scale - target) / (100n * scale));
  if (failures > allowed) warnings.push('Error budget exceeded by ' + (failures - allowed) + ' requests.');
  return {columns: ['Interval', 'Requests', 'Failed', 'Burn rate'], rows, warnings,
    summary: `${failures} failed out of ${requests}. Budget for observed traffic: ${allowed}. Remaining: ${allowed - failures}.`};
}
if (typeof module !== 'undefined') module.exports = {compareSites, failover, traffic, budget};
