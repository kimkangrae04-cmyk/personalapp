// 자리 비움 가리기: 정해진 시간(기본 30초) 동안 마우스 움직임·클릭·키 입력이 없으면
// 화면의 단가(금액)와 거래처를 흐리게 가린다. 가린 뒤에는 마우스를 움직여도 그대로이고,
// 창 아무 곳이나 클릭해야 풀린다(그 클릭은 버튼 등을 누르지 않고 가리기만 푼다).
// 본 창과 빠른 매입 위젯 창이 각자 따로 센다.
import { base44 } from '@/api/base44Client';

const KEY = 'tm-privacy-blur';
const DEFAULTS = { enabled: true, seconds: 30 };
export const PRIVACY_SECONDS = [15, 30, 60, 120, 300];

export function readPrivacy() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return { enabled: v?.enabled !== false, seconds: PRIVACY_SECONDS.includes(Number(v?.seconds)) ? Number(v.seconds) : DEFAULTS.seconds };
  } catch { return { ...DEFAULTS }; }
}
export function savePrivacy(next) {
  const v = { ...readPrivacy(), ...next };
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 저장 못 해도 이번 실행엔 적용 */ }
  window.dispatchEvent(new Event('tm-privacy-change'));
  return v;
}

const MARK = 'data-tm-private';
const ROOT_CLASS = 'tm-privacy';
// 금액: ₩9,500 · 9,500원 · 12,000 (천 단위 쉼표 숫자) · 그래프의 462만 · 1.2억
const MONEY = /₩\s?-?\d|\d\s*원(?![가-힣])|\d{1,3}(?:,\d{3})+|\d\s*(?:만|억)(?:\s*원)?(?![가-힣])/;
// 표 머리글이 이 말로 시작하는 열은 통째로 가린다
const PRIVATE_HEAD = /^(단가|금액|거래처|합계|매입\s?금액|가격|최저가|최근\s?단가|평균\s?단가)/;
// 입력칸: 이 이름표가 붙은 칸은 가린다
const PRIVATE_LABEL = /^(단가|금액|거래처)(?!\s*번호)/;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);

let vendorNames = [];
let vendorRe = null;
async function loadVendors() {
  try {
    const [vendors, bought, returned] = await Promise.all([
      base44.entities.Vendor.filter({}, { limit: 5000, fields: ['name'] }).catch(() => ({ items: [] })),
      base44.entities.PurchaseItem.aggregate({ groupBy: 'vendor_name' }).catch(() => ({ rows: [] })),
      base44.entities.ReturnItem.aggregate({ groupBy: 'vendor_name' }).catch(() => ({ rows: [] })),
    ]);
    const names = new Set();
    for (const v of vendors?.items || []) if (v?.name) names.add(String(v.name).trim());
    for (const r of [...(bought?.rows || []), ...(returned?.rows || [])]) if (r?.vendor_name) names.add(String(r.vendor_name).trim());
    // 한 글자 이름은 다른 글자에 너무 자주 걸려서 뺀다. 긴 이름부터 맞춘다
    vendorNames = [...names].filter((n) => n.length >= 2).sort((a, b) => b.length - a.length);
    vendorRe = vendorNames.length ? new RegExp(vendorNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')) : null;
  } catch { /* 이름을 못 읽어도 금액 가리기는 한다 */ }
}

const isPrivateText = (s) => !!s && (MONEY.test(s) || (vendorRe ? vendorRe.test(s) : false));

function markFor(el) {
  if (!el || el === document.body || el === document.documentElement) return null;
  // 그래프 글자(SVG tspan)는 text 요소째로
  if (el instanceof SVGElement) return el.closest('text') || el;
  return el;
}

function labelText(input) {
  const own = input.getAttribute('aria-label') || '';
  if (own) return own.trim();
  const label = input.labels?.[0] || input.closest('label');
  if (!label) return '';
  // 이름표 글자만(입력칸 값 제외)
  let t = '';
  for (const n of label.childNodes) {
    if (n.nodeType === 3) t += n.textContent;
    else if (n.nodeType === 1 && !n.matches('input,select,textarea') && !n.querySelector('input,select,textarea')) t += n.textContent;
  }
  return t.trim();
}

function scan() {
  const body = document.body;
  if (!body) return;
  for (const el of document.querySelectorAll(`[${MARK}]`)) el.removeAttribute(MARK);
  const mark = (el) => { const m = markFor(el); if (m && !m.closest('[data-tm-privacy-ui]')) m.setAttribute(MARK, ''); };

  // 1) 글자: 금액이나 거래처 이름이 든 글자 조각의 부모
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && !SKIP_TAGS.has(n.parentElement.tagName) && n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (isPrivateText(n.textContent)) mark(n.parentElement);

  // 2) 입력칸: 값이 금액·거래처이거나, 이름표가 단가·거래처인 칸
  for (const el of body.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]),textarea,select')) {
    const value = el.tagName === 'SELECT' ? el.selectedOptions?.[0]?.textContent || '' : el.value;
    if (el.hasAttribute('data-private') || isPrivateText(value) || PRIVATE_LABEL.test(labelText(el))) mark(el);
  }

  // 3) 표: 머리글이 단가·금액·거래처인 열 전체
  for (const table of body.querySelectorAll('table')) {
    const head = table.tHead?.rows?.[0] || table.rows?.[0];
    if (!head) continue;
    const cols = [];
    [...head.cells].forEach((c, i) => { if (PRIVATE_HEAD.test(c.textContent.trim())) cols.push(i); });
    if (!cols.length) continue;
    for (const body of table.tBodies) for (const row of body.rows) for (const i of cols) if (row.cells[i]) mark(row.cells[i]);
    if (table.tFoot) for (const row of table.tFoot.rows) for (const i of cols) if (row.cells[i]) mark(row.cells[i]);
  }

  // 4) 따로 표시해 둔 곳
  for (const el of body.querySelectorAll('[data-private]')) mark(el);
}

