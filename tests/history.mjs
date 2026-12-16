import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sync = JSON.parse(read('workflows/CourseSync000001.json')).nodes;
const report = JSON.parse(read('workflows/CourseReport0001.json')).nodes;

// Берём код прямо из узлов n8n, чтобы тест не дублировал логику синхронизации.
const prepare = new Function('$input', sync[2].parameters.jsCode);
const makeCsv = new Function('$input', report[2].parameters.jsCode);
const docker = (args, input) => execFileSync('docker', args, { input, encoding: 'utf8' }).trim();

// У тестовой БД нет открытых портов и доступа к томам учебного проекта.
const id = docker(['run', '--rm', '-d', '--network', 'none',
  '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:16-alpine']);
const sql = query => docker(['exec', '-i', id, 'psql', '-U', 'postgres',
  '-XAtq', '-v', 'ON_ERROR_STOP=1'], query);

function part(code, quantity) {
  return {
    spareCode: code, spareName: 'Крепёж', spareDescription: 'Болт; "М6"',
    spareType: 'BRAKE', spareStatus: 'AVAILABLE', price: '22.00',
    quantity, updatedAt: '2026-11-30T12:00:00'
  };
}

function load(...pages) {
  const input = { all: () => pages.map(body => ({ json: { body } })) };
  const [{ json: { spares } }] = prepare(input);
  const data = spares.replaceAll("'", "''");
  return sql(`PREPARE save_parts(jsonb) AS ${sync[3].parameters.query}
              EXECUTE save_parts('${data}');`);
}

function exportCsv() {
  const spares = JSON.parse(sql(report[1].parameters.query));
  return makeCsv({ first: () => ({ json: { spares } }) })[0].json.csv;
}

try {
  for (let attempt = 0; attempt < 60; attempt++) {
    const ready = spawnSync('docker', ['exec', id, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']);
    if (ready.status === 0) break;
    if (attempt === 59) throw new Error('PostgreSQL не запустился за 15 секунд');
    await wait(250);
  }
  sql(read('schema.sql'));
  assert.throws(exportCsv, /нет деталей/);
  assert.throws(() => load([]), /пустой список/);
  assert.throws(() => load([part('A', 1)], [part('A', 2)]), /повторился/);

  // A исчезла из CMS, у B изменилось количество, C появилась во втором периоде.
  assert.equal(load([part('A', 1)], [part('B', 2)], []), '2');
  const second = [part('B', 9), part('C', 3)];
  assert.equal(load(second), '2');
  const csv = exportCsv();
  assert.equal(load(second), '2');
  assert.equal(exportCsv(), csv);
  const expected = [['A', 1], ['B', 9], ['C', 3]].map(([code, count]) => {
    return `${code};Крепёж;"Болт; ""М6""";BRAKE;AVAILABLE;22.00;${count};2026-11-30T12:00:00\n`;
  }).join('');
  assert.equal(csv, expected);
  console.log('Оба периода прошли проверку. В CSV три детали без дублей.');
} finally {
  docker(['rm', '-f', id]);
}
