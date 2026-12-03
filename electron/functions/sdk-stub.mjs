// 예전 서버 함수(Deno)가 쓰던 createClientFromRequest 대신: 프로그램 저장소를 그대로 쓴다.
let store = null;
export function setStore(s) { store = s; }
// 회사 엑셀 양식은 코드에 넣지 않고 PC(설정 → 엑셀 양식)에 저장된 파일을 읽는다.
let templateLoader = () => null;
export function setTemplateLoader(fn) { templateLoader = typeof fn === 'function' ? fn : () => null; }
export function getTemplate(key) { return templateLoader(key); }
function entity(name) {
  return {
    filter: async (q = {}, o = {}) => store.filter(name, q, o),
    list: async (o = {}) => store.list(name, o),
    get: async (id) => store.get(name, id),
    create: async (d) => store.create(name, d),
    bulkCreate: async (l) => store.bulkCreate(name, l),
    update: async (id, p) => store.update(name, id, p),
    delete: async (id) => store.delete(name, id),
  };
}
const client = {
  auth: { me: async () => ({ id: 'local', email: 'local', role: 'admin' }) },
  entities: new Proxy({}, { get: (_t, n) => entity(String(n)) }),
};
client.asServiceRole = client;
export function createClientFromRequest() { return client; }
