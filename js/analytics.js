// Type&Write - Writing Analytics & Progress Tracker (Time, Added, Deleted, Goals)

import { countWords } from "./config.js";

const STORAGE_KEY_STATS = "typewrite_analytics_v1";

export class AnalyticsTracker {
  constructor({ auth }) {
    this.auth = auth;
    this.activeSessionTimer = null;
    this.lastInputTime = 0;
    this.stats = this.loadStats();

    // Start background second ticker to record active typing time
    this.ticker = setInterval(() => this.tick(), 1000);
  }

  getUserKey() {
    const user = this.auth.getCurrentUser();
    return user ? user.email : "guest";
  }

  loadStats() {
    try {
      const data = localStorage.getItem(STORAGE_KEY_STATS);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      console.warn("Could not load stats:", e);
      return {};
    }
  }

  saveStats() {
    try {
      localStorage.setItem(STORAGE_KEY_STATS, JSON.stringify(this.stats));
    } catch (e) {
      console.error("Could not save stats:", e);
    }
  }

  getTodayString() {
    return new Date().toISOString().slice(0, 10);
  }

  getUserStats() {
    const key = this.getUserKey();
    if (!this.stats[key]) {
      this.stats[key] = {
        totalActiveSeconds: 0,
        totalWordsAdded: 0,
        totalWordsDeleted: 0,
        totalKeystrokes: 0,
        days: {}, // "YYYY-MM-DD": { added, deleted, seconds }
        sessions: {}, // sessionId: { activeSeconds, added, deleted }
      };
    }
    return this.stats[key];
  }

  tick() {
    const now = Date.now();
    // Consider active if user typed within last 30 seconds
    if (this.lastInputTime && now - this.lastInputTime < 30000) {
      const uStats = this.getUserStats();
      uStats.totalActiveSeconds = (uStats.totalActiveSeconds || 0) + 1;

      const today = this.getTodayString();
      if (!uStats.days[today]) {
        uStats.days[today] = { added: 0, deleted: 0, seconds: 0 };
      }
      uStats.days[today].seconds += 1;

      if (this.currentSessionId) {
        if (!uStats.sessions[this.currentSessionId]) {
          uStats.sessions[this.currentSessionId] = {
            activeSeconds: 0,
            added: 0,
            deleted: 0,
          };
        }
        uStats.sessions[this.currentSessionId].activeSeconds += 1;
      }

      this.saveStats();
    }
  }

  setCurrentSession(sessionId) {
    this.currentSessionId = sessionId;
  }

  trackInput(prevText, newText, sessionId) {
    this.lastInputTime = Date.now();
    if (sessionId) this.currentSessionId = sessionId;

    const prevWords = countWords(prevText);
    const newWords = countWords(newText);
    const uStats = this.getUserStats();
    uStats.totalKeystrokes = (uStats.totalKeystrokes || 0) + 1;

    const today = this.getTodayString();
    if (!uStats.days[today]) {
      uStats.days[today] = { added: 0, deleted: 0, seconds: 0 };
    }

    if (sessionId && !uStats.sessions[sessionId]) {
      uStats.sessions[sessionId] = { activeSeconds: 0, added: 0, deleted: 0 };
    }

    if (newWords > prevWords) {
      const diff = newWords - prevWords;
      uStats.totalWordsAdded = (uStats.totalWordsAdded || 0) + diff;
      uStats.days[today].added += diff;
      if (sessionId) uStats.sessions[sessionId].added += diff;
    } else if (newWords < prevWords) {
      const diff = prevWords - newWords;
      uStats.totalWordsDeleted = (uStats.totalWordsDeleted || 0) + diff;
      uStats.days[today].deleted += diff;
      if (sessionId) uStats.sessions[sessionId].deleted += diff;
    } else if (newText.length < prevText.length && newText !== prevText) {
      // Small character deletion that didn't reduce word count
      uStats.totalWordsDeleted = (uStats.totalWordsDeleted || 0) + 0.2;
      uStats.days[today].deleted += 0.2;
    }

    this.saveStats();
  }

  getStreak() {
    const uStats = this.getUserStats();
    const days = uStats.days || {};
    const dayKeys = Object.keys(days).filter((d) => days[d].added > 0).sort();

    if (dayKeys.length === 0) return 0;

    const todayStr = this.getTodayString();
    let currentStreak = 0;
    let checkDate = new Date();

    // Check if user wrote today, if not check yesterday
    if (!days[todayStr] || days[todayStr].added === 0) {
      checkDate.setDate(checkDate.getDate() - 1);
    }

    while (true) {
      const dateStr = checkDate.toISOString().slice(0, 10);
      if (days[dateStr] && days[dateStr].added > 0) {
        currentStreak++;
        checkDate.setDate(checkDate.getDate() - 1);
      } else {
        break;
      }
    }

    return currentStreak;
  }

  getOverview(currentTotalWords = 0) {
    const uStats = this.getUserStats();
    const today = this.getTodayString();
    const todayStats = uStats.days[today] || { added: 0, deleted: 0, seconds: 0 };

    const user = this.auth.getCurrentUser();
    const goal = user && user.dailyGoal ? user.dailyGoal : 500;

    return {
      totalTimeSeconds: uStats.totalActiveSeconds || 0,
      todayTimeSeconds: todayStats.seconds || 0,
      totalWordsAdded: Math.round(uStats.totalWordsAdded || 0),
      todayWordsAdded: Math.round(todayStats.added || 0),
      totalWordsDeleted: Math.round(uStats.totalWordsDeleted || 0),
      todayWordsDeleted: Math.round(todayStats.deleted || 0),
      netWords: currentTotalWords,
      streak: this.getStreak(),
      goal,
      goalProgress: Math.min(100, Math.round(((todayStats.added || 0) / goal) * 100)),
    };
  }

  getSessionStats(sessionId) {
    const uStats = this.getUserStats();
    return (
      (uStats.sessions && uStats.sessions[sessionId]) || {
        activeSeconds: 0,
        added: 0,
        deleted: 0,
      }
    );
  }

  formatDuration(totalSeconds) {
    if (!totalSeconds || totalSeconds < 60) {
      return `${Math.max(0, Math.round(totalSeconds || 0))}s`;
    }
    const mins = Math.floor(totalSeconds / 60);
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;

    if (hours === 0) {
      return `${remMins}m`;
    }
    return `${hours}h ${remMins}m`;
  }
}
