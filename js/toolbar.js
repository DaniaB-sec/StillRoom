// StillRoom Toolbar - Top Navigation, Toggles, and Export Actions

export class TypewriterToolbar {
  constructor({
    editor,
    sound,
    auth,
    onOpenSettings,
    onToggleSidebar,
    onOpenAuth,
    onOpenVersionHistory,
    onExportBackup,
    getActiveTitle,
  }) {
    this.editor = editor;
    this.sound = sound;
    this.auth = auth;
    this.onOpenSettings = onOpenSettings;
    this.onToggleSidebar = onToggleSidebar;
    this.onOpenAuth = onOpenAuth;
    this.onOpenVersionHistory = onOpenVersionHistory;
    this.onExportBackup = onExportBackup;
    this.getActiveTitle = getActiveTitle;

    this.sidebarToggleBtn = document.getElementById("sidebarToggleBtn");
    this.soundBtn = document.getElementById("soundToggleBtn");
    this.forwardOnlyBtn = document.getElementById("forwardOnlyBtn");
    this.fullscreenBtn = document.getElementById("fullscreenBtn");
    this.settingsBtn = document.getElementById("settingsBtn");
    this.exportBtn = document.getElementById("exportBtn");
    this.exportMenu = document.getElementById("exportMenu");
    this.saveStatusEl = document.getElementById("saveStatus");
    this.saveStatusIcon = document.getElementById("saveStatusIcon");
    this.saveStatusText = document.getElementById("saveStatusText");

    this.bindEvents();
    this.updateSoundButton();
    this.updateForwardOnlyButton();
  }

  bindEvents() {
    this.sidebarToggleBtn?.addEventListener("click", () => {
      if (this.onToggleSidebar) this.onToggleSidebar();
    });

    this.soundBtn.addEventListener("click", async () => {
      const nextSound = !this.editor.config.sound;
      if (nextSound) {
        await this.sound.wake();
      }
      this.editor.updateConfig({ sound: nextSound });
      this.updateSoundButton();
      this.editor.textEl.focus();
    });

    this.forwardOnlyBtn.addEventListener("click", () => {
      const nextNoBackspace = !this.editor.config.noBackspace;
      this.editor.updateConfig({ noBackspace: nextNoBackspace });
      this.updateForwardOnlyButton();
      this.editor.enforceForwardOnlySelection();
      this.editor.textEl.focus();
    });

    this.fullscreenBtn.addEventListener("click", () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    });

    this.settingsBtn.addEventListener("click", () => {
      if (this.onOpenSettings) this.onOpenSettings();
    });

    // Export dropdown
    this.exportBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = this.exportMenu.getAttribute("data-open") === "true";
      this.exportMenu.setAttribute("data-open", isOpen ? "false" : "true");
      this.exportBtn.setAttribute("aria-expanded", isOpen ? "false" : "true");
    });

    document.addEventListener("click", (e) => {
      if (!this.exportMenu.contains(e.target) && e.target !== this.exportBtn) {
        this.exportMenu.setAttribute("data-open", "false");
        this.exportBtn.setAttribute("aria-expanded", "false");
      }
    });

    document.getElementById("exportTxt")?.addEventListener("click", () => {
      const name = this.sanitizeFilename(this.getActiveTitle?.() || "stillroom-draft");
      this.downloadFile(`${name}.txt`, this.editor.getText(), "text/plain;charset=utf-8");
      this.exportMenu.setAttribute("data-open", "false");
    });

    document.getElementById("exportMd")?.addEventListener("click", () => {
      const name = this.sanitizeFilename(this.getActiveTitle?.() || "stillroom-draft");
      this.downloadFile(`${name}.md`, this.editor.getText(), "text/markdown;charset=utf-8");
      this.exportMenu.setAttribute("data-open", "false");
    });

    document.getElementById("exportBackup")?.addEventListener("click", () => {
      this.exportMenu.setAttribute("data-open", "false");
      if (this.onExportBackup) this.onExportBackup();
    });

    document.getElementById("openVersionHistoryBtn")?.addEventListener("click", () => {
      this.exportMenu.setAttribute("data-open", "false");
      if (this.onOpenVersionHistory) this.onOpenVersionHistory();
    });

    document.getElementById("exportPrint")?.addEventListener("click", () => {
      this.exportMenu.setAttribute("data-open", "false");
      window.print();
    });
  }

  sanitizeFilename(raw) {
    const cleaned = String(raw || "stillroom-draft")
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .slice(0, 64);
    return cleaned || "stillroom-draft";
  }

  downloadFile(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  updateSoundButton() {
    const on = this.editor.config.sound;
    this.soundBtn.setAttribute("aria-pressed", on ? "true" : "false");
    this.soundBtn.setAttribute(
      "aria-label",
      on ? "Turn sound off" : "Turn sound on"
    );

    const soundOnSvg = document.getElementById("iconSoundOn");
    const soundOffSvg = document.getElementById("iconSoundOff");
    if (soundOnSvg && soundOffSvg) {
      soundOnSvg.style.display = on ? "block" : "none";
      soundOffSvg.style.display = on ? "none" : "block";
    }
  }

  updateForwardOnlyButton() {
    const on = this.editor.config.noBackspace;
    this.forwardOnlyBtn.setAttribute("aria-pressed", on ? "true" : "false");
  }

  setSaveState(state) {
    this.saveStatusIcon?.setAttribute("data-state", state);
    this.saveStatusEl?.setAttribute("data-state", state);
    if (state === "saving") {
      this.saveStatusText.textContent = "Saving…";
    } else if (state === "syncing") {
      this.saveStatusText.textContent = "Syncing…";
    } else if (state === "offline") {
      this.saveStatusText.textContent = "Offline changes";
    } else if (state === "error") {
      this.saveStatusText.textContent = "Error";
    } else {
      this.saveStatusText.textContent = "Saved";
    }
  }
}
