// StillRoom Settings Drawer - Full Personal Customization (All Unlocked)

import { PAPERS, FONTS, MACHINES, AMBIENCES } from "./config.js";

export class TypewriterSettings {
  constructor({ editor, sound, toolbar, onAdjustLine }) {
    this.editor = editor;
    this.sound = sound;
    this.toolbar = toolbar;
    this.onAdjustLine = onAdjustLine;

    this.drawer = document.getElementById("settingsDrawer");
    this.closeBtn = document.getElementById("settingsCloseBtn");
    this.tabButtons = document.querySelectorAll(".settings_tab__Ixb9Q");
    this.contentPanels = document.querySelectorAll("[data-settings-panel]");

    this.activeTab = "page";
    this.isOpen = false;

    this.initControls();
    this.bindEvents();
  }

  open() {
    this.isOpen = true;
    this.drawer.setAttribute("data-open", "true");
    this.drawer.focus();
    this.syncControls();
  }

  close() {
    this.isOpen = false;
    this.drawer.setAttribute("data-open", "false");
    this.editor.textEl.focus();
  }

  toggle() {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  setTab(tabId) {
    this.activeTab = tabId;
    this.tabButtons.forEach((btn) => {
      if (btn.dataset.tab === tabId) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    this.contentPanels.forEach((panel) => {
      panel.style.display = panel.dataset.settingsPanel === tabId ? "block" : "none";
    });
  }

  bindEvents() {
    this.closeBtn.addEventListener("click", () => this.close());

    this.tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        this.setTab(btn.dataset.tab);
      });
    });

    window.addEventListener("pointerdown", (e) => {
      if (
        this.isOpen &&
        !this.drawer.contains(e.target) &&
        !e.target.closest("[data-keep-panel]")
      ) {
        this.close();
      }
    });

    window.addEventListener("keydown", (e) => {
      if (this.isOpen && e.key === "Escape") {
        this.close();
      }
    });
  }

  initControls() {
    // Paper select
    const paperSelect = document.getElementById("settingPaper");
    paperSelect.innerHTML = "";
    for (const [id, paper] of Object.entries(PAPERS)) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = paper.name;
      paperSelect.appendChild(opt);
    }
    paperSelect.addEventListener("change", (e) => {
      this.editor.updateConfig({ paper: e.target.value });
    });

    // Font select
    const fontSelect = document.getElementById("settingFont");
    fontSelect.innerHTML = "";
    for (const [id, font] of Object.entries(FONTS)) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = font.name;
      fontSelect.appendChild(opt);
    }
    fontSelect.addEventListener("change", (e) => {
      this.editor.updateConfig({ font: e.target.value });
    });

    // Machine select
    const machineSelect = document.getElementById("settingMachine");
    machineSelect.innerHTML = "";
    for (const [id, machine] of Object.entries(MACHINES)) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = machine.name;
      machineSelect.appendChild(opt);
    }
    machineSelect.addEventListener("change", (e) => {
      this.editor.updateConfig({ machine: e.target.value });
    });

    // Sliders
    const setupSlider = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("input", (e) => {
        const val = Number(e.target.value);
        el.style.setProperty("--v", `${val}%`);
        this.editor.updateConfig({ [key]: val });
      });
    };

    setupSlider("settingWarmth", "warmth");
    setupSlider("settingIntensity", "intensity");
    setupSlider("settingHalo", "halo");
    setupSlider("settingVolume", "volume");

    // Independent Typewriter and Ambience Volume sliders
    const keyVolEl = document.getElementById("settingKeyVolume");
    if (keyVolEl) {
      keyVolEl.addEventListener("input", (e) => {
        const val = Number(e.target.value);
        keyVolEl.style.setProperty("--v", `${val}%`);
        this.sound.setKeyVolume(val);
        this.editor.updateConfig({ keyVolume: val });
      });
    }

    const ambVolEl = document.getElementById("settingAmbienceVolume");
    if (ambVolEl) {
      ambVolEl.addEventListener("input", (e) => {
        const val = Number(e.target.value);
        ambVolEl.style.setProperty("--v", `${val}%`);
        this.sound.setAmbienceVolume(val);
        this.editor.updateConfig({ ambienceVolume: val });
      });
    }

    // Switches
    const setupSwitch = (id, key, onToggle) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("click", async () => {
        const next = el.getAttribute("aria-checked") !== "true";
        el.setAttribute("aria-checked", next ? "true" : "false");
        if (key === "sound" && next) {
          await this.sound.wake();
        }
        this.editor.updateConfig({ [key]: next });
        if (onToggle) onToggle(next);
      });
    };

    setupSwitch("settingSound", "sound", () => {
      this.toolbar?.updateSoundButton();
    });
    setupSwitch("settingKeySounds", "keySounds");
    setupSwitch("settingBell", "bell");
    setupSwitch("settingCarriageReturn", "carriageReturn");

    // Ambience select
    const ambienceSelect = document.getElementById("settingAmbience");
    if (ambienceSelect) {
      ambienceSelect.innerHTML = "";
      for (const [id, label] of Object.entries(AMBIENCES)) {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = label;
        ambienceSelect.appendChild(opt);
      }
      ambienceSelect.addEventListener("change", (e) => {
        this.editor.updateConfig({ ambience: e.target.value });
      });
    }

    // Writing tab switches
    setupSwitch("settingForwardOnly", "noBackspace", (val) => {
      this.toolbar?.updateForwardOnlyButton();
      if (val) this.editor.enforceForwardOnlySelection();
    });
    setupSwitch("settingSpellcheck", "spellcheck");

    // Adjust typewriter line height trigger
    const adjustLineBtn = document.getElementById("adjustLineBtn");
    if (adjustLineBtn) {
      adjustLineBtn.addEventListener("click", () => {
        this.sound?.click();
        this.close();
        if (this.onAdjustLine) this.onAdjustLine();
      });
    }
  }

  syncControls() {
    const c = this.editor.config;

    const paperEl = document.getElementById("settingPaper");
    if (paperEl) paperEl.value = c.paper;
    const fontEl = document.getElementById("settingFont");
    if (fontEl) fontEl.value = c.font;
    const machineEl = document.getElementById("settingMachine");
    if (machineEl) machineEl.value = c.machine;

    const setSlider = (id, val) => {
      const el = document.getElementById(id);
      if (el) {
        el.value = val;
        el.style.setProperty("--v", `${val}%`);
      }
    };

    setSlider("settingWarmth", c.warmth);
    setSlider("settingIntensity", c.intensity);
    setSlider("settingHalo", c.halo);
    setSlider("settingVolume", c.volume);
    setSlider("settingKeyVolume", c.keyVolume != null ? c.keyVolume : 75);
    setSlider("settingAmbienceVolume", c.ambienceVolume != null ? c.ambienceVolume : 45);

    const setSwitch = (id, val) => {
      const el = document.getElementById(id);
      if (el) {
        el.setAttribute("aria-checked", val ? "true" : "false");
      }
    };

    setSwitch("settingSound", c.sound);
    setSwitch("settingKeySounds", c.keySounds);
    setSwitch("settingBell", c.bell);
    setSwitch("settingCarriageReturn", c.carriageReturn);
    const ambEl = document.getElementById("settingAmbience");
    if (ambEl) ambEl.value = c.ambience;

    setSwitch("settingForwardOnly", c.noBackspace);
    setSwitch("settingSpellcheck", c.spellcheck);
  }
}
