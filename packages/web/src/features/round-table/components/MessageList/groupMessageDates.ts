export function localDayKey(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatMessageDayLabel(
  isoDate: string,
  now: Date,
  locale: string,
  labels: { today: string; yesterday: string },
): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return labels.today;

  const targetKey = localDayKey(isoDate);
  const todayKey = localDayKey(now.toISOString());
  if (targetKey === todayKey) return labels.today;

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (targetKey === localDayKey(yesterday.toISOString())) return labels.yesterday;

  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "long",
    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  }).format(date);
}
