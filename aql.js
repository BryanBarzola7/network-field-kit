// Match the signal names, not the uploaded filename. A panel can span several topics.
const panels = [
  ['Device inventory', /serial|hostname|inventory|systemname/, 'Check the chassis identifier against inventory. A match does not establish reachability.'],
  ['LLDP neighbors', /lldp|neighbor/, 'Match the remote chassis and port against the intended cable endpoints.'],
  ['Errors and discards', /error|discard|fcs|crc/, 'Compare two readings over the same interval. A cumulative count alone cannot date the fault.'],
  ['Uplink load', /rates|octets|mbps|utilization/, 'Compare each direction with link speed. Convert octet deltas to bits per second first.'],
  ['Port state', /operstatus|adminstatus|linkstatus/, 'Check administrative intent before investigating a down interface.'],
  ['Link aggregation', /lacp|portchannel|aggregate|(?:^|[^a-z])lag(?:[^a-z]|$)/, 'Count forwarding members and check capacity with one more member down.'],
  ['Optics', /optic|xcvr|transceiver|rxpower|txpower/, 'Compare each lane against its own module limits and the far end.'],
  ['VLAN and SVI', /vlan|svi/, 'Compare the tagged VLAN list, native VLAN and routed interface separately.']
];

// Deliberately narrow grammar. Never run input or silently drop a pipeline.
const readPattern = /^(?:let\s+([A-Za-z_]\w*)\s*=\s*)?\x60(?:([\w.-]+)\/)?([\w.*-]+):(\/[\w.*?/-]+)\x60\s*(?:\{([^{}]+)\})?\s*(?:\[(\d+)(ms|s|m|h|d)?\])?\s*;?$/;
function explainAql(source) {
  const rows = [];
  const warnings = [];
  for (const [i, raw] of source.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = readPattern.exec(line);
    if (!match) {
      warnings.push('Line ' + (i + 1) + ' skipped. Expected a single dataset read or let binding.');
      continue;
    }
    const [, binding, type = 'device', name, path, fields, span, unit] = match;
    if (fields && !/^\s*"[\w.-]+"(?:\s*,\s*"[\w.-]+")*\s*$/.test(fields)) {
      warnings.push('Line ' + (i + 1) + ' skipped. Use quoted field names.');
      continue;
    }
    const names = fields ? fields.split(',').map(f => f.trim().slice(1, -1)) : [];
    const signal = [path, ...names].join(' ').toLowerCase();
    const topics = panels.filter(([, pattern]) => pattern.test(signal));
    const range = !span ? 'latest state' : unit ? 'last ' + span + unit : 'last ' + span + ' updates';
    const scope = [...new Set(path.split('/').filter(p => p.startsWith('*')))];
    const label = binding || 'Line ' + (i + 1);
    const details = [
      `Read ${names.join(', ') || 'all fields'} from ${type}/${name} (${range}).`,
      path,
      ...scope.map(s => s === '*' ? 'Each * matches all keys at its path level.' : 'Wildcard filter ' + s),
      ...topics.map(t => t[2])
    ];
    rows.push([label, topics.map(t => t[0]).join(' · ') || 'Unclassified read', details.join('\n')]);
  }
  if (!rows.length && !warnings.length) throw Error('No query lines found.');
  return {columns: ['Source', 'Likely panel', 'Read and follow-up'], rows, warnings};
}
if (typeof module !== 'undefined') module.exports = {explainAql};
