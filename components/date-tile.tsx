import { dateParts, type Category } from '@/lib/event-options';

export function DateTile({ date, category }: { date: Date; category: Category }) {
  const { day, month } = dateParts(date);
  return <span className={`date-tile ${category}`} aria-hidden="true"><b>{day}</b>{month}</span>;
}
