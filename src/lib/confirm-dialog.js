// 프로그램 테마에 맞춘 확인 창. 브라우저 기본 창(window.confirm·alert) 대신 쓴다.
// 화면(ConfirmHost)이 레이아웃에 한 번 등록한다. 등록 전이면 브라우저 기본 창으로 대신한다.
let host = null;
export function registerConfirmHost(fn) { host = fn; return () => { if (host === fn) host = null; }; }

/**
 * await confirmDialog('삭제할까요?') 또는
 * await confirmDialog({ title, description, body, confirmLabel, cancelLabel, tone: 'danger'|'warning'|'default' })
 * → 확인하면 true
 */
export function confirmDialog(input) {
  const opts = typeof input === 'string' ? { title: input } : { ...input };
  if (!opts.tone) opts.tone = /삭제|지울|비울|풀까요|취소할까요/.test(opts.title + ' ' + (opts.description || '')) ? 'danger' : 'default';
  if (!host) return Promise.resolve(window.confirm([opts.title, opts.description].filter(Boolean).join('\n\n')));
  return new Promise((resolve) => host({ ...opts, resolve }));
}

/** 알림만 하는 창(확인 버튼 하나) */
export function alertDialog(input) {
  const opts = typeof input === 'string' ? { title: input } : { ...input };
  if (!host) { window.alert([opts.title, opts.description].filter(Boolean).join('\n\n')); return Promise.resolve(true); }
  return new Promise((resolve) => host({ tone: 'default', ...opts, alertOnly: true, resolve }));
}