function injectStyle() {
  if (document.getElementById('tm-privacy-style')) return;
  const style = document.createElement('style');
  style.id = 'tm-privacy-style';
  style.textContent = `
html.${ROOT_CLASS} [${MARK}]{filter:blur(7px) !important;user-select:none !important;transition:filter .15s}
html.${ROOT_CLASS} input[${MARK}],html.${ROOT_CLASS} textarea[${MARK}],html.${ROOT_CLASS} select[${MARK}]{filter:blur(6px) !important}
.tm-privacy-badge{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;
  display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;background:rgba(19,64,110,.92);color:#fff;
  font:500 13px/1.2 Pretendard,'Malgun Gothic',sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.18)}
.tm-privacy-badge svg{width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
@media (prefers-reduced-motion: reduce){html.${ROOT_CLASS} [${MARK}]{transition:none}}`;
  document.head.appendChild(style);
}

let started = false;
export function startPrivacyBlur() {
  if (started || typeof window === 'undefined') return;
  started = true;
  injectStyle();

  let settings = readPrivacy();
  let last = Date.now();
  let on = false;
  let swallowUntil = 0;
  let observer = null;
  let raf = 0;
  let badge = null;

  const rescanSoon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (on) scan(); }); };

  const engage = async () => {
    if (on) return;
    on = true;
    await loadVendors();
    if (!on) return;
    scan();
    document.documentElement.classList.add(ROOT_CLASS);
    badge = document.createElement('div');
    badge.className = 'tm-privacy-badge';
    badge.setAttribute('data-tm-privacy-ui', '');
    badge.setAttribute('role', 'status');
    badge.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.7 9.7 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.6 6.6C4.6 7.9 3.2 9.8 2 12c1 2.5 5 7 10 7 1.6 0 3.1-.4 4.4-1.1"/></svg><span>단가·거래처를 가렸습니다 · 아무 곳이나 클릭하면 보입니다</span>';
    document.body.appendChild(badge);
    observer = new MutationObserver((list) => {
      if (list.every((m) => m.target?.closest?.('[data-tm-privacy-ui]'))) return;
      rescanSoon();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  };

  const release = () => {
    on = false;
    observer?.disconnect();
    observer = null;
    document.documentElement.classList.remove(ROOT_CLASS);
    badge?.remove();
    badge = null;
    for (const el of document.querySelectorAll(`[${MARK}]`)) el.removeAttribute(MARK);
    last = Date.now();
  };

  // 가리기 전: 움직임·클릭·키 입력·스크롤이 있으면 시간을 다시 센다
  const activity = () => { if (!on) last = Date.now(); };
  for (const type of ['mousemove', 'wheel', 'keydown', 'touchstart']) window.addEventListener(type, activity, { passive: true, capture: true });

  // 가린 뒤: 클릭(누름)만 푼다. 그 클릭은 아래 버튼·칸에 전달하지 않는다
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
  window.addEventListener('pointerdown', (e) => {
    if (on) { stop(e); swallowUntil = Date.now() + 800; release(); return; }
    activity();
  }, { capture: true });
  for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu']) {
    window.addEventListener(type, (e) => {
      if (Date.now() < swallowUntil) { stop(e); if (type === 'click' || type === 'contextmenu') swallowUntil = 0; }
    }, { capture: true });
  }

  const reload = () => { settings = readPrivacy(); if (!settings.enabled && on) release(); last = Date.now(); };
  window.addEventListener('tm-privacy-change', reload);
  window.addEventListener('storage', (e) => { if (e.key === KEY) reload(); });

  setInterval(() => {
    if (!on && settings.enabled && Date.now() - last >= settings.seconds * 1000) engage();
  }, 1000);
}
