// 사용자 닉네임: PC마다 한 사람. 매입·반품을 새로 적으면 누가 적었는지(entered_by)가 붙고,
// 닉네임과 색은 함께 쓰는 표(UserProfile)에 두어 사업장 공유 중인 모든 PC에서 같은 이름표로 보인다.
import { useQuery } from '@tanstack/react-query';
import { base44, local } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';

export const NICK_COLORS = ['#13406E', '#1F7A4D', '#C2410C', '#7C3AED', '#BE185D', '#0E7490', '#A16207', '#4B5563'];

export async function getMyProfile() {
  return (await local?.profile?.get?.()) || null;
}

export async function saveMyProfile({ nickname, color }) {
  const p = await local.profile.set({ nickname, color });
  const found = await base44.entities.UserProfile.filter({ profile_id: p.id }, { limit: 1 });
  const data = { profile_id: p.id, nickname: p.nickname, color: p.color };
  if (found?.items?.[0]) await base44.entities.UserProfile.update(found.items[0].id, data);
  else await base44.entities.UserProfile.create(data);
  queryClientInstance.invalidateQueries({ queryKey: ['user-profiles'] });
  queryClientInstance.invalidateQueries({ queryKey: ['my-profile'] });
  return p;
}

export function useMyProfile() {
  return useQuery({ queryKey: ['my-profile'], queryFn: getMyProfile, staleTime: Infinity });
}

/** profile_id → { nickname, color } */
export function useProfiles() {
  return useQuery({
    queryKey: ['user-profiles'],
    queryFn: async () => {
      const res = await base44.entities.UserProfile.filter({}, { limit: 500 });
      return Object.fromEntries((res?.items || []).map((p) => [p.profile_id, { nickname: p.nickname || '', color: p.color || '' }]));
    },
    staleTime: 60_000,
  });
}

/** 기록에 붙은 입력자 → 지금의 닉네임·색(바꿨으면 바뀐 이름으로), 없으면 적을 때의 이름 */
export function whoOf(item, profiles) {
  if (!item?.entered_by) return null;
  const now = profiles?.[item.entered_by];
  const nickname = now?.nickname || item.entered_by_name || '';
  if (!nickname) return null;
  return { nickname, color: now?.color || item.entered_by_color || NICK_COLORS[0] };
}

/** 닉네임이 있는데 함께 쓰는 표에 아직 없으면(새로 본점에 연결했을 때 등) 넣어 둔다 */
export async function ensureMyProfileRecord() {
  const p = await getMyProfile();
  if (!p?.nickname) return;
  const found = await base44.entities.UserProfile.filter({ profile_id: p.id }, { limit: 1 });
  const row = found?.items?.[0];
  if (row && row.nickname === p.nickname && row.color === p.color) return;
  const data = { profile_id: p.id, nickname: p.nickname, color: p.color };
  if (row) await base44.entities.UserProfile.update(row.id, data); else await base44.entities.UserProfile.create(data);
  queryClientInstance.invalidateQueries({ queryKey: ['user-profiles'] });
}
