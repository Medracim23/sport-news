/**
 * تنسيق التواريخ بالعربية مع أرقام واضحة (1، 2، 3) كما هو متعارف عليه في الصحف الرياضية الجزائرية.
 */
export function formatArabicDate(isoDate: string, includeWeekday = false): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  try {
    return new Intl.DateTimeFormat("ar-DZ-u-nu-latn", {
      timeZone: "Africa/Algiers",
      ...(includeWeekday ? { weekday: "long" } : {}),
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(d);
  } catch {
    return isoDate.slice(0, 10);
  }
}

export function formatShortDate(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  try {
    return new Intl.DateTimeFormat("ar-DZ-u-nu-latn", {
      timeZone: "Africa/Algiers",
      day: "numeric",
      month: "short",
    }).format(d);
  } catch {
    return isoDate.slice(0, 10);
  }
}

export function todayArabicLong(): string {
  return formatArabicDate(new Date().toISOString(), true);
}
