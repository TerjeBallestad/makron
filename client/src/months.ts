// Months as the server writes them: "2026-12".
import MK from './i18n';

export const thisMonth = () => MK.todayStr().slice(0, 7);

export function addMonths(month: string, count: number): string {
  const [year, number] = month.split('-').map(Number);
  return MK.dateStr(new Date(year, number - 1 + count, 1)).slice(0, 7);
}

export const firstDay = (month: string) => month + '-01';
export const lastDay = (month: string) => MK.addDays(firstDay(addMonths(month, 1)), -1);
