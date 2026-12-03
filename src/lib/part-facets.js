// 부품 분류(패싯): 부품 종류(볼트·너트…, 하나) × 장착 부위(엔진·휠…, 여러 개).

export const FACET_KINDS = { type: '부품 종류', system: '장착 부위' };

// 처음 쓸 때 넣는 추천 목록. 키워드는 부품명에서 자동 제안할 때 쓴다(설정에서 고칠 수 있음).
export const DEFAULT_TYPES = [
  ['볼트', 'bolt, 스터드, stud, 휠볼트, 허브볼트'],
  ['너트', 'nut, 휠너트, 락너트'],
  ['와셔', 'washer, 와샤'],
  ['스크류', 'screw, 나사, 피스'],
  ['클립·리벳', 'clip, 클립, rivet, 리벳, 파스너, fastener'],
  ['가스켓', 'gasket, 개스킷, 가스킷, 개스켓'],
  ['오링', 'o-ring, oring, o링, 오-링'],
  ['오일씰', 'seal, 씰, 오일실'],
  ['호스', 'hose'],
  ['파이프', 'pipe, 튜브, tube, 라인'],
  ['필터', 'filter, 엘리먼트, element'],
  ['센서', 'sensor, 센서'],
  ['벨트', 'belt, 체인, chain'],
  ['베어링', 'bearing'],
  ['부싱·마운트', 'bushing, 부싱, 부시, mount, 마운트, 미미'],
  ['브라켓', 'bracket, 브래킷, 브라킷'],
  ['패드·라이닝', 'pad, 패드, lining, 라이닝, 브레이크슈'],
  ['디스크·드럼', 'disc, disk, 디스크, rotor, 로터, drum, 드럼'],
  ['램프·전구', 'lamp, 램프, bulb, 전구, light, 라이트, led'],
  ['퓨즈·릴레이', 'fuse, 퓨즈, relay, 릴레이'],
  ['스위치', 'switch, 스위치'],
  ['커넥터·배선', 'connector, 커넥터, harness, 하네스, 배선, wire'],
  ['오일·케미컬', 'oil, 오일, fluid, coolant, 부동액, 냉각수, 그리스, grease'],
];

export const DEFAULT_SYSTEMS = [
  ['엔진', 'engine, 엔진, 실린더, cylinder, 헤드, crank, 크랭크, cam, 캠샤프트, 캠축, 피스톤, piston, 밸브, valve, 타이밍'],
  ['흡기·배기', 'intake, 흡기, exhaust, 배기, 머플러, muffler, manifold, 매니폴드, dpf, 촉매, egr'],
  ['터보', 'turbo, 터보'],
  ['연료', 'fuel, 연료, injector, 인젝터, 연료펌프'],
  ['냉각', 'radiator, 라디에이터, 워터펌프, water pump, thermostat, 써모스탯, 서모스탯, coolant, 냉각, 팬'],
  ['윤활', '오일팬, oil pan, oil filter, 오일필터, 오일 쿨러, oil cooler'],
  ['변속기·클러치', 'transmission, 미션, gearbox, 변속기, clutch, 클러치, dsg, cvt'],
  ['구동계', 'drive shaft, 드라이브샤프트, 등속, cv joint, 디퍼렌셜, differential, 프로펠러, 트랜스퍼'],
  ['서스펜션', 'suspension, 서스펜션, shock, 쇼바, 쇼크, strut, 스트럿, 로워암, 어퍼암, control arm, 스프링, spring, 스테빌, stabilizer, 링크'],
  ['조향', 'steering, 스티어링, 조향, 타이로드, tie rod, 스티어링랙, rack, 핸들'],
  ['브레이크', 'brake, 브레이크, caliper, 캘리퍼, abs'],
  ['휠·타이어', 'wheel, 휠, hub, 허브, tire, tyre, 타이어'],
  ['전장', 'alternator, 알터네이터, 발전기, starter, 스타터, 시동모터, battery, 배터리, ecu, 모듈, module'],
  ['공조', 'a/c, 에어컨, aircon, compressor, 컴프레서, heater, 히터, blower, 블로워, 콘덴서, 에바'],
  ['차체·외장', 'door, 도어, bumper, 범퍼, fender, 펜더, mirror, 미러, hood, 본넷, 보닛, 트렁크, 그릴'],
  ['실내', 'seat, 시트, dash, 대시, 실내, interior, 콘솔, 매트'],
];

