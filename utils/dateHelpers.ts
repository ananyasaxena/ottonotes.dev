
export const getTodayISO = (): string => {
  // Use local time instead of UTC for accurate "Today" calculation
  const d = new Date();
  const offset = d.getTimezoneOffset() * 60000;
  const localISOTime = (new Date(d.getTime() - offset)).toISOString().slice(0, 10);
  return localISOTime;
};

export const formatDateDisplay = (isoDate: string): string => {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const currentYear = new Date().getFullYear();
  
  const options: Intl.DateTimeFormatOptions = { 
    weekday: 'long', 
    month: 'short', 
    day: 'numeric' 
  };

  if (year !== currentYear) {
    options.year = 'numeric';
  }
  
  return date.toLocaleDateString('en-US', options);
};

export const formatDateShort = (isoDate: string): string => {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
};

export const addDays = (isoDate: string, days: number): string => {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  
  const offset = date.getTimezoneOffset() * 60000;
  const localISOTime = (new Date(date.getTime() - offset)).toISOString().slice(0, 10);
  return localISOTime;
};

export const getDiffInDays = (date1: string, date2: string): number => {
    const [y1, m1, d1] = date1.split('-').map(Number);
    const [y2, m2, d2] = date2.split('-').map(Number);
    const utc1 = Date.UTC(y1, m1 - 1, d1);
    const utc2 = Date.UTC(y2, m2 - 1, d2);
    return Math.floor((utc2 - utc1) / (1000 * 60 * 60 * 24));
};

export const isPastDate = (isoDate: string): boolean => {
  return isoDate < getTodayISO();
};

export const isFutureDate = (isoDate: string): boolean => {
  return isoDate > getTodayISO();
};
