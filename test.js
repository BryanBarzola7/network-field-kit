const test = require('node:test');
const assert = require('node:assert/strict');
const {analyze, example} = require('./tools');
const {compareSites, traffic, failover, budget} = require('./checks');
const {spawnSync} = require('node:child_process');
const demo = id => analyze(id, example(id));

test('AQL preserves fields, range and source labels', () => {
  const report = demo('aql');
  assert.equal(report.rows.length, 4);
  assert.equal(report.rows[0][0], 'ports');
  assert.match(report.rows[0][2], /intfOperUp, intfOperDown/);
  assert.match(report.rows[1][2], /15m/);
  assert.match(report.rows[2][2], /5 updates/);
  assert.equal(report.rows[3][1], 'LLDP neighbors');
});

test('unknown syntax is visible, never executed', () => {
  const report = analyze('aql', '# note\n`leaf:/other`\nlet x = foo()\n`leaf:/a` | foo\n`leaf:/a`{bad}');
  assert.equal(report.rows[0][1], 'Unclassified read');
  assert.equal(report.warnings.length, 3);
  assert.throws(() => analyze('aql', '  '));
});

test('a single read may cover multiple panels', () => {
  const row = analyze('aql', '`leaf:/interfaces/*/optics`{"rxPower","inErrors"}').rows[0];
  assert.match(row[1], /Optics/);
  assert.match(row[1], /Errors/);
});

test('site diff detects changes in both directions', () => {
  assert.deepEqual(demo('drift').rows.map(r => r[1]), ['vlan','up','Missing','Unexpected']);
  const {expected} = JSON.parse(example('drift'));
  assert.equal(compareSites({expected, observed:expected}).rows.length, 0);
  assert.throws(() => compareSites({expected, observed:[...expected, expected[0]]}), /Duplicate/);
});

test('a down link adds no capacity and is never failed twice', () => {
  const report = demo('lag');
  assert.equal(report.rows.length, 4);
  assert.equal(report.rows[1][3], -8);
  const input = JSON.parse(example('lag'));
  input.minLinks = 3;
  assert.equal(failover(input).rows[1][2], 0);
});

test('64-bit counters subtract before conversion and reset independently', () => {
  const rows = demo('rates').rows;
  assert.equal(rows[0][2], '800.000');
  assert.deepEqual(rows[1].slice(2), ['—', '520.000', '—']);
  assert.equal(rows[2][2], '100.000');
  const input = JSON.parse(example('rates'));
  input.samples[1].seconds = 0;
  assert.throws(() => traffic(input), /increase/);
  input.samples[0].rx = '18446744073709551616';
  assert.throws(() => traffic(input), /64 bits/);
});

test('budget uses request counts across intervals and handles exact thresholds', () => {
  const data = JSON.parse(example('slo'));
  assert.match(budget(data).summary, /Remaining: -10/);
  data.windows[1].failed = 77;
  assert.equal(budget(data).warnings.length, 0);
  assert.match(budget(data).summary, /Remaining: 0/);
  data.windows[0].failed = 999999;
  assert.throws(() => budget(data));
});

test('CLI distinguishes a clean review, warnings and bad input', () => {
  function run(id, body) {
    return spawnSync(process.execPath, [require.resolve('./tools'), id, '-'], {input:body, encoding:'utf8'});
  }
  assert.equal(run('aql', example('aql')).status, 0);
  assert.equal(run('lag', example('lag')).status, 1);
  assert.equal(run('slo', 'bad').status, 2);
});
