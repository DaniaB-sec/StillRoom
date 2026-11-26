// StillRoom Frontend API Client (with static/GitHub Pages localStorage fallback)

const STORE_KEY = "stillroom:static_store";

function isStaticHost() {
  return (
    window.location.hostname.endsWith("github.io") ||
    window.location.protocol === "file:"
  );
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  const initial = {
    user: null,
    folders: [],
    projects: [
      {
        id: "proj_local_1",
        title: "New Draft",
        content: "What are we writing today?\n\n",
        folderId: null,
        sortOrder: 0,
        customTitle: false,
        updatedAt: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ],
    stats: {}, // { "YYYY-MM-DD": { activeSeconds, wordsAdded, wordsDeleted } }
    settings: null,
  };
  saveStore(initial);
  return initial;
}

function saveStore(store) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch (_) {}
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getGreeting(name = "Writer") {
  const hour = new Date().getHours();
  if (hour >= 0 && hour < 5) return { greeting: `Quiet late hours, ${name}. The keys are all yours.`, tag: "", period: "night" };
  if (hour >= 5 && hour < 12) return { greeting: `Good morning, ${name}. Fresh thoughts and fresh paper.`, tag: "", period: "morning" };
  if (hour >= 12 && hour < 17) return { greeting: `Good afternoon, ${name}. Welcome back to StillRoom.`, tag: "", period: "afternoon" };
  return { greeting: `Good evening, ${name}. The fire is warm.`, tag: "", period: "evening" };
}

function handleStaticApi(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const body = options.body || {};
  const store = loadStore();

  // Auth
  if (path === "/api/auth/me") {
    if (!store.user) return { authenticated: false, user: null };
    return {
      authenticated: true,
      user: store.user,
      greeting: getGreeting(store.user.displayName || "Writer"),
    };
  }
  if (path === "/api/auth/signup" && method === "POST") {
    if (!body.email || body.password !== body.confirmPassword || (body.password || "").length < 4) {
      throw new Error("Please enter a valid email and matching password (4+ chars).");
    }
    store.user = {
      id: 1,
      email: body.email,
      displayName: body.email.split("@")[0],
      theme: "cozy",
      writingPurpose: "creative",
      dailyGoal: 500,
      weeklyGoal: 2500,
      onboarded: false,
    };
    saveStore(store);
    return { success: true, user: store.user, redirectTo: "./onboarding.html" };
  }
  if (path === "/api/auth/login" && method === "POST") {
    if (!store.user) {
      store.user = {
        id: 1,
        email: body.email || "writer@stillroom.app",
        displayName: (body.email || "Writer").split("@")[0],
        theme: "cozy",
        writingPurpose: "creative",
        dailyGoal: 500,
        weeklyGoal: 2500,
        onboarded: true,
      };
      saveStore(store);
    }
    return { success: true, user: store.user, redirectTo: "./home.html" };
  }
  if (path === "/api/auth/logout" && method === "POST") {
    store.user = null;
    saveStore(store);
    return { success: true };
  }
  if (path === "/api/onboarding" && method === "POST") {
    if (!store.user) store.user = { id: 1, email: "writer@stillroom.app", dailyGoal: 500, weeklyGoal: 2500 };
    store.user.displayName = (body.displayName || "Writer").trim();
    store.user.theme = body.theme || "cozy";
    store.user.writingPurpose = body.writingPurpose || "creative";
    store.user.onboarded = true;
    saveStore(store);
    return { success: true, redirectTo: "./home.html" };
  }

  // Projects & Folders
  if (path === "/api/projects" && method === "GET") {
    return { projects: store.projects, folders: store.folders };
  }
  if (path === "/api/projects" && method === "POST") {
    const p = {
      id: "proj_" + Date.now().toString(36),
      title: body.title || "New Draft",
      content: body.content || "What are we writing today?\n\n",
      folderId: body.folderId || null,
      sortOrder: 0,
      customTitle: false,
      updatedAt: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    store.projects.unshift(p);
    saveStore(store);
    return { success: true, project: p };
  }
  if (path === "/api/projects/reorder" && method === "POST") {
    const map = new Map(store.projects.map(p => [p.id, p]));
    const next = [];
    for (const item of body.order || []) {
      const id = typeof item === "string" ? item : item.id;
      const p = map.get(id);
      if (p) {
        if (typeof item === "object" && "folderId" in item) p.folderId = item.folderId;
        next.push(p);
        map.delete(id);
      }
    }
    store.projects = [...next, ...map.values()];
    saveStore(store);
    return { success: true };
  }
  if (path.startsWith("/api/projects/")) {
    const id = path.split("/api/projects/")[1];
    const idx = store.projects.findIndex(p => p.id === id);
    if (method === "GET") return { project: store.projects[idx] };
    if (method === "PUT" && idx !== -1) {
      const p = store.projects[idx];
      if (body.title !== undefined) p.title = body.title;
      if (body.content !== undefined) p.content = body.content;
      if ("folderId" in body) p.folderId = body.folderId;
      if ("customTitle" in body) p.customTitle = !!body.customTitle;
      p.updatedAt = new Date().toISOString();
      p.updated_at = p.updatedAt;
      saveStore(store);
      return { success: true };
    }
    if (method === "DELETE" && idx !== -1) {
      if (store.projects.length <= 1) throw new Error("You must keep at least one draft.");
      store.projects.splice(idx, 1);
      saveStore(store);
      return { success: true };
    }
  }
  if (path === "/api/folders" && method === "POST") {
    const f = {
      id: "fld_" + Date.now().toString(36),
      name: body.name || "New Project",
      sortOrder: store.folders.length,
      isCollapsed: false,
    };
    store.folders.push(f);
    saveStore(store);
    return { success: true, folder: f };
  }
  if (path === "/api/folders/reorder" && method === "POST") {
    const map = new Map(store.folders.map(f => [f.id, f]));
    const next = [];
    for (const id of body.order || []) {
      const f = map.get(id);
      if (f) { next.push(f); map.delete(id); }
    }
    store.folders = [...next, ...map.values()];
    saveStore(store);
    return { success: true };
  }
  if (path.startsWith("/api/folders/")) {
    const id = path.split("/api/folders/")[1];
    const idx = store.folders.findIndex(f => f.id === id);
    if (method === "PUT" && idx !== -1) {
      if (body.name !== undefined) store.folders[idx].name = body.name;
      if (body.isCollapsed !== undefined) store.folders[idx].isCollapsed = !!body.isCollapsed;
      saveStore(store);
      return { success: true };
    }
    if (method === "DELETE" && idx !== -1) {
      store.projects.forEach(p => { if (p.folderId === id) p.folderId = null; });
      store.folders.splice(idx, 1);
      saveStore(store);
      return { success: true };
    }
  }

  // Stats, Goals, Settings, Dashboard
  if (path === "/api/stats/track" && method === "POST") {
    const d = todayIso();
    const cur = store.stats[d] || { activeSeconds: 0, wordsAdded: 0, wordsDeleted: 0 };
    cur.activeSeconds += Number(body.activeSeconds || 0);
    cur.wordsAdded += Number(body.wordsAdded || 0);
    cur.wordsDeleted += Number(body.wordsDeleted || 0);
    store.stats[d] = cur;
    saveStore(store);
    return { success: true };
  }
  if (path === "/api/goals" && method === "POST") {
    if (!store.user) store.user = { displayName: "Writer", dailyGoal: 500, weeklyGoal: 2500 };
    if (body.dailyGoal != null) store.user.dailyGoal = Number(body.dailyGoal);
    if (body.weeklyGoal != null) store.user.weeklyGoal = Number(body.weeklyGoal);
    saveStore(store);
    return { success: true };
  }
  if (path === "/api/settings") {
    if (method === "GET") return { settings: store.settings };
    if (method === "POST") {
      store.settings = body.settings || {};
      saveStore(store);
      return { success: true };
    }
  }
  if (path.startsWith("/api/dashboard")) {
    const qIdx = path.indexOf("?date=");
    const sel = qIdx !== -1 ? decodeURIComponent(path.slice(qIdx + 6)) : todayIso();
    const today = todayIso();
    const dailyGoal = store.user?.dailyGoal || 500;
    const weeklyGoal = store.user?.weeklyGoal || 2500;

    let totalSecs = 0, totalAdded = 0, totalDeleted = 0;
    for (const s of Object.values(store.stats)) {
      totalSecs += s.activeSeconds || 0;
      totalAdded += s.wordsAdded || 0;
      totalDeleted += s.wordsDeleted || 0;
    }
    const dayStat = store.stats[sel] || { activeSeconds: 0, wordsAdded: 0, wordsDeleted: 0 };
    const netWords = store.projects.reduce((acc, p) => acc + ((p.content || "").trim() ? (p.content || "").trim().split(/\s+/).length : 0), 0);

    const activity = [];
    const now = new Date();
    for (let i = 118; i >= 0; i--) {
      const dt = new Date(now);
      dt.setDate(now.getDate() - i);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      const st = store.stats[iso] || { wordsAdded: 0, activeSeconds: 0 };
      const w = st.wordsAdded || 0;
      let level = 0;
      if (w > 0 || st.activeSeconds > 0) {
        if (w < Math.max(50, dailyGoal * 0.25)) level = 1;
        else if (w < Math.max(150, dailyGoal * 0.6)) level = 2;
        else if (w < dailyGoal) level = 3;
        else level = 4;
      }
      activity.push({ date: iso, wordsAdded: w, activeSeconds: st.activeSeconds || 0, level });
    }

    return {
      selectedDate: sel,
      isToday: sel === today,
      availableDates: Object.keys(store.stats).sort().reverse(),
      activity,
      overview: {
        totalActiveSeconds: totalSecs,
        todayActiveSeconds: dayStat.activeSeconds,
        totalWordsAdded: totalAdded,
        todayWordsAdded: dayStat.wordsAdded,
        totalWordsDeleted: totalDeleted,
        todayWordsDeleted: dayStat.wordsDeleted,
        totalNetWords: netWords,
        streakDays: store.stats[today]?.wordsAdded > 0 ? 1 : 0,
        dailyGoal,
        weeklyGoal,
      },
      greeting: getGreeting(store.user?.displayName || "Writer"),
      projects: store.projects,
      user: store.user || { displayName: "Writer", dailyGoal, weeklyGoal },
    };
  }

  return {};
}

export class ApiClient {
  static async request(path, options = {}) {
    if (isStaticHost()) {
      return handleStaticApi(path, options);
    }

    const config = {
      headers: {
        "Content-Type": "application/json",
      },
      ...options,
    };

    if (config.body && typeof config.body === "object") {
      config.body = JSON.stringify(config.body);
    }

    try {
      const res = await fetch(path, config);
      if (res.status === 404 || res.status === 405) {
        return handleStaticApi(path, options);
      }
      const contentType = res.headers.get("content-type") || "";
      let data = {};
      if (contentType.includes("application/json")) {
        data = await res.json();
      }

      if (!res.ok) {
        throw new Error(data.error || `Request failed with status ${res.status}`);
      }

      return data;
    } catch (err) {
      if (err instanceof TypeError) {
        return handleStaticApi(path, options);
      }
      throw err;
    }
  }

  // Auth
  static async getMe() {
    return this.request("/api/auth/me");
  }

  static async signup(email, password, confirmPassword) {
    return this.request("/api/auth/signup", {
      method: "POST",
      body: { email, password, confirmPassword },
    });
  }

  static async login(email, password) {
    return this.request("/api/auth/login", {
      method: "POST",
      body: { email, password },
    });
  }

  static async logout() {
    return this.request("/api/auth/logout", {
      method: "POST",
    });
  }

  static async submitOnboarding(displayName, theme, writingPurpose) {
    return this.request("/api/onboarding", {
      method: "POST",
      body: { displayName, theme, writingPurpose },
    });
  }

  // Projects / Sessions
  static async getProjects() {
    return this.request("/api/projects");
  }

  static async getProject(id) {
    return this.request(`/api/projects/${id}`);
  }

  static async createProject(title, content, folderId = null) {
    return this.request("/api/projects", {
      method: "POST",
      body: { title, content, folderId },
    });
  }

  static async updateProject(id, data) {
    return this.request(`/api/projects/${id}`, {
      method: "PUT",
      body: data,
    });
  }

  static async deleteProject(id) {
    return this.request(`/api/projects/${id}`, {
      method: "DELETE",
    });
  }

  static async reorderProjects(order) {
    return this.request("/api/projects/reorder", {
      method: "POST",
      body: { order },
    });
  }

  // Folders (Project Groups)
  static async createFolder(name) {
    return this.request("/api/folders", {
      method: "POST",
      body: { name },
    });
  }

  static async updateFolder(id, data) {
    return this.request(`/api/folders/${id}`, {
      method: "PUT",
      body: data,
    });
  }

  static async deleteFolder(id) {
    return this.request(`/api/folders/${id}`, {
      method: "DELETE",
    });
  }

  static async reorderFolders(order) {
    return this.request("/api/folders/reorder", {
      method: "POST",
      body: { order },
    });
  }

  // Dashboard & Analytics
  static async getDashboard(dateStr = null) {
    const query = dateStr ? `?date=${encodeURIComponent(dateStr)}` : "";
    return this.request(`/api/dashboard${query}`);
  }

  static async trackStats(projectId, wordsAdded, wordsDeleted, activeSeconds) {
    return this.request("/api/stats/track", {
      method: "POST",
      body: { projectId, wordsAdded, wordsDeleted, activeSeconds },
    });
  }

  static async updateGoals(dailyGoal, weeklyGoal) {
    return this.request("/api/goals", {
      method: "POST",
      body: { dailyGoal, weeklyGoal },
    });
  }

  static async getSettings() {
    return this.request("/api/settings");
  }

  static async saveSettings(settings) {
    return this.request("/api/settings", {
      method: "POST",
      body: { settings },
    });
  }
}
