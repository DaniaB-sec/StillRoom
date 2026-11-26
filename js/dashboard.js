// Type&Write - "My Dashboard" Progress, Goals, and Session Details

import { countWords } from "./config.js";

export class TypewriterDashboard {
  constructor({ auth, analytics, sessions, sound, onReturnToEditor, onSelectSession }) {
    this.auth = auth;
    this.analytics = analytics;
    this.sessions = sessions;
    this.sound = sound;
    this.onReturnToEditor = onReturnToEditor;
    this.onSelectSession = onSelectSession;

    this.container = document.getElementById("dashboardView");
    this.returnBtn = document.getElementById("dashboardReturnBtn");
    this.isOpen = false;

    this.bindEvents();
  }

  bindEvents() {
    this.returnBtn?.addEventListener("click", () => {
      this.sound?.key();
      this.close();
      if (this.onReturnToEditor) this.onReturnToEditor();
    });
  }

  open() {
    this.isOpen = true;
    this.container?.setAttribute("data-open", "true");
    this.render();
  }

  close() {
    this.isOpen = false;
    this.container?.setAttribute("data-open", "false");
  }

  render() {
    if (!this.container) return;

    const user = this.auth.getCurrentUser();
    const greeting = this.auth.getGreeting();
    const totalWords = this.sessions.getTotalWords();
    const overview = this.analytics.getOverview(totalWords);
    const sessionList = this.sessions.getSessions();

    const greetingHtml = `
      <div class="dashboard_header_card">
        <div class="dashboard_greeting_badge">${greeting.tag}</div>
        <h1 class="dashboard_greeting_title">${greeting.greeting}</h1>
        <p class="dashboard_greeting_subtitle">Type&Write Progress & Insights · Every keystroke etched in ink.</p>
      </div>
    `;

    const statsGridHtml = `
      <div class="dashboard_stats_grid">
        <!-- Writing Time -->
        <div class="dashboard_stat_card">
          <div class="dashboard_stat_header">
            <span class="dashboard_stat_icon">⏱️</span>
            <span class="dashboard_stat_label">Writing Time</span>
          </div>
          <div class="dashboard_stat_value">${this.analytics.formatDuration(overview.totalTimeSeconds)}</div>
          <div class="dashboard_stat_subtext">${this.analytics.formatDuration(overview.todayTimeSeconds)} spent today</div>
        </div>

        <!-- Words Added -->
        <div class="dashboard_stat_card">
          <div class="dashboard_stat_header">
            <span class="dashboard_stat_icon">✍️</span>
            <span class="dashboard_stat_label">Words Added</span>
          </div>
          <div class="dashboard_stat_value">${overview.totalWordsAdded.toLocaleString("en-US")}</div>
          <div class="dashboard_stat_subtext">+${overview.todayWordsAdded.toLocaleString("en-US")} words today</div>
        </div>

        <!-- Words Deleted -->
        <div class="dashboard_stat_card">
          <div class="dashboard_stat_header">
            <span class="dashboard_stat_icon">⌫</span>
            <span class="dashboard_stat_label">Words Deleted</span>
          </div>
          <div class="dashboard_stat_value">${overview.totalWordsDeleted.toLocaleString("en-US")}</div>
          <div class="dashboard_stat_subtext">${overview.todayWordsDeleted.toLocaleString("en-US")} edited today</div>
        </div>

        <!-- Net Total Words -->
        <div class="dashboard_stat_card">
          <div class="dashboard_stat_header">
            <span class="dashboard_stat_icon">📄</span>
            <span class="dashboard_stat_label">Total Document Words</span>
          </div>
          <div class="dashboard_stat_value">${overview.netWords.toLocaleString("en-US")}</div>
          <div class="dashboard_stat_subtext">Across ${sessionList.length} ${sessionList.length === 1 ? "project" : "projects"}</div>
        </div>

        <!-- Daily Writing Goal -->
        <div class="dashboard_stat_card goal_card">
          <div class="dashboard_stat_header">
            <span class="dashboard_stat_icon">🎯</span>
            <span class="dashboard_stat_label">Daily Goal</span>
            <button type="button" class="dashboard_edit_goal_btn" id="editGoalBtn" title="Set daily goal">Edit</button>
          </div>
          <div class="dashboard_stat_value">${overview.todayWordsAdded} / ${overview.goal} words</div>
          <div class="dashboard_progress_bar_bg">
            <div class="dashboard_progress_bar_fill" style="width: ${overview.goalProgress}%"></div>
          </div>
          <div class="dashboard_stat_subtext">${overview.goalProgress}% achieved today</div>
        </div>

        <!-- Writing Streak -->
        <div class="dashboard_stat_card">
          <div class="dashboard_stat_header">
            <span class="dashboard_stat_icon">🔥</span>
            <span class="dashboard_stat_label">Daily Streak</span>
          </div>
          <div class="dashboard_stat_value">${overview.streak} ${overview.streak === 1 ? "day" : "days"}</div>
          <div class="dashboard_stat_subtext">Keep the flame lit every day</div>
        </div>
      </div>
    `;

    // Sessions Breakdown
    const activeSessionId = this.sessions.getActiveSessionId();
    const sessionsRowsHtml = sessionList
      .map((sess) => {
        const sStats = this.analytics.getSessionStats(sess.id);
        const words = countWords(sess.text);
        const date = new Date(sess.updatedAt || sess.createdAt).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
        const isActive = sess.id === activeSessionId;

        return `
          <tr class="dashboard_session_row ${isActive ? "active" : ""}">
            <td class="session_name_cell">
              <strong>${sess.title || "Untitled draft"}</strong>
              ${isActive ? '<span class="current_badge">Active</span>' : ""}
            </td>
            <td>${words.toLocaleString("en-US")}</td>
            <td>+${sStats.added.toLocaleString("en-US")}</td>
            <td>-${sStats.deleted.toLocaleString("en-US")}</td>
            <td>${this.analytics.formatDuration(sStats.activeSeconds)}</td>
            <td>${date}</td>
            <td class="action_cell">
              <button type="button" class="dashboard_open_sess_btn" data-session-id="${sess.id}">Open</button>
            </td>
          </tr>
        `;
      })
      .join("");

    const sessionsTableHtml = `
      <div class="dashboard_table_card">
        <div class="dashboard_table_header">
          <h2>Project Sessions Breakdown</h2>
          <small>Detailed metrics per draft and page</small>
        </div>
        <div class="dashboard_table_responsive">
          <table class="dashboard_table">
            <thead>
              <tr>
                <th>Project Title</th>
                <th>Net Words</th>
                <th>Added</th>
                <th>Deleted</th>
                <th>Time Spent</th>
                <th>Last Active</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${sessionsRowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const contentArea = document.getElementById("dashboardContent");
    if (contentArea) {
      contentArea.innerHTML = greetingHtml + statsGridHtml + sessionsTableHtml;

      // Bind open buttons
      contentArea.querySelectorAll(".dashboard_open_sess_btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.sound?.key();
          const sessId = btn.getAttribute("data-session-id");
          const s = this.sessions.switchSession(sessId);
          this.close();
          if (this.onSelectSession) this.onSelectSession(s);
          if (this.onReturnToEditor) this.onReturnToEditor();
        });
      });

      // Bind edit goal button
      contentArea.querySelector("#editGoalBtn")?.addEventListener("click", () => {
        this.sound?.key();
        const currentGoal = user && user.dailyGoal ? user.dailyGoal : 500;
        const input = prompt("Set your daily word target:", String(currentGoal));
        if (input !== null) {
          const num = parseInt(input, 10);
          if (!isNaN(num) && num > 0) {
            this.auth.updateGoal(num);
            this.render();
          }
        }
      });
    }
  }
}
