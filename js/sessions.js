// Type&Write - Multi-Project Session Manager

import { INITIAL_TEXT, getPageTitle, countWords } from "./config.js";

const STORAGE_KEY_SESSIONS = "typewrite_sessions_v1";
const STORAGE_KEY_ACTIVE_SESSION = "typewrite_active_session_id";

export class SessionManager {
  constructor({ auth, sound }) {
    this.auth = auth;
    this.sound = sound;
    this.sessionsByUser = this.loadAll();
    this.ensureDefaultSession();
  }

  getUserKey() {
    const user = this.auth.getCurrentUser();
    return user ? user.email : "guest";
  }

  loadAll() {
    try {
      const data = localStorage.getItem(STORAGE_KEY_SESSIONS);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      console.warn("Could not load sessions:", e);
      return {};
    }
  }

  saveAll() {
    try {
      localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(this.sessionsByUser));
    } catch (e) {
      console.error("Could not save sessions:", e);
    }
  }

  getSessions() {
    const key = this.getUserKey();
    if (!this.sessionsByUser[key] || this.sessionsByUser[key].length === 0) {
      this.sessionsByUser[key] = [
        {
          id: "session_default_" + Date.now().toString(36),
          title: "My First Page",
          text: INITIAL_TEXT,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];
      this.saveAll();
    }
    return this.sessionsByUser[key];
  }

  ensureDefaultSession() {
    const list = this.getSessions();
    const activeId = localStorage.getItem(STORAGE_KEY_ACTIVE_SESSION);
    if (!activeId || !list.find((s) => s.id === activeId)) {
      if (list.length > 0) {
        localStorage.setItem(STORAGE_KEY_ACTIVE_SESSION, list[0].id);
      }
    }
  }

  getActiveSessionId() {
    this.ensureDefaultSession();
    return localStorage.getItem(STORAGE_KEY_ACTIVE_SESSION);
  }

  getActiveSession() {
    const list = this.getSessions();
    const id = this.getActiveSessionId();
    return list.find((s) => s.id === id) || list[0];
  }

  createSession(customTitle = "") {
    const list = this.getSessions();
    const count = list.length + 1;
    const newSession = {
      id: "sess_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      title: customTitle.trim() || `Draft #${count}`,
      text: INITIAL_TEXT,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    list.unshift(newSession);
    this.saveAll();
    this.switchSession(newSession.id);
    return newSession;
  }

  switchSession(sessionId) {
    const list = this.getSessions();
    const target = list.find((s) => s.id === sessionId);
    if (!target) return null;

    localStorage.setItem(STORAGE_KEY_ACTIVE_SESSION, sessionId);
    if (this.sound) {
      this.sound.carriageReturn();
    }
    return target;
  }

  updateActiveSession(text, customTitle = null) {
    const session = this.getActiveSession();
    if (!session) return;

    session.text = text;
    session.updatedAt = new Date().toISOString();
    if (customTitle !== null) {
      session.title = customTitle;
    } else if (!session.customTitle) {
      const derived = getPageTitle(text);
      if (derived && derived !== "Typelo" && derived !== "Type&Write") {
        session.title = derived;
      }
    }
    this.saveAll();
  }

  renameSession(sessionId, newTitle) {
    const list = this.getSessions();
    const s = list.find((item) => item.id === sessionId);
    if (s && newTitle.trim().length > 0) {
      s.title = newTitle.trim();
      s.customTitle = true;
      s.updatedAt = new Date().toISOString();
      this.saveAll();
    }
  }

  deleteSession(sessionId) {
    const key = this.getUserKey();
    let list = this.sessionsByUser[key] || [];
    if (list.length <= 1) {
      throw new Error("You must keep at least one project session.");
    }

    this.sessionsByUser[key] = list.filter((s) => s.id !== sessionId);
    this.saveAll();

    if (this.getActiveSessionId() === sessionId) {
      this.switchSession(this.sessionsByUser[key][0].id);
    }
  }

  getTotalWords() {
    const list = this.getSessions();
    return list.reduce((total, s) => total + countWords(s.text), 0);
  }
}
