const nodeRuntime = typeof module !== 'undefined' && module.exports;
const readers = nodeRuntime ? require('./aql') : {explainAql};
const checks = nodeRuntime ? require('./checks') : {compareSites, failover, traffic, budget};

const catalog = {
  aql: {
    title: 'AQL Translator',
    question: 'What does this dashboard actually read?',
    hint: 'One backtick-delimited CloudVision read per line. Optional let bindings, fields and ranges are supported. Panel labels are keyword matches, not live health checks.',
    run: readers.explainAql,
    sample: [
      'let ports = `analytics:/Devices/*/versioned-data/counts/operStatus`{"intfOperUp","intfOperDown"}',
      'let traffic = `analytics:/Devices/*/versioned-data/interfaces/data/*/rates`[15m]',
      '`device/lab-leaf-01:/interfaces/*/counters`{"inErrors","outDiscards"}[5]',
      '`device/lab-leaf-02:/lldp/neighbors/*`'
    ].join('\n')
  },
  drift: {
    title: 'Site Drift',
    question: 'Which ports differ from the design?',
    hint: 'Use matching local port names on both sides. Each row describes one access port. Missing and unexpected ports are reported separately.',
    run: checks.compareSites,
    sample: {
      expected: [
        {port:'Et1', peer:'compute-a', vlan:20, up:true},
        {port:'Et2', peer:'compute-b', vlan:20, up:true},
        {port:'Et3', peer:'compute-c', vlan:30, up:true}
      ],
      observed: [
        {port:'Et1', peer:'compute-a', vlan:20, up:true},
        {port:'Et2', peer:'compute-b', vlan:30, up:false},
        {port:'Et4', peer:'compute-d', vlan:20, up:true}
      ]
    }
  },
  lag: {
    title: 'LAG Failover',
    question: 'Can the bundle lose another link?',
    hint: 'Checks each active member loss against minimum links and aggregate load. Assumes even traffic distribution. Individual flows can saturate a member sooner.',
    run: checks.failover,
    sample: {loadGbps:58, minLinks:2, members:[
      {id:'Et1', gbps:25, up:true}, {id:'Et2', gbps:25, up:true},
      {id:'Et3', gbps:25, up:true}, {id:'Et4', gbps:25, up:false}
    ]}
  },
  rates: {
    title: 'Counter Rates',
    question: 'Was that a traffic spike or a reset?',
    hint: 'Enter cumulative RX and TX octets as strings. Times are in seconds. A falling counter leaves a gap instead of inventing a rate.',
    run: checks.traffic,
    sample: {speedMbps:1000, samples:[
      {seconds:0, rx:'9007199254740993', tx:'1000000'},
      {seconds:10, rx:'9007200254740993', tx:'251000000'},
      {seconds:20, rx:'123', tx:'901000000'},
      {seconds:30, rx:'125000123', tx:'1276000000'}
    ]}
  },
  slo: {
    title: 'Error Budget',
    question: 'How many more failed requests can we afford?',
    hint: 'Use non-overlapping intervals from one reporting period. Burn compares each failure rate with the allowed fraction. The budget covers only observed requests.',
    run: checks.budget,
    sample: {targetPercent:99.9, windows:[
      {label:'08:00', total:80000, failed:20},
      {label:'09:00', total:10000, failed:87},
      {label:'10:00', total:10000, failed:3}
    ]}
  }
};

function example(id) {
  const sample = catalog[id].sample;
  return typeof sample === 'string' ? sample : JSON.stringify(sample, null, 2);
}

function analyze(id, source) {
  if (!Object.hasOwn(catalog, id)) throw Error('Choose ' + Object.keys(catalog).join(', '));
  if (source.length > 250000) throw Error('Limit input to 250,000 characters.');
  const input = id === 'aql' ? source : JSON.parse(source);
  return {tool: catalog[id].title, ...catalog[id].run(input)};
}

if (nodeRuntime) {
  module.exports = {catalog, example, analyze};
  if (require.main === module) {
    const [id, path] = process.argv.slice(2);
    try {
      if (!path || !Object.hasOwn(catalog, id)) throw Error('Usage: node tools.js <aql|drift|lag|rates|slo> <file|--demo|->');
      const source = path === '--demo' ? example(id) : require('node:fs').readFileSync(path === '-' ? 0 : path, 'utf8');
      const report = analyze(id, source);
      console.log(JSON.stringify(report, null, 2));
      process.exitCode = report.warnings.length ? 1 : 0;
    } catch (error) {
      console.error(error.message);
      process.exitCode = 2;
    }
  }
}
