function calculateNextDue(type, timeStr, day, date, fromDate) {
  if (!timeStr) return null;
  const [hours, minutes] = timeStr.split(':').map(Number);
  const now = fromDate || new Date();
  const due = new Date(now);
  due.setHours(hours, minutes, 0, 0);

  if (type === 'daily') {
    if (due <= now) due.setDate(due.getDate() + 1);
    return due;
  }
  if (type === 'weekly') {
    const currentDay = due.getDay();
    let daysUntil = day - currentDay;
    if (daysUntil <= 0) daysUntil += 7;
    due.setDate(due.getDate() + daysUntil);
    if (due <= now) due.setDate(due.getDate() + 7);
    return due;
  }
  if (type === 'monthly') {
    due.setDate(date);
    if (due <= now) due.setMonth(due.getMonth() + 1);
    if (due.getDate() !== date) due.setDate(0); // last day of month
    return due;
  }
  return null;
}

module.exports = { calculateNextDue };