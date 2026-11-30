import { createServer } from 'node:http';

const makeSpare = (code, quantity = code) => ({
  spareCode: `SPARE-${code}`,
  spareName: `Деталь ${code}`,
  spareDescription: code === 3 ? 'Описание; с разделителем' : `Описание ${code}`,
  spareType: 'BRAKE',
  spareStatus: 'AVAILABLE',
  price: '22.00',
  quantity,
  updatedAt: '2026-11-30T14:53:45.751668',
});

const periodOne = Array.from({ length: 12 }, (_, index) => makeSpare(index + 1));
const periodTwo = [...periodOne.slice(2), makeSpare(2, 99), makeSpare(13)];
const periods = { demo1: periodOne, demo2: periodTwo };
const tokens = { 'Bearer demo-token-1': 'demo1', 'Bearer demo-token-2': 'demo2' };
const expectedCountAfterSync = { demo1: 12, demo2: 13 };
const results = new Map();

function respond(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://mock');
  const route = `${request.method} ${url.pathname}`;
  const auth = request.headers.authorization ?? '';
  if (route === 'POST /auth/token') {
    const { username, password } = JSON.parse(await readBody(request));
    if (!Object.hasOwn(periods, username) || password !== 'demo') return respond(response, 403, {});
    return respond(response, 200, { token: `demo-token-${username.at(-1)}`, validUntil: 0 });
  }
  if (route === 'GET /cms/spares') {
    const match = auth.match(/^Basic (.+)$/);
    const credential = match ? Buffer.from(match[1], 'base64').toString('utf8') : '';
    const [username, password] = credential.split(':');
    if (!Object.hasOwn(periods, username) || password !== 'demo') return respond(response, 403, {});
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = Number(url.searchParams.get('size') ?? 10);
    if (!Number.isInteger(page) || page < 0 || size !== 10) return respond(response, 400, {});
    return respond(response, 200, periods[username].slice(page * size, (page + 1) * size));
  }
  if (route === 'POST /report/csv') {
    const username = tokens[auth];
    if (!username) return respond(response, 403, {});
    if (!request.headers['content-type']?.startsWith('text/csv')) return respond(response, 415, {});
    const csv = await readBody(request);
    const rows = csv.trimEnd().split('\n');
    const expected = Array.from({ length: expectedCountAfterSync[username] }, (_, index) => {
      const code = index + 1;
      const quantity = username === 'demo2' && code === 2 ? 99 : code;
      const record = makeSpare(code, quantity);
      if (code === 3) record.spareDescription = '"Описание; с разделителем"';
      return Object.values(record).join(';');
    });
    if (rows.length !== expected.length || expected.some((row) => !rows.includes(row))) {
      return respond(response, 422, { expectedRows: expected.length, actualRows: rows.length });
    }
    const result = { studentId: 37, result: 5, period: Number(username.at(-1)), lastSyncMessage: 'Демо: CSV прошёл проверку' };
    results.set(37, result);
    return respond(response, 200, result);
  }
  const resultMatch = url.pathname.match(/^\/students\/(\d+)\/results$/);
  if (request.method === 'GET' && resultMatch) {
    const result = results.get(Number(resultMatch[1]));
    return respond(response, result ? 200 : 404, result ?? {});
  }
  return respond(response, 404, {});
}).listen(3000, '0.0.0.0');
