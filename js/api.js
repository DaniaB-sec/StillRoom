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
    libraryProjects: [
      {
        id: "lib_daily_local",
        title: "Daily Pages",
        description: "A quiet space for daily writing, morning pages, and unhurried thoughts.",
        projectType: "Personal Writing",
        coverColor: "#4a332a",
        coverImage: "",
        isDailyPages: true,
        enabledSections: ["manuscripts"],
        manuscriptCount: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    folders: [],
    projects: [
      {
        id: "proj_local_1",
        title: "New Draft",
        content: "What are we writing today?\n\n",
        folderId: null,
        libraryProjectId: "lib_daily_local",
        sortOrder: 0,
        customTitle: false,
        updatedAt: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ],
    characters: [],
    characterRelationships: [],
    worldEntries: [],
    worldReferences: [],
    timelineEvents: [],
    inspirationItems: [],
    projectNotes: [],
    stats: {}, // { "YYYY-MM-DD": { activeSeconds, wordsAdded, wordsDeleted } }
    settings: null,
  };
  saveStore(initial);
  return initial;
}

function ensureStaticLibraryDefaults(store) {
  if (!Array.isArray(store.libraryProjects)) {
    store.libraryProjects = [
      {
        id: "lib_daily_local",
        title: "Daily Pages",
        description: "A quiet space for daily writing, morning pages, and unhurried thoughts.",
        projectType: "Personal Writing",
        coverColor: "#4a332a",
        coverImage: "",
        isDailyPages: true,
        enabledSections: ["manuscripts"],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    (store.projects || []).forEach((p) => {
      if (!p.libraryProjectId) p.libraryProjectId = "lib_daily_local";
    });
    saveStore(store);
  }
  store.characters ||= [];
  store.characterRelationships ||= [];
  store.worldEntries ||= [];
  store.worldReferences ||= [];
  store.timelineEvents ||= [];
  store.inspirationItems ||= [];
  store.projectNotes ||= [];
  store.boardSections ||= [];
  store.customEntries ||= [];
  store.entityReferences ||= [];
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
  ensureStaticLibraryDefaults(store);
  const [cleanPath, rawQuery] = path.split("?");
  const params = new URLSearchParams(rawQuery || "");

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
    return { success: true, user: store.user, redirectTo: "./library.html" };
  }
  if (path === "/api/auth/profile" && method === "PUT") {
    if (!store.user) throw new Error("Unauthorized");
    Object.assign(store.user, body);
    saveStore(store);
    return { success: true };
  }
  if (path === "/api/auth/avatar" && method === "POST") {
    if (!store.user) throw new Error("Unauthorized");
    store.user.avatarUrl = body.dataUrl || "";
    saveStore(store);
    return { success: true, avatarUrl: store.user.avatarUrl };
  }
  if (path === "/api/auth/password" && method === "POST") {
    if (!store.user) throw new Error("Unauthorized");
    if ((body.newPassword || "").length < 6 || body.newPassword !== body.confirmPassword) {
      throw new Error("New password must be 6+ chars and match confirmation.");
    }
    return { success: true };
  }
  if (path === "/api/auth/account" && method === "DELETE") {
    localStorage.removeItem(STORE_KEY);
    return { success: true };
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
    return { success: true, redirectTo: "./library.html" };
  }

  // Projects & Folders
  if (cleanPath === "/api/projects" && method === "GET") {
    const libId = params.get("library");
    if (libId) {
      let projects = store.projects.filter((p) => p.libraryProjectId === libId);
      const folders = store.folders.filter((f) => f.libraryProjectId === libId);
      if (projects.length === 0) {
        const lp = store.libraryProjects.find((l) => l.id === libId);
        const p = {
          id: "proj_" + Date.now().toString(36),
          title: lp?.isDailyPages ? new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "New Draft",
          content: lp?.isDailyPages ? "" : "What are we writing today?\n\n",
          folderId: null,
          libraryProjectId: libId,
          sortOrder: 0,
          customTitle: false,
          updatedAt: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        store.projects.unshift(p);
        saveStore(store);
        projects = [p];
      }
      return { projects, folders };
    }
    return { projects: store.projects, folders: store.folders };
  }
  if (cleanPath === "/api/projects" && method === "POST") {
    const p = {
      id: "proj_" + Date.now().toString(36),
      title: body.title || "New Draft",
      content: body.content !== undefined ? body.content : "What are we writing today?\n\n",
      folderId: body.folderId || null,
      libraryProjectId: body.libraryProjectId || null,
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

  // Library static fallback
  if (cleanPath === "/api/library" && method === "GET") {
    const q = (params.get("q") || "").trim().toLowerCase();
    const list = store.libraryProjects
      .filter((lp) => !q || lp.title.toLowerCase().includes(q) || (lp.description || "").toLowerCase().includes(q))
      .map((lp) => ({
        ...lp,
        manuscriptCount: store.projects.filter((p) => p.libraryProjectId === lp.id).length,
      }));
    return { projects: list };
  }
  if (cleanPath === "/api/library" && method === "POST") {
    const typeDefaults = {
      Novel: ["manuscripts", "characters", "worldbuilding", "timeline", "inspiration", "notes"],
      "Short Story": ["manuscripts", "characters", "inspiration", "notes"],
      Screenplay: ["manuscripts", "characters", "timeline", "inspiration", "notes"],
      Poetry: ["manuscripts", "inspiration", "notes"],
      Research: ["manuscripts", "timeline", "inspiration", "notes"],
      "Personal Writing": ["manuscripts", "inspiration", "notes"],
      Other: ["manuscripts", "notes"],
    };
    const pType = body.projectType || "Novel";
    const lp = {
      id: "lib_" + Date.now().toString(36),
      title: (body.title || "Untitled Project").trim(),
      description: body.description || "",
      projectType: pType,
      coverColor: body.coverColor || "#6b2a24",
      coverImage: body.coverImage || "",
      isDailyPages: false,
      enabledSections: body.enabledSections || typeDefaults[pType] || ["manuscripts", "notes"],
      manuscriptCount: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.libraryProjects.push(lp);
    store.projects.push({
      id: "proj_" + Date.now().toString(36),
      title: "New Draft",
      content: "",
      folderId: null,
      libraryProjectId: lp.id,
      sortOrder: 0,
      customTitle: false,
      updatedAt: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    saveStore(store);
    return { success: true, project: lp };
  }
  if (cleanPath.startsWith("/api/library/")) {
    const segs = cleanPath.replace("/api/library/", "").split("/").filter(Boolean);
    const libId = segs[0];
    const lp = store.libraryProjects.find((x) => x.id === libId);
    if (!lp) throw new Error("Library project not found");
    if (segs.length === 1) {
      if (method === "GET") {
        return {
          project: { ...lp, manuscriptCount: store.projects.filter((p) => p.libraryProjectId === libId).length },
          manuscripts: store.projects.filter((p) => p.libraryProjectId === libId),
        };
      }
      if (method === "PUT") {
        Object.assign(lp, {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.projectType !== undefined ? { projectType: body.projectType } : {}),
          ...(body.coverColor !== undefined ? { coverColor: body.coverColor } : {}),
          ...(body.enabledSections !== undefined ? { enabledSections: body.enabledSections } : {}),
          ...(body.customTabs !== undefined ? { customTabs: body.customTabs } : {}),
          ...(body.worldCategories !== undefined ? { worldCategories: body.worldCategories } : {}),
          updatedAt: new Date().toISOString(),
        });
        saveStore(store);
        return { success: true, project: lp };
      }
      if (method === "DELETE") {
        store.libraryProjects = store.libraryProjects.filter((x) => x.id !== libId);
        store.projects = store.projects.filter((x) => x.libraryProjectId !== libId);
        saveStore(store);
        return { success: true };
      }
    }
    const res = segs[1];
    const rid = segs[2];
    const sub = segs[3];
    if (res === "characters") {
      if (!rid && method === "GET") return { characters: store.characters.filter((c) => c.libraryProjectId === libId) };
      if (!rid && method === "POST") {
        const c = { id: "chr_" + Date.now().toString(36), libraryProjectId: libId, ...body, customFields: body.customFields || {}, updatedAt: new Date().toISOString() };
        store.characters.push(c);
        saveStore(store);
        return { success: true, character: c };
      }
      if (rid && !sub) {
        const c = store.characters.find((x) => x.id === rid && x.libraryProjectId === libId);
        if (method === "GET") return { character: c, relationships: store.characterRelationships.filter((r) => r.characterId === rid || r.relatedCharacterId === rid) };
        if (method === "PUT" && c) { Object.assign(c, body, { updatedAt: new Date().toISOString() }); saveStore(store); return { success: true, character: c }; }
        if (method === "DELETE") { store.characters = store.characters.filter((x) => x.id !== rid); saveStore(store); return { success: true }; }
      }
      if (rid && sub === "relationships") {
        if (method === "POST") {
          const r = { id: "rel_" + Date.now().toString(36), libraryProjectId: libId, characterId: rid, relatedCharacterId: body.relatedCharacterId, relationshipType: body.relationshipType || "", notes: body.notes || "" };
          store.characterRelationships.push(r);
          saveStore(store);
          return { success: true, relationship: r };
        }
        if (method === "DELETE" && segs[4]) {
          store.characterRelationships = store.characterRelationships.filter((r) => r.id !== segs[4]);
          saveStore(store);
          return { success: true };
        }
      }
    }
    if (res === "world") {
      if (!rid && method === "GET") return { entries: store.worldEntries.filter((w) => w.libraryProjectId === libId) };
      if (!rid && method === "POST") {
        const w = { id: "wld_" + Date.now().toString(36), libraryProjectId: libId, ...body, customFields: body.customFields || {}, updatedAt: new Date().toISOString() };
        store.worldEntries.push(w);
        saveStore(store);
        return { success: true, entry: w };
      }
      if (rid && !sub) {
        const w = store.worldEntries.find((x) => x.id === rid && x.libraryProjectId === libId);
        if (method === "GET") return { entry: w, references: store.worldReferences.filter((r) => r.worldEntryId === rid) };
        if (method === "PUT" && w) { Object.assign(w, body, { updatedAt: new Date().toISOString() }); saveStore(store); return { success: true, entry: w }; }
        if (method === "DELETE") { store.worldEntries = store.worldEntries.filter((x) => x.id !== rid); saveStore(store); return { success: true }; }
      }
      if (rid && sub === "references") {
        if (method === "POST") {
          const ref = { id: "ref_" + Date.now().toString(36), libraryProjectId: libId, worldEntryId: rid, targetType: body.targetType, targetId: body.targetId, note: body.note || "" };
          store.worldReferences.push(ref);
          saveStore(store);
          return { success: true, reference: ref };
        }
        if (method === "DELETE" && segs[4]) {
          store.worldReferences = store.worldReferences.filter((r) => r.id !== segs[4]);
          saveStore(store);
          return { success: true };
        }
      }
    }
    if (res === "timeline") {
      if (!rid && method === "GET") return { events: store.timelineEvents.filter((e) => e.libraryProjectId === libId) };
      if (!rid && method === "POST") {
        const e = { id: "tml_" + Date.now().toString(36), libraryProjectId: libId, sortOrder: store.timelineEvents.length, ...body, relatedCharacters: body.relatedCharacters || [], relatedWorldEntries: body.relatedWorldEntries || [] };
        store.timelineEvents.push(e);
        saveStore(store);
        return { success: true, event: e };
      }
      if (rid === "reorder" && method === "POST") {
        const map = new Map(store.timelineEvents.map((e) => [e.id, e]));
        (body.order || []).forEach((id, i) => { if (map.has(id)) map.get(id).sortOrder = i; });
        saveStore(store);
        return { success: true };
      }
      if (rid) {
        const e = store.timelineEvents.find((x) => x.id === rid && x.libraryProjectId === libId);
        if (method === "PUT" && e) { Object.assign(e, body); saveStore(store); return { success: true, event: e }; }
        if (method === "DELETE") { store.timelineEvents = store.timelineEvents.filter((x) => x.id !== rid); saveStore(store); return { success: true }; }
      }
    }
    if (res === "inspiration") {
      if (!rid && method === "GET") return { items: store.inspirationItems.filter((i) => i.libraryProjectId === libId) };
      if (!rid && method === "POST") {
        const it = { id: "ins_" + Date.now().toString(36), libraryProjectId: libId, ...body, tags: body.tags || [], createdAt: new Date().toISOString() };
        store.inspirationItems.push(it);
        saveStore(store);
        return { success: true, item: it };
      }
      if (rid === "upload" && method === "POST") {
        const it = { id: "ins_" + Date.now().toString(36), libraryProjectId: libId, itemType: "image", title: body.title || "Uploaded Image", description: body.description || "", url: body.dataUrl, tags: body.tags || [], createdAt: new Date().toISOString() };
        store.inspirationItems.push(it);
        saveStore(store);
        return { success: true, item: it };
      }
      if (rid) {
        const it = store.inspirationItems.find((x) => x.id === rid && x.libraryProjectId === libId);
        if (method === "PUT" && it) { Object.assign(it, body); saveStore(store); return { success: true, item: it }; }
        if (method === "DELETE") { store.inspirationItems = store.inspirationItems.filter((x) => x.id !== rid); saveStore(store); return { success: true }; }
      }
    }
    if (res === "notes") {
      if (!rid && method === "GET") return { notes: store.projectNotes.filter((n) => n.libraryProjectId === libId) };
      if (!rid && method === "POST") {
        const n = { id: "not_" + Date.now().toString(36), libraryProjectId: libId, ...body, tags: body.tags || [], updatedAt: new Date().toISOString() };
        store.projectNotes.push(n);
        saveStore(store);
        return { success: true, note: n };
      }
      if (rid) {
        const n = store.projectNotes.find((x) => x.id === rid && x.libraryProjectId === libId);
        if (method === "PUT" && n) { Object.assign(n, body, { updatedAt: new Date().toISOString() }); saveStore(store); return { success: true, note: n }; }
        if (method === "DELETE") { store.projectNotes = store.projectNotes.filter((x) => x.id !== rid); saveStore(store); return { success: true }; }
      }
    }
    if (res === "upload-image" && method === "POST") {
      return { success: true, url: body.dataUrl };
    }
    if (res === "sections") {
      if (!rid && method === "GET") {
        const tab = params.get("tab");
        return { sections: store.boardSections.filter((s) => s.libraryProjectId === libId && (!tab || s.tabKey === tab)) };
      }
      if (!rid && method === "POST") {
        const s = { id: "sec_" + Date.now().toString(36), libraryProjectId: libId, tabKey: body.tabKey, title: body.title || "New Section", sortOrder: store.boardSections.length };
        store.boardSections.push(s);
        saveStore(store);
        return { success: true, section: s };
      }
      if (rid === "reorder" && method === "POST") {
        (body.order || []).forEach((id, i) => { const s = store.boardSections.find((x) => x.id === id); if (s) s.sortOrder = i; });
        saveStore(store);
        return { success: true };
      }
      if (rid) {
        const s = store.boardSections.find((x) => x.id === rid && x.libraryProjectId === libId);
        if (method === "PUT" && s) { Object.assign(s, body); saveStore(store); return { success: true, section: s }; }
        if (method === "DELETE") { store.boardSections = store.boardSections.filter((x) => x.id !== rid); saveStore(store); return { success: true }; }
      }
    }
    if (res === "custom-entries") {
      if (!rid && method === "GET") {
        const tab = params.get("tab");
        return { entries: store.customEntries.filter((e) => e.libraryProjectId === libId && (!tab || e.tabKey === tab)) };
      }
      if (!rid && method === "POST") {
        const e = { id: "cus_" + Date.now().toString(36), libraryProjectId: libId, customFields: [], ...body, updatedAt: new Date().toISOString() };
        store.customEntries.push(e);
        saveStore(store);
        return { success: true, entry: e };
      }
      if (rid) {
        const e = store.customEntries.find((x) => x.id === rid && x.libraryProjectId === libId);
        if (method === "GET") return { entry: e };
        if (method === "PUT" && e) { Object.assign(e, body, { updatedAt: new Date().toISOString() }); saveStore(store); return { success: true, entry: e }; }
        if (method === "DELETE") { store.customEntries = store.customEntries.filter((x) => x.id !== rid); saveStore(store); return { success: true }; }
      }
    }
    if (res === "references") {
      if (!rid && method === "GET") {
        const st = params.get("sourceType");
        const si = params.get("sourceId");
        const list = store.entityReferences.filter((r) => r.libraryProjectId === libId && (!st || !si || (r.sourceType === st && r.sourceId === si) || (r.targetType === st && r.targetId === si)));
        return { references: list };
      }
      if (!rid && method === "POST") {
        const r = { id: "xref_" + Date.now().toString(36), libraryProjectId: libId, ...body };
        store.entityReferences.push(r);
        saveStore(store);
        return { success: true, reference: r };
      }
      if (rid && method === "DELETE") {
        store.entityReferences = store.entityReferences.filter((r) => r.id !== rid);
        saveStore(store);
        return { success: true };
      }
    }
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

    const res = await fetch(path, config);
    const contentType = res.headers.get("content-type") || "";
    let data = {};
    if (contentType.includes("application/json")) {
      data = await res.json();
    }

    if (!res.ok) {
      throw new Error(data.error || `Request failed with status ${res.status}`);
    }

    return data;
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

  static async updateProfile(data) {
    return this.request("/api/auth/profile", { method: "PUT", body: data });
  }

  static async uploadAvatar(dataUrl) {
    return this.request("/api/auth/avatar", { method: "POST", body: { dataUrl } });
  }

  static async changePassword(currentPassword, newPassword, confirmPassword) {
    return this.request("/api/auth/password", {
      method: "POST",
      body: { currentPassword, newPassword, confirmPassword },
    });
  }

  static async deleteAccount(password) {
    return this.request("/api/auth/account", { method: "DELETE", body: { password } });
  }

  // Projects / Sessions
  static async getProjects(libraryId = null) {
    const q = libraryId ? `?library=${encodeURIComponent(libraryId)}` : "";
    return this.request(`/api/projects${q}`);
  }

  static async getProject(id) {
    return this.request(`/api/projects/${id}`);
  }

  static async createProject(title, content, folderId = null, libraryProjectId = null) {
    return this.request("/api/projects", {
      method: "POST",
      body: { title, content, folderId, libraryProjectId },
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
  static async createFolder(name, libraryProjectId = null) {
    return this.request("/api/folders", {
      method: "POST",
      body: { name, libraryProjectId },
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

  // Phase 2: Library Projects & Creative Workspace
  static async getLibraryProjects(query = "") {
    const q = query ? `?q=${encodeURIComponent(query)}` : "";
    return this.request(`/api/library${q}`);
  }

  static async createLibraryProject(data) {
    return this.request("/api/library", { method: "POST", body: data });
  }

  static async getLibraryProject(libId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}`);
  }

  static async updateLibraryProject(libId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}`, { method: "PUT", body: data });
  }

  static async deleteLibraryProject(libId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}`, { method: "DELETE" });
  }

  // Characters
  static async getCharacters(libId, query = "") {
    const q = query ? `?q=${encodeURIComponent(query)}` : "";
    return this.request(`/api/library/${encodeURIComponent(libId)}/characters${q}`);
  }

  static async createCharacter(libId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/characters`, { method: "POST", body: data });
  }

  static async getCharacter(libId, charId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/characters/${encodeURIComponent(charId)}`);
  }

  static async updateCharacter(libId, charId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/characters/${encodeURIComponent(charId)}`, { method: "PUT", body: data });
  }

  static async deleteCharacter(libId, charId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/characters/${encodeURIComponent(charId)}`, { method: "DELETE" });
  }

  static async addCharacterRelationship(libId, charId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/characters/${encodeURIComponent(charId)}/relationships`, { method: "POST", body: data });
  }

  static async deleteCharacterRelationship(libId, charId, relId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/characters/${encodeURIComponent(charId)}/relationships/${encodeURIComponent(relId)}`, { method: "DELETE" });
  }

  // Worldbuilding
  static async getWorldEntries(libId, category = "", query = "") {
    const p = new URLSearchParams();
    if (category) p.set("category", category);
    if (query) p.set("q", query);
    const qs = p.toString() ? `?${p.toString()}` : "";
    return this.request(`/api/library/${encodeURIComponent(libId)}/world${qs}`);
  }

  static async createWorldEntry(libId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/world`, { method: "POST", body: data });
  }

  static async getWorldEntry(libId, entryId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/world/${encodeURIComponent(entryId)}`);
  }

  static async updateWorldEntry(libId, entryId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/world/${encodeURIComponent(entryId)}`, { method: "PUT", body: data });
  }

  static async deleteWorldEntry(libId, entryId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/world/${encodeURIComponent(entryId)}`, { method: "DELETE" });
  }

  static async addWorldReference(libId, entryId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/world/${encodeURIComponent(entryId)}/references`, { method: "POST", body: data });
  }

  static async deleteWorldReference(libId, entryId, refId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/world/${encodeURIComponent(entryId)}/references/${encodeURIComponent(refId)}`, { method: "DELETE" });
  }

  // Timeline
  static async getTimelineEvents(libId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/timeline`);
  }

  static async createTimelineEvent(libId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/timeline`, { method: "POST", body: data });
  }

  static async updateTimelineEvent(libId, eventId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/timeline/${encodeURIComponent(eventId)}`, { method: "PUT", body: data });
  }

  static async deleteTimelineEvent(libId, eventId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/timeline/${encodeURIComponent(eventId)}`, { method: "DELETE" });
  }

  static async reorderTimelineEvents(libId, order) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/timeline/reorder`, { method: "POST", body: { order } });
  }

  // Inspiration
  static async getInspirationItems(libId, tag = "") {
    const q = tag ? `?tag=${encodeURIComponent(tag)}` : "";
    return this.request(`/api/library/${encodeURIComponent(libId)}/inspiration${q}`);
  }

  static async createInspirationItem(libId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/inspiration`, { method: "POST", body: data });
  }

  static async uploadInspirationImage(libId, dataUrl, title = "", description = "", tags = []) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/inspiration/upload`, {
      method: "POST",
      body: { dataUrl, title, description, tags },
    });
  }

  static async updateInspirationItem(libId, itemId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/inspiration/${encodeURIComponent(itemId)}`, { method: "PUT", body: data });
  }

  static async deleteInspirationItem(libId, itemId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/inspiration/${encodeURIComponent(itemId)}`, { method: "DELETE" });
  }

  // Notes
  static async getProjectNotes(libId, query = "") {
    const q = query ? `?q=${encodeURIComponent(query)}` : "";
    return this.request(`/api/library/${encodeURIComponent(libId)}/notes${q}`);
  }

  static async createProjectNote(libId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/notes`, { method: "POST", body: data });
  }

  static async updateProjectNote(libId, noteId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/notes/${encodeURIComponent(noteId)}`, { method: "PUT", body: data });
  }

  static async deleteProjectNote(libId, noteId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/notes/${encodeURIComponent(noteId)}`, { method: "DELETE" });
  }

  // Board Sections, Custom Entries, Cross-References & Image Upload
  static async uploadLibraryImage(libId, dataUrl) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/upload-image`, { method: "POST", body: { dataUrl } });
  }

  static async getBoardSections(libId, tabKey = "") {
    const q = tabKey ? `?tab=${encodeURIComponent(tabKey)}` : "";
    return this.request(`/api/library/${encodeURIComponent(libId)}/sections${q}`);
  }

  static async createBoardSection(libId, tabKey, title) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/sections`, { method: "POST", body: { tabKey, title } });
  }

  static async updateBoardSection(libId, secId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/sections/${encodeURIComponent(secId)}`, { method: "PUT", body: data });
  }

  static async deleteBoardSection(libId, secId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/sections/${encodeURIComponent(secId)}`, { method: "DELETE" });
  }

  static async reorderBoardSections(libId, order) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/sections/reorder`, { method: "POST", body: { order } });
  }

  static async getCustomEntries(libId, tabKey = "") {
    const q = tabKey ? `?tab=${encodeURIComponent(tabKey)}` : "";
    return this.request(`/api/library/${encodeURIComponent(libId)}/custom-entries${q}`);
  }

  static async createCustomEntry(libId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/custom-entries`, { method: "POST", body: data });
  }

  static async updateCustomEntry(libId, entryId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/custom-entries/${encodeURIComponent(entryId)}`, { method: "PUT", body: data });
  }

  static async deleteCustomEntry(libId, entryId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/custom-entries/${encodeURIComponent(entryId)}`, { method: "DELETE" });
  }

  static async getEntityReferences(libId, sourceType = "", sourceId = "") {
    const p = new URLSearchParams();
    if (sourceType && sourceId) { p.set("sourceType", sourceType); p.set("sourceId", sourceId); }
    const q = p.toString() ? `?${p.toString()}` : "";
    return this.request(`/api/library/${encodeURIComponent(libId)}/references${q}`);
  }

  static async createEntityReference(libId, data) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/references`, { method: "POST", body: data });
  }

  static async deleteEntityReference(libId, refId) {
    return this.request(`/api/library/${encodeURIComponent(libId)}/references/${encodeURIComponent(refId)}`, { method: "DELETE" });
  }
}
