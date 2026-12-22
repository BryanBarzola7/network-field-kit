const get = id => document.getElementById(id);
const source = get('source');
const table = document.querySelector('table');
const nav = document.querySelector('nav');
const drafts = new Map();
let current, report, revision = 0;

for (const [id, tool] of Object.entries(catalog)) {
  const link = document.createElement('a');
  link.href = '#' + id;
  link.textContent = tool.title;
  nav.append(link);
}

function clearResult(message, warning = false) {
  revision++;
  report = null;
  table.replaceChildren();
  get('status').textContent = message;
  get('status').classList.toggle('warn', warning);
  get('download').disabled = true;
}

function addRow(group, cells, tag) {
  const row = group.insertRow();
  for (const text of cells) {
    const cell = document.createElement(tag);
    cell.textContent = String(text);
    row.append(cell);
  }
}

function review() {
  clearResult('');
  try {
    report = analyze(current, source.value);
    const {columns, rows, warnings, summary} = report;
    const message = summary || (rows.length ? rows.length + ' result rows' : warnings.length ? 'No supported reads.' : 'No differences.');
    const notes = warnings.slice(0, 6);
    if (warnings.length > 6) notes.push('More warnings in the JSON report.');
    if (rows.length > 150) notes.push('Showing the first 150 rows. Save JSON for all rows.');
    get('status').textContent = [message, ...notes].join('\n');
    get('status').classList.toggle('warn', warnings.length > 0);
    addRow(table.createTHead(), columns, 'th');
    const body = table.createTBody();
    for (const row of rows.slice(0, 150)) addRow(body, row, 'td');
    get('download').disabled = false;
  } catch (error) {
    clearResult(error.message, true);
  }
}

function selectTool() {
  if (current) drafts.set(current, source.value);
  const id = location.hash.slice(1);
  current = Object.hasOwn(catalog, id) ? id : 'aql';
  const tool = catalog[current];
  document.title = tool.title + ' · Network Field Kit';
  document.querySelector('h2').textContent = tool.question;
  get('hint').textContent = tool.hint;
  get('type').textContent = current === 'aql' ? 'AQL source' : 'JSON snapshot';
  get('file').accept = current === 'aql' ? '.aql,.txt' : '.json,.txt';
  for (const link of nav.children) {
    if (link.hash === '#' + current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  source.value = drafts.get(current) ?? example(current);
  review();
}

source.oninput = () => clearResult('Input changed. Run the check to refresh.');
get('run').onclick = review;
get('restore').onclick = () => {
  source.value = example(current);
  review();
};
get('open').onclick = () => get('file').click();
get('file').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  clearResult('Reading file…');
  if (file.size > 250000) return clearResult('Choose a file under 250 KB.', true);
  const token = revision;
  try {
    const text = await file.text();
    if (revision !== token) return;
    source.value = text;
    review();
  } catch {
    if (revision === token) clearResult('Could not read that file.', true);
  }
};
get('download').onclick = () => {
  if (!report) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], {type:'application/json'}));
  link.download = current + '-review.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
window.addEventListener('hashchange', selectTool);
selectTool();
