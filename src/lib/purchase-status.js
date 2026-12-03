export function calendarToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const get = type => parts.find(part=>part.type===type).value;
  return get('year')+'-'+get('month')+'-'+get('day');
}
export const isPlanned = item => item?.purchase_status === 'planned';
export const statusForDate = (date,today=calendarToday()) => date > today ? 'planned' : 'confirmed';
