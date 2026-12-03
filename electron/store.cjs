// 거래 관리자 로컬 저장소: 엔티티(표)마다 JSON 파일 하나. 메모리에 올려 두고, 바뀌면 잠시 뒤 안전하게(임시 파일 → 이름 바꾸기) 저장한다.
// 예전 Base44 SDK와 같은 모양으로 쓸 수 있게 filter / list / create / update / delete / bulkCreate / deleteMany / aggregate 를 제공한다.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.tables = new Map();
    this.dirty = new Set();
    this.timer = null;
  }

  file(name) {
    if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error('잘못된 표 이름: ' + name);
    return path.join(this.dir, name + '.json');
  }

  table(name) {
    if (!this.tables.has(name)) {
      let rows = [];
      try { rows = JSON.parse(fs.readFileSync(this.file(name), 'utf8')); } catch { rows = []; }
      this.tables.set(name, Array.isArray(rows) ? rows : []);
    }
    return this.tables.get(name);
  }

  markDirty(name) {
    this.dirty.add(name);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 300);
  }

  flush() {
    clearTimeout(this.timer);
    for (const name of this.dirty) {
      const target = this.file(name);
      const tmp = target + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.tables.get(name) || []));
      fs.renameSync(tmp, target);
    }
    this.dirty.clear();
  }

  names() {
    const onDisk = fs.readdirSync(this.dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    return [...new Set([...onDisk, ...this.tables.keys()])].sort();
  }

  static newId() {
    // Base44 와 비슷한 24자리 16진수(시간 + 무작위)
    return Math.floor(Date.now() / 1000).toString(16).padStart(8, '0') + crypto.randomBytes(8).toString('hex');
  }

  // ---------- 조회 ----------
  static match(row, query) {
    if (!query || typeof query !== 'object') return true;
    for (const [key, cond] of Object.entries(query)) {
      if (key === '$or') { if (!cond.some((q) => Store.match(row, q))) return false; continue; }
      if (key === '$and') { if (!cond.every((q) => Store.match(row, q))) return false; continue; }
      const v = row[key];
      if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
        for (const [op, arg] of Object.entries(cond)) {
          if (op === '$gte' && !(v !== undefined && v !== null && v >= arg)) return false;
          if (op === '$gt' && !(v !== undefined && v !== null && v > arg)) return false;
          if (op === '$lte' && !(v !== undefined && v !== null && v <= arg)) return false;
          if (op === '$lt' && !(v !== undefined && v !== null && v < arg)) return false;
          if (op === '$ne' && Store.eq(v, arg)) return false;
          if (op === '$in' && !(arg || []).some((a) => Store.eq(v, a))) return false;
          if (op === '$nin' && (arg || []).some((a) => Store.eq(v, a))) return false;
          if (op === '$exists' && (arg ? v === undefined : v !== undefined)) return false;
          if (op === '$regex' && !new RegExp(arg, cond.$options || '').test(String(v ?? ''))) return false;
        }
      } else if (!Store.eq(v, cond)) return false;
    }
    return true;
  }

  static eq(v, a) {
    if (Array.isArray(v) && !Array.isArray(a)) return v.includes(a);
    if (v === undefined || v === null) return a === undefined || a === null;
    return v === a;
  }

  static sorter(sort) {
    if (!sort) return null;
    const desc = sort.startsWith('-');
    const key = desc ? sort.slice(1) : sort;
    return (a, b) => {
      const x = a[key], y = b[key];
      let r = 0;
      if (x === y) r = 0;
      else if (x === undefined || x === null) r = 1;
      else if (y === undefined || y === null) r = -1;
      else r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return desc ? -r : r;
    };
  }

  static pick(row, fields) {
    if (!fields || !fields.length) return { ...row };
    const out = { id: row.id };
    for (const f of fields) if (f in row) out[f] = row[f];
    return out;
  }

  filter(name, query = {}, opts = {}) {
    let rows = this.table(name).filter((r) => Store.match(r, query));
    const cmp = Store.sorter(opts.sort || '-created_date');
    if (cmp) rows = rows.slice().sort(cmp);
    const start = Number(opts.cursor || opts.skip || 0) || 0;
    const limit = Math.max(1, Math.min(Number(opts.limit) || 50, 5000));
    const items = rows.slice(start, start + limit).map((r) => Store.pick(r, opts.fields));
    const end = start + items.length;
    return { items, has_more: end < rows.length, next_cursor: end < rows.length ? String(end) : null, total: rows.length };
  }

  list(name, opts = {}) {
    if (opts.distinct) {
      const set = new Set(this.table(name).map((r) => r[opts.distinct]).filter((v) => v !== undefined && v !== null && v !== ''));
      return { items: [...set] };
    }
    return this.filter(name, {}, opts);
  }

  get(name, id) {
    const row = this.table(name).find((r) => r.id === id);
    return row ? { ...row } : null;
  }

  aggregate(name, { groupBy, max = [], min = [], sum = [], query = {} } = {}) {
    const groups = new Map();
    for (const r of this.table(name)) {
      if (!Store.match(r, query)) continue;
      const k = r[groupBy];
      if (!groups.has(k)) groups.set(k, { [groupBy]: k, count: 0 });
      const g = groups.get(k);
      g.count += 1;
      for (const f of max) if (r[f] !== undefined && r[f] !== null && (g['max_' + f] === undefined || r[f] > g['max_' + f])) g['max_' + f] = r[f];
      for (const f of min) if (r[f] !== undefined && r[f] !== null && (g['min_' + f] === undefined || r[f] < g['min_' + f])) g['min_' + f] = r[f];
      for (const f of sum) g['sum_' + f] = (g['sum_' + f] || 0) + (Number(r[f]) || 0);
    }
    return { rows: [...groups.values()] };
  }

  // ---------- 쓰기 ----------
  create(name, data) {
    const now = new Date().toISOString();
    const row = { ...data, id: data?.id || Store.newId(), created_date: data?.created_date || now, updated_date: now };
    this.table(name).push(row);
    this.markDirty(name);
    return { ...row };
  }

  bulkCreate(name, list) {
    return (list || []).map((d) => this.create(name, d));
  }

  update(name, id, patch) {
    const rows = this.table(name);
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) throw new Error('기록을 찾지 못했습니다: ' + name + ' ' + id);
    const clean = { ...patch };
    delete clean.id; delete clean.created_date;
    rows[i] = { ...rows[i], ...clean, updated_date: new Date().toISOString() };
    this.markDirty(name);
    return { ...rows[i] };
  }

  delete(name, id) {
    const rows = this.table(name);
    const i = rows.findIndex((r) => r.id === id);
    if (i >= 0) { rows.splice(i, 1); this.markDirty(name); }
    return { success: true };
  }

  deleteMany(name, query) {
    const rows = this.table(name);
    const keep = rows.filter((r) => !Store.match(r, query));
    const n = rows.length - keep.length;
    this.tables.set(name, keep);
    if (n) this.markDirty(name);
    return { deleted: n };
  }

  replaceAll(name, rows) {
    this.tables.set(name, rows);
    this.markDirty(name);
  }

  dump() {
    const out = {};
    for (const n of this.names()) out[n] = this.table(n);
    return out;
  }
}

module.exports = { Store };
