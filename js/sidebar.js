// Type&Write - Left-Side Sessions & Projects Sidebar

import { countWords } from "./config.js";

export class TypewriterSidebar {
  constructor({
    auth,
    sessions,
    sound,
    onSelectSession,
    onOpenDashboard,
    onOpenAuth,
  }) {
    this.auth = auth;
    this.sessions = sessions;
    this.sound = sound;
    this.onSelectSession = onSelectSession;
    this.onOpenDashboard = onOpenDashboard;
    this.onOpenAuth = onOpenAuth;

    this.sidebarEl = document.getElementById("leftSidebar");
    this.overlayEl = document.getElementById("sidebarOverlay");
    this.toggleBtn = document.getElementById("sidebarToggleBtn");
    this.sessionListEl = document.getElementById("sidebarSessionList");
    this.newSessionBtn = document.getElementById("newSessionBtn");
    this.dashboardBtn = document.getElementById("sidebarDashboardBtn");
    this.profilePill = document.getElementById("sidebarProfilePill");

    this.isOpen = false;

    this.bindEvents();
    this.render();
  }

  bindEvents() {
    this.toggleBtn?.addEventListener("click", () => {
      this.sound?.key();
      this.toggle();
    });

    this.overlayEl?.addEventListener("click", () => {
      this.sound?.key();
      this.close();
    });

    this.dashboardBtn?.addEventListener("click", () => {
      this.sound?.key();
      this.close();
      if (this.onOpenDashboard) this.onOpenDashboard();
    });

    this.newSessionBtn?.addEventListener("click", () => {
      this.sound?.key();
      const newSess = this.sessions.createSession();
      this.render();
      if (this.onSelectSession) this.onSelectSession(newSess);
      if (window.innerWidth < 768) this.close();
    });
  }

  toggle() {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  open() {
    this.isOpen = true;
    this.sidebarEl?.setAttribute("data-open", "true");
    this.overlayEl?.setAttribute("data-open", "true");
    this.toggleBtn?.setAttribute("aria-expanded", "true");
    this.render();
  }

  close() {
    this.isOpen = false;
    this.sidebarEl?.setAttribute("data-open", "false");
    this.overlayEl?.setAttribute("data-open", "false");
    this.toggleBtn?.setAttribute("aria-expanded", "false");
  }

  render() {
    this.renderProfile();
    this.renderSessionList();
  }

  renderProfile() {
    if (!this.profilePill) return;
    const user = this.auth.getCurrentUser();
    const greetingData = this.auth.getGreeting();

    if (user) {
      this.profilePill.innerHTML = `
        <div class="sidebar_user_info">
          <div class="sidebar_avatar">${user.displayName.charAt(0).toUpperCase()}</div>
          <div class="sidebar_user_details">
            <span class="sidebar_user_name">${user.displayName}</span>
          </div>
        </div>
        <button type="button" class="sidebar_signout_btn" title="Sign out" aria-label="Sign out">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256">
            <path d="M120,216a8,8,0,0,1-8,8H48a16,16,0,0,1-16-16V48A16,16,0,0,1,48,32h64a8,8,0,0,1,0,16H48V208h64A8,8,0,0,1,120,216Zm109.66-93.66-40-40a8,8,0,0,0-11.32,11.32L204.69,120H112a8,8,0,0,0,0,16h92.69l-26.35,26.34a8,8,0,0,0,11.32,11.32l40-40A8,8,0,0,0,229.66,122.34Z"></path>
          </svg>
        </button>
      `;

      this.profilePill
        .querySelector(".sidebar_signout_btn")
        ?.addEventListener("click", (e) => {
          e.stopPropagation();
          this.sound?.key();
          this.auth.signOut();
          this.render();
          if (this.onSelectSession) {
            this.onSelectSession(this.sessions.getActiveSession());
          }
        });
    } else {
      this.profilePill.innerHTML = `
        <button type="button" class="sidebar_login_trigger">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256">
            <path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24ZM74.08,197.5a64,64,0,0,1,107.84,0,87.83,87.83,0,0,1-107.84,0ZM96,120a32,32,0,1,1,32,32A32,32,0,0,1,96,120Zm97.76,66.41a79.66,79.66,0,0,0-36.06-28.75,48,48,0,1,0-59.4,0,79.66,79.66,0,0,0-36.06,28.75,88,88,0,1,1,131.52,0Z"></path>
          </svg>
          <span>Sign In / Create Account</span>
        </button>
      `;

      this.profilePill
        .querySelector(".sidebar_login_trigger")
        ?.addEventListener("click", () => {
          this.sound?.key();
          if (this.onOpenAuth) this.onOpenAuth();
        });
    }
  }

  renderSessionList() {
    if (!this.sessionListEl) return;
    const list = this.sessions.getSessions();
    const activeId = this.sessions.getActiveSessionId();

    this.sessionListEl.innerHTML = "";

    list.forEach((session) => {
      const item = document.createElement("div");
      item.className = "sidebar_session_item";
      if (session.id === activeId) {
        item.classList.add("active");
      }

      const words = countWords(session.text);
      const date = new Date(session.updatedAt || session.createdAt);
      const timeStr = date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });

      item.innerHTML = `
        <div class="sidebar_session_main">
          <span class="sidebar_session_title">${session.title || "Untitled draft"}</span>
          <span class="sidebar_session_meta">${words.toLocaleString("en-US")} words · ${timeStr}</span>
        </div>
        ${
          list.length > 1
            ? `<button type="button" class="sidebar_session_delete" title="Delete draft" aria-label="Delete draft">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="currentColor" viewBox="0 0 256 256">
                  <path d="M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM96,40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96Zm96,168H64V64H192ZM112,104v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Z"></path>
                </svg>
              </button>`
            : ""
        }
      `;

      item.addEventListener("click", () => {
        if (session.id !== this.sessions.getActiveSessionId()) {
          const s = this.sessions.switchSession(session.id);
          this.render();
          if (this.onSelectSession) this.onSelectSession(s);
          if (window.innerWidth < 768) this.close();
        }
      });

      const delBtn = item.querySelector(".sidebar_session_delete");
      delBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        this.sound?.blocked();
        if (confirm(`Delete "${session.title}"?`)) {
          this.sessions.deleteSession(session.id);
          this.render();
          if (this.onSelectSession) {
            this.onSelectSession(this.sessions.getActiveSession());
          }
        }
      });

      this.sessionListEl.appendChild(item);
    });
  }
}