const clean = (v) => String(v ?? '').trim();
export const facetKey = (v) => clean(v).normalize('NFKC').toLocaleLowerCase().replace(/[\s.\-_/·,()]+/g, '');

export function parseKeywords(text) {
  const seen = new Set(), out = [];
  for (const raw of Array.isArray(text) ? text : String(text ?? '').split(/[,\n]/)) {
    const v = clean(raw).slice(0, 40), k = facetKey(v);
    if (!v || !k || seen.has(k)) continue;
    seen.add(k); out.push(v);
  }
  return out.slice(0, 40);
}

export const defaultFacetRows = () => [
  ...DEFAULT_TYPES.map(([name, kw], i) => ({ kind: 'type', name, keywords: parseKeywords(kw), sort_order: i })),
  ...DEFAULT_SYSTEMS.map(([name, kw], i) => ({ kind: 'system', name, keywords: parseKeywords(kw), sort_order: i })),
];

export function sortFacets(list) {
  return [...(list || [])].sort((a, b) => (Number(a.sort_order ?? 9999) - Number(b.sort_order ?? 9999)) || clean(a.name).localeCompare(clean(b.name), 'ko'));
}

/** 같은 종류에서 이름(구분자·대소문자 무시)이 같은 항목 찾기 */
export function findFacet(list, kind, name) {
  const k = facetKey(name);
  return k ? (list || []).find((f) => f.kind === kind && facetKey(f.name) === k) || null : null;
}

// 키워드가 부품명 어디에서 끝나는지(가장 뒤). 한국어·영어 부품명은 뒤에 오는 말이 부품의 정체인 경우가 많다
// (예: "휠 볼트 와셔" → 와셔, "브레이크 패드 센서" → 센서). 위치는 구분자를 뺀 글자 수로 센다.
const spaced = (v) => clean(v).normalize('NFKC').toLocaleLowerCase().replace(/[\s.\-_/·,()]+/g, ' ').trim();
const escapeRe = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function lastMatch(text, facet) {
  // text: { spaced, compact }
  let best = null;
  for (const word of [facet.name, ...(facet.keywords || [])]) {
    const k = facetKey(word);
    if (!k) continue;
    let end = -1;
    if (/^[a-z0-9]+$/.test(k) && k.length <= 4) {
      // 영어 짧은 단어(nut, pad, hub…)는 단어 경계가 맞을 때만 인정 (walnut, padding 제외)
      const re = new RegExp('(^|[^a-z])' + escapeRe(k) + '(?=[^a-z]|$)', 'g');
      let m;
      while ((m = re.exec(text.spaced))) { const stop = m.index + m[0].length; end = text.spaced.slice(0, stop).replace(/ /g, '').length; re.lastIndex = m.index + 1; }
    } else {
      const at = text.compact.lastIndexOf(k);
      if (at >= 0) end = at + k.length;
    }
    if (end < 0) continue;
    if (!best || end > best.end || (end === best.end && k.length > best.len)) best = { end, len: k.length };
  }
  return best;
}

/**
 * 부품명·품번 등에서 분류를 제안한다. facets: [{id?, kind, name, keywords}]
 * 반환: { type: facet|null, systems: facet[] }
 */
export function suggestFacets(texts, facets) {
  const raw = (Array.isArray(texts) ? texts : [texts]).map(clean).filter(Boolean).join(' ');
  const text = { spaced: spaced(raw), compact: facetKey(raw) };
  if (!text.compact) return { type: null, systems: [] };
  let type = null, typeHit = null;
  for (const f of (facets || []).filter((f) => f.kind === 'type')) {
    const hit = lastMatch(text, f);
    if (hit && (!typeHit || hit.end > typeHit.end || (hit.end === typeHit.end && hit.len > typeHit.len))) { type = f; typeHit = hit; }
  }
  const systems = [];
  for (const f of sortFacets((facets || []).filter((f) => f.kind === 'system'))) {
    if (lastMatch(text, f)) systems.push(f);
  }
  return { type, systems: systems.slice(0, 3) };
}

/**
 * 부품 목록에서 분류별 개수. getType(part)→typeId|'' , getSystems(part)→[ids]
 * 반환: { types: Map(typeId|'none' → n), systems: Map(systemId|'none' → n) } — systems 는 typeId 로 좁힌 결과
 */
