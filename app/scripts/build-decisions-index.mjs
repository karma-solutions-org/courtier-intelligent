// Writes the index of docs/decisions/README.md from the decision files, so a
// decision's title, status and apps are written once, in its own file (D-03):
//
//   node scripts/build-decisions-index.mjs (from app/)           rewrites the index
//   node scripts/build-decisions-index.mjs (from app/) --check   fails when it is out of date
//
// The table is formatted with the repository's Prettier config, so the file it
// writes passes `format:check` as is.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';

const _DIR = '../docs/decisions';
const _README = join(_DIR, 'README.md');
const _START = '<!-- index:start -->';
const _END = '<!-- index:end -->';
const _STATUSES = /^(Acceptée|En place|Remplacée par D-\d\d)$/;

function _field(text, file, name) {
  const match = new RegExp(`^- \\*\\*${name} :\\*\\* (.+)$`, 'm').exec(text);
  if (!match) {
    throw new Error(`${file}: no "${name}" field`);
  }
  return match[1].trim();
}

function _row(file) {
  const text = readFileSync(join(_DIR, file), 'utf8');
  const heading = /^# (D-\d\d) — (.+)$/m.exec(text);
  if (!heading || !file.startsWith(`${heading[1]}-`)) {
    throw new Error(`${file}: its first line must be "# D-xx — <title>", D-xx as in its name`);
  }
  const status = _field(text, file, 'Statut');
  if (!_STATUSES.test(status)) {
    throw new Error(`${file}: status "${status}" n'est pas Acceptée, En place ou Remplacée par D-xx`);
  }
  const [, number, title] = heading;
  return `| ${number} | [${title.replaceAll('|', '\\|')}](${file}) | ${status} | ${_field(text, file, "S'applique à")} |`;
}

const _files = readdirSync(_DIR)
  .filter((file) => /^D-\d\d-.+\.md$/.test(file))
  .sort();
const _table = [
  '| D | Décision | Statut | S\'applique à |',
  '| --- | --- | --- | --- |',
  ..._files.map(_row),
].join('\n');

const _current = readFileSync(_README, 'utf8');
const _start = _current.indexOf(_START);
const _end = _current.indexOf(_END);
if (_start < 0 || _end < _start) {
  throw new Error(`${_README} must hold the markers ${_START} and ${_END}`);
}
const _next = await format(
  `${_current.slice(0, _start + _START.length)}\n\n${_table}\n\n${_current.slice(_end)}`,
  { ...(await resolveConfig(_README)), filepath: _README },
);

if (process.argv.includes('--check')) {
  if (_next !== _current) {
    console.error(`${_README} is out of date: run npm run docs:index from app/`);
    process.exit(1);
  }
} else if (_next !== _current) {
  writeFileSync(_README, _next);
  console.log(`${_README}: index of ${_files.length} decisions written`);
}
