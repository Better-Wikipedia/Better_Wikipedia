(function exposeStats(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BetterWikiStats = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const STATS_KEY = 'betterwiki.reading-stats.v1';
  const MAX_VISITS = 5000;

  function localDay(timestamp) {
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function cleanTitle(value) {
    return String(value || '').trim().slice(0, 512);
  }

  function createReadingStatsStore(storage, clock = () => Date.now()) {
    let visits = load();

    function load() {
      try {
        const parsed = JSON.parse(storage.getItem(STATS_KEY) || '');
        if (!parsed || !Array.isArray(parsed.visits)) return [];
        return parsed.visits
          .filter((visit) =>
            visit
            && cleanTitle(visit.title)
            && Number.isFinite(visit.startedAt)
            && Number.isFinite(visit.durationMs)
          )
          .map((visit, index) => ({
            id: String(visit.id || `${visit.startedAt}-${index}`),
            title: cleanTitle(visit.title),
            startedAt: Math.max(0, visit.startedAt),
            durationMs: Math.max(0, visit.durationMs),
          }))
          .slice(-MAX_VISITS);
      } catch {
        return [];
      }
    }

    function commit() {
      storage.setItem(STATS_KEY, JSON.stringify({ version: 1, visits }));
    }

    function startVisit(title) {
      const clean = cleanTitle(title);
      if (!clean) return null;
      const startedAt = clock();
      const id = `${startedAt}-${Math.random().toString(36).slice(2, 10)}`;
      visits.push({ id, title: clean, startedAt, durationMs: 0 });
      if (visits.length > MAX_VISITS) visits = visits.slice(-MAX_VISITS);
      commit();
      return id;
    }

    function addDuration(id, durationMs) {
      const visit = visits.find((candidate) => candidate.id === id);
      const duration = Number(durationMs);
      if (!visit || !Number.isFinite(duration) || duration <= 0) return;
      visit.durationMs += Math.round(duration);
      commit();
    }

    function clear() {
      visits = [];
      commit();
    }

    function summary(reference = new Date(clock())) {
      const referenceDate = new Date(reference);
      const monthStart = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1).getTime();
      const nextMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 1).getTime();
      const monthVisits = visits.filter((visit) =>
        visit.startedAt >= monthStart && visit.startedAt < nextMonth
      );
      const dayTotals = new Map();
      const dayVisits = new Map();
      visits.forEach((visit) => {
        const day = localDay(visit.startedAt);
        dayTotals.set(day, (dayTotals.get(day) || 0) + visit.durationMs);
        dayVisits.set(day, (dayVisits.get(day) || 0) + 1);
      });

      const daysInMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0).getDate();
      const monthDays = Array.from({ length: daysInMonth }, (_, index) => {
        const date = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), index + 1);
        return { day: index + 1, durationMs: dayTotals.get(localDay(date)) || 0 };
      });
      const week = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() - 6 + index);
        return {
          label: date.toLocaleDateString('en', { weekday: 'short' }).slice(0, 2),
          date: localDay(date),
          durationMs: dayTotals.get(localDay(date)) || 0,
          visits: dayVisits.get(localDay(date)) || 0,
        };
      });
      const activity = Array.from({ length: 16 * 7 }, (_, index) => {
        const date = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() - 111 + index);
        const key = localDay(date);
        return {
          date: key,
          label: date.toLocaleDateString('en', { month: 'short', day: 'numeric' }),
          durationMs: dayTotals.get(key) || 0,
          visits: dayVisits.get(key) || 0,
        };
      });

      const streakDates = new Set(visits.map((visit) => localDay(visit.startedAt)));
      let longestStreak = 0;
      let runningStreak = 0;
      let previousDay = null;
      [...streakDates].sort().forEach((day) => {
        const timestamp = new Date(`${day}T12:00:00`).getTime();
        runningStreak = previousDay !== null && timestamp - previousDay < 36 * 60 * 60 * 1000
          ? runningStreak + 1
          : 1;
        longestStreak = Math.max(longestStreak, runningStreak);
        previousDay = timestamp;
      });

      let currentStreak = 0;
      const cursor = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate(), 12);
      if (!streakDates.has(localDay(cursor))) cursor.setDate(cursor.getDate() - 1);
      while (streakDates.has(localDay(cursor))) {
        currentStreak += 1;
        cursor.setDate(cursor.getDate() - 1);
      }

      const articles = new Map();
      monthVisits.forEach((visit) => {
        const existing = articles.get(visit.title) || { title: visit.title, visits: 0, durationMs: 0 };
        existing.visits += 1;
        existing.durationMs += visit.durationMs;
        articles.set(visit.title, existing);
      });

      return {
        totalMs: monthVisits.reduce((total, visit) => total + visit.durationMs, 0),
        visits: monthVisits.length,
        uniqueArticles: new Set(monthVisits.map((visit) => visit.title)).size,
        currentStreak,
        longestStreak,
        week,
        monthDays,
        activity,
        topArticles: [...articles.values()]
          .sort((a, b) => b.durationMs - a.durationMs || b.visits - a.visits)
          .slice(0, 5),
      };
    }

    return { addDuration, clear, startVisit, summary };
  }

  return { STATS_KEY, createReadingStatsStore, localDay };
});
