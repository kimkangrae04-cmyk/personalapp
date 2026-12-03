// 서버 함수(엑셀 양식 만들기 등)를 프로그램 안에서 실행한다. 각 함수는 <이름>/entry.mjs.
const path = require('path');
const { pathToFileURL } = require('url');

const ALLOWED = ['cartFormExport', 'purchaseLedgerExport'];
const cache = new Map();

async function load(name) {
  if (!cache.has(name)) {
    const stub = await import(pathToFileURL(path.join(__dirname, 'sdk-stub.mjs')).href);
    const mod = await import(pathToFileURL(path.join(__dirname, name, 'entry.mjs')).href);
    cache.set(name, { stub, handler: mod.default });
  }
  return cache.get(name);
}

async function run(name, body, { store, templates }) {
  if (!ALLOWED.includes(name)) throw new Error('지원하지 않는 기능: ' + name);
  const { stub, handler } = await load(name);
  stub.setStore(store);
  stub.setTemplateLoader(templates ? templates.read : null);
  const req = { json: async () => body, headers: new Map(), method: 'POST' };
  const res = await handler(req);
  const data = await res.json();
  if (res.status && res.status >= 400) throw new Error(data?.error || '실행하지 못했습니다.');
  return data;
}

module.exports = { run, ALLOWED };
