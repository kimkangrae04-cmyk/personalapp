// 로컬 저장소 클라이언트. 예전 Base44 SDK(base44.entities.X.filter 등)와 같은 모양이라 화면 코드는 그대로 쓴다.
// 실제 저장은 프로그램 본체(electron/store.cjs)가 PC 폴더의 파일에 한다.
const bridge = typeof window !== 'undefined' ? window.tmLocal : null;

function need() {
  if (!bridge) throw new Error('거래 관리자 프로그램 안에서만 동작합니다.');
  return bridge;
}

function entity(name) {
  return {
    filter: (query = {}, opts = {}) => need().db('filter', name, query, opts),
    list: (opts = {}) => need().db('list', name, typeof opts === 'string' ? { sort: opts } : opts),
    get: (id) => need().db('get', name, id),
    create: (data) => need().db('create', name, data),
    bulkCreate: (list) => need().db('bulkCreate', name, list),
    update: (id, patch) => need().db('update', name, id, patch),
    delete: (id) => need().db('delete', name, id),
    deleteMany: (query) => need().db('deleteMany', name, query),
    aggregate: (opts) => need().db('aggregate', name, opts),
  };
}

const entities = new Proxy({}, { get: (_t, name) => (typeof name === 'string' ? entity(name) : undefined) });

const LOCAL_USER = { id: 'local', email: 'local', full_name: '거래 관리자', role: 'admin' };

export const base44 = {
  entities,
  auth: {
    me: async () => LOCAL_USER,
    isAuthenticated: async () => true,
    logout: () => {},
    redirectToLogin: () => {},
  },
  functions: {
    // 예전 서버 기능과 같은 응답 모양: { data }
    invoke: async (name, body) => {
      try { return { data: await need().fn(name, body) }; }
      catch (err) {
        // 프로그램 본체에서 온 오류 문구의 "Error invoking remote method ..." 앞부분을 뗀다
        const message = String(err?.message || err).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
        throw Object.assign(new Error(message), { response: { data: { error: message } } });
      }
    },
  },
  integrations: {
    Core: {
      UploadFile: async ({ file }) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        return need().upload({ name: file.name, type: file.type, bytes });
      },
    },
  },
};

export const local = bridge;