export function facetCounts(parts, { getType, getSystems, typeId = '' } = {}) {
  const types = new Map(), systems = new Map();
  for (const p of parts || []) {
    const t = getType(p) || 'none';
    types.set(t, (types.get(t) || 0) + 1);
    if (typeId && t !== typeId) continue;
    const list = getSystems(p) || [];
    if (!list.length) systems.set('none', (systems.get('none') || 0) + 1);
    for (const s of new Set(list)) systems.set(s, (systems.get(s) || 0) + 1);
  }
  return { types, systems };
}

// ── 비슷한 부품에서 배우는 제안 ──
// 이미 분류된 부품 중 부품명(단어·글자 묶음)과 부품 번호(같은 제조사, 앞자리)가 비슷한 부품의 분류를 모아 제안한다.
// 좌·우·상·하 같은 위치 말은 빼고 비교한다(코너범퍼 L/H 와 R/H 는 같은 분류로 본다).
const POSITION_WORDS = new Set(['l', 'r', 'h', 'lh', 'rh', 'left', 'right', 'upper', 'lower', 'front', 'rear', 'fr', 'rr', 'up', 'lo', 'x', 's', 'xs',
  '상', '하', '좌', '우', '좌측', '우측', '앞', '뒤', '전', '후', '중', '상단', '하단', '고상', '저상', '1차', '2차', '3차']);
function nameGrams(text) {
  const grams = new Set();
  for (const raw of String(text ?? '').normalize('NFKC').toLocaleLowerCase().split(/[\s/·,().\-_+]+/)) {
    const t = raw.trim();
    if (!t || POSITION_WORDS.has(t) || /^\d+$/.test(t)) continue;
    if (t.length >= 2) grams.add('w:' + t);
    if (/[가-힣]/.test(t)) for (let i = 0; i < t.length - 1; i++) grams.add('b:' + t.slice(i, i + 2));
  }
  return grams;
}
const digitsOf = (v) => String(v ?? '').replace(/[^0-9a-z]/gi, '').toLowerCase();

/** 두 부품의 비슷한 정도(0~1.25): 부품명 자카드 유사도 + 같은 제조사·번호 앞자리 보너스 */
export function partSimilarity(a, b, gramsA = nameGrams(a.name), gramsB = nameGrams(b.name)) {
  let inter = 0;
  for (const g of gramsA) if (gramsB.has(g)) inter++;
  const union = gramsA.size + gramsB.size - inter;
  let score = union ? inter / union : 0;
  const na = digitsOf(a.number), nb = digitsOf(b.number);
  if (na.length >= 5 && nb.length >= 5 && String(a.manufacturer || '').trim().toLowerCase() === String(b.manufacturer || '').trim().toLowerCase()) {
    let p = 0;
    while (p < na.length && p < nb.length && na[p] === nb[p]) p++;
    if (p >= 4) score += 0.25 * Math.min(1, p / Math.min(na.length, nb.length));
  }
  return score;
}

/**
 * target: { key?, name, number, manufacturer }
 * examples: [{ key, name, number, manufacturer, type, systems: [] }] — type·systems 는 이름이든 ID 든 같은 방식으로
 * 반환: { type: { value, score } | null, systems: [{ value, score }], basis: [이름] }
 */
export function suggestFromSimilar(target, examples, { minScore = 0.34, top = 5, need = 0.4 } = {}) {
  const gramsT = nameGrams(target.name);
  if (!gramsT.size && digitsOf(target.number).length < 5) return { type: null, systems: [], basis: [] };
  const scored = [];
  for (const ex of examples || []) {
    if (!ex || (target.key && ex.key === target.key) || (!ex.type && !(ex.systems || []).length)) continue;
    const s = partSimilarity(target, ex, gramsT, ex._grams || (ex._grams = nameGrams(ex.name)));
    if (s >= minScore) scored.push({ ex, s });
  }
  scored.sort((a, b) => b.s - a.s);
  const best = scored.slice(0, top);
  const typeScore = new Map(), sysScore = new Map();
  for (const { ex, s } of best) {
    if (ex.type) typeScore.set(ex.type, (typeScore.get(ex.type) || 0) + s);
    for (const v of new Set(ex.systems || [])) sysScore.set(v, (sysScore.get(v) || 0) + s);
  }
  const typeTop = [...typeScore].sort((a, b) => b[1] - a[1])[0];
  return {
    type: typeTop && typeTop[1] >= need ? { value: typeTop[0], score: typeTop[1] } : null,
    systems: [...sysScore].filter(([, s]) => s >= need).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([value, score]) => ({ value, score })),
    basis: best.slice(0, 3).map(({ ex }) => ex.name).filter(Boolean),
  };
}
