// StillRoom Typewriter Editor Engine - Physics, Cursor Tracking, and Layout

import {
  PAPERS,
  FONTS,
  getPaperBackground,
  getLightRgba,
  countWords,
  getPageTitle,
  INITIAL_TEXT,
} from "./config.js";

function springStep(state, stiffness, dt) {
  const delta = state.x - state.target;
  const exp = Math.exp(-stiffness * dt);
  const term = (state.v + stiffness * delta) * dt;
  state.x = state.target + (delta + term) * exp;
  state.v = (state.v - term * stiffness) * exp;
  return Math.abs(state.x - state.target) > 0.05 || Math.abs(state.v) > 0.5;
}

export class TypewriterEditor {
  constructor({
    soundEngine,
    config,
    onSaveStateChange,
    onWordCountChange,
    onTitleChange,
    onInputText,
  }) {
    this.sound = soundEngine;
    this.config = config;
    this.onSaveStateChange = onSaveStateChange;
    this.onWordCountChange = onWordCountChange;
    this.onTitleChange = onTitleChange;
    this.onInputText = onInputText;
    this.lastTextValue = "";

    // DOM Elements
    this.roomEl = document.querySelector(".editor_room__i3Bvr");
    this.vignetteEl = document.querySelector(".editor_vignette__yTgc6");
    this.beamEl = document.querySelector(".editor_beam__o0OZX");
    this.haloEl = document.querySelector(".editor_halo__TOAEU");
    this.stageEl = document.querySelector(".editor_stage__BNkOE");
    this.columnEl = document.querySelector(".editor_column__pgk_a");
    this.textEl = document.querySelector(".editor_text__Znixu");
    this.mirrorEl = document.querySelector(".editor_mirror__Ep84e");
    this.gaugeEl = document.querySelector(".editor_gauge__I9WnJ");
    this.railEl = document.querySelector(".editor_rail__wzRkQ");
    this.guideEl = document.querySelector(".editor_guide__62kfb");
    this.carriageEl = document.querySelector(".editor_carriage__wiCbD");

    // Zero-width space marker for measuring exact text caret position
    this.cursorSpan = document.createElement("span");
    this.cursorSpan.textContent = "\u200B";

    this.metrics = { charW: 10.8, cols: 64, colLeft: 0, colWidth: 0 };
    this.cursorMetrics = { x: 0, y: 0, row: 0, col: 0 };
    this.springState = {
      y: { x: 0, v: 0, target: 0 },
      lx: { x: 0, v: 0, target: 0 },
    };

    this.scrollOffset = 0;
    this.isAnimating = false;
    this.lastTime = 0;
    this.isImmediate = true;
    this.saveTimeout = null;

    this.bindEvents();
    this.loadState();
    this.applyTheme();
    this.recalculateLayout();
    this.isImmediate = true;
    this.stepPhysics(true);
    this.textEl.focus({ preventScroll: true });

    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        this.recalculateLayout();
        this.isImmediate = true;
        this.stepPhysics(true);
      });
    }
  }

  bindEvents() {
    this.textEl.addEventListener("input", (e) => this.handleInput(e));
    this.textEl.addEventListener("beforeinput", (e) => this.handleBeforeInput(e));
    this.textEl.addEventListener("keydown", (e) => this.handleKeyDown(e));
    this.textEl.addEventListener("cut", (e) => this.handleCut(e));
    this.textEl.addEventListener("paste", (e) => this.handlePaste(e));
    this.textEl.addEventListener("drop", (e) => {
      if (this.config.noBackspace) {
        e.preventDefault();
        this.sound.blocked();
      }
    });
    this.textEl.addEventListener("pointerup", () => {
      if (this.config.noBackspace) {
        requestAnimationFrame(() => this.enforceForwardOnlySelection());
      }
    });
    this.textEl.addEventListener("focus", () => {
      if (this.config.noBackspace) {
        this.enforceForwardOnlySelection();
      }
    });

    document.addEventListener("selectionchange", () => {
      if (document.activeElement === this.textEl) {
        this.enforceForwardOnlySelection();
        this.cursorMetrics = this.measureCursor();
        this.stepPhysics(true);
      }
    });

    window.addEventListener("resize", () => {
      this.recalculateLayout();
      this.isImmediate = true;
      this.stepPhysics(true);
    });

    this.roomEl.addEventListener("wheel", (e) => {
      this.scrollOffset = Math.min(
        Math.max(0, this.scrollOffset - e.deltaY),
        this.cursorMetrics.y
      );
      this.stepPhysics(true);
    });

    this.roomEl.addEventListener("pointerdown", (e) => {
      if (e.target === this.roomEl || e.target.dataset.stage) {
        e.preventDefault();
        this.textEl.focus();
      }
    });
  }

  loadState() {
    // Manuscript content is managed per-draft by StillRoomStorage + home.html.
    // Keep initial placeholder only until the active draft is loaded.
    const initial = INITIAL_TEXT;
    this.textEl.value = initial;
    this.lastTextValue = initial;
    this.textEl.setSelectionRange(initial.length, initial.length);

    const count = countWords(initial);
    if (this.onWordCountChange) this.onWordCountChange(count);
    if (this.onTitleChange) this.onTitleChange(getPageTitle(initial));
  }

  saveState() {
    // Persist settings only; manuscript text is saved per-draft by home.html
    try {
      localStorage.setItem(
        "stillroom:page",
        JSON.stringify({
          settings: this.config,
          updatedAt: new Date().toISOString(),
        })
      );
    } catch (err) {
      console.warn("Could not save settings locally:", err);
    }
  }

  recalculateLayout() {
    const charW = this.gaugeEl.getBoundingClientRect().width / 10 || 10.8;
    const cols = Math.max(
      20,
      Math.floor(Math.min(window.innerWidth - 48, 64 * charW) / charW)
    );
    const colWidth = cols * charW;
    const colLeft = Math.round((window.innerWidth - colWidth) / 2);

    this.metrics = { charW, cols, colLeft, colWidth };
    this.textEl.style.width = `${colWidth}px`;
    this.mirrorEl.style.width = `${colWidth}px`;
    this.columnEl.style.left = `${colLeft}px`;

    this.cursorMetrics = this.measureCursor();
  }

  measureCursor() {
    const text = this.textEl.value;
    const selPos =
      this.textEl.selectionDirection === "backward"
        ? this.textEl.selectionStart
        : this.textEl.selectionEnd;

    this.mirrorEl.textContent = "";
    this.mirrorEl.append(
      document.createTextNode(text.slice(0, selPos)),
      this.cursorSpan,
      document.createTextNode(text.slice(selPos))
    );

    const x = this.cursorSpan.offsetLeft;
    const y = this.cursorSpan.offsetTop;
    this.textEl.style.height = `${Math.max(34, this.mirrorEl.offsetHeight)}px`;

    return {
      x,
      y,
      row: Math.round(y / 34),
      col: Math.round(x / this.metrics.charW),
    };
  }

  focalY() {
    const pct = Math.min(84, Math.max(25, Number(this.config.linePosition ?? 64)));
    return Math.round((pct / 100) * window.innerHeight);
  }

  previewLinePosition(pct) {
    const clamped = Math.min(84, Math.max(25, Math.round(pct)));
    this.config.linePosition = clamped;
    this.isImmediate = true;
    this.stepPhysics(true);
    return clamped;
  }

  updateTargets() {
    this.springState.lx.target = this.metrics.colLeft + this.cursorMetrics.x;
    this.springState.y.target =
      this.focalY() - 34 - 26 - this.cursorMetrics.y + this.scrollOffset;
  }

  renderPhysics() {
    const { y, lx } = this.springState;
    this.columnEl.style.transform = `translate3d(0, ${y.x.toFixed(2)}px, 0)`;

    const focal = this.focalY();
    const cursorX = lx.x + this.metrics.charW / 2;

    this.railEl.style.transform = `translate3d(0, ${focal}px, 0)`;
    this.carriageEl.style.transform = `translate3d(${cursorX.toFixed(2)}px, ${focal}px, 0)`;
    this.guideEl.style.transform = `translate3d(${cursorX.toFixed(2)}px, ${focal}px, 0)`;

    const center = this.metrics.colLeft + this.metrics.colWidth / 2;
    const offsetFromCenter = cursorX - center;
    const rot =
      -10 *
      Math.max(
        -1,
        Math.min(1, offsetFromCenter / Math.max(1, this.metrics.colWidth / 2))
      );
    this.beamEl.style.transform = `translate3d(${cursorX.toFixed(2)}px, ${focal - 8}px, 0) rotate(${rot.toFixed(2)}deg)`;

    this.haloEl.style.transform = `translate3d(${cursorX.toFixed(2)}px, ${focal - 150}px, 0)`;
    this.stageEl.style.setProperty("--lx", `${cursorX.toFixed(1)}px`);
    this.stageEl.style.setProperty("--ly", `${focal - 40}px`);
  }

  stepPhysics(highFreq = true) {
    this.updateTargets();

    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      this.isImmediate
    ) {
      for (const axis of Object.values(this.springState)) {
        axis.x = axis.target;
        axis.v = 0;
      }
      this.isImmediate = false;
      this.renderPhysics();
      return;
    }

    const stiffnessY = highFreq ? 60 : 24;
    if (this.isAnimating) return;
    this.isAnimating = true;
    this.lastTime = performance.now();

    const frame = (now) => {
      const dt = Math.min(0.034, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      const movingY = springStep(this.springState.y, stiffnessY, dt);
      const movingX = springStep(this.springState.lx, 34, dt);
      this.renderPhysics();

      if (movingY || movingX) {
        requestAnimationFrame(frame);
      } else {
        this.isAnimating = false;
      }
    };
    requestAnimationFrame(frame);
  }

  enforceForwardOnlySelection() {
    if (!this.config.noBackspace) return false;
    const len = this.textEl.value.length;
    if (
      this.textEl.selectionStart !== len ||
      this.textEl.selectionEnd !== len
    ) {
      this.textEl.setSelectionRange(len, len);
      return true;
    }
    return false;
  }

  handleKeyDown(e) {
    if (this.config.noBackspace) {
      const key = e.key.toLowerCase();
      const meta = e.metaKey || e.ctrlKey;
      if (
        e.key === "Backspace" ||
        e.key === "Delete" ||
        [
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "Home",
          "End",
          "PageUp",
          "PageDown",
        ].includes(e.key) ||
        (meta && ["x", "z", "y", "a"].includes(key))
      ) {
        e.preventDefault();
        this.sound.blocked();
      }
    }
  }

  handleBeforeInput(e) {
    if (!this.config.noBackspace) return;
    const inputType = e.inputType || "";
    if (
      inputType.startsWith("delete") ||
      inputType === "historyUndo" ||
      inputType === "historyRedo"
    ) {
      e.preventDefault();
      this.sound.blocked();
      return;
    }

    if (
      inputType.startsWith("insert") &&
      this.textEl.selectionStart !== this.textEl.selectionEnd
    ) {
      e.preventDefault();
      const end = this.textEl.selectionEnd;
      const char =
        inputType === "insertLineBreak" || inputType === "insertParagraph"
          ? "\n"
          : e.data || "";
      this.textEl.setRangeText(char, end, end, "end");
      this.textEl.dispatchEvent(
        new InputEvent("input", { bubbles: true, inputType, data: char })
      );
    }
  }

  handleCut(e) {
    if (this.config.noBackspace) {
      e.preventDefault();
      this.sound.blocked();
    }
  }

  handlePaste(e) {
    if (!this.config.noBackspace) return;
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData)?.getData("text");
    if (!text) return;
    const len = this.textEl.value.length;
    this.textEl.setSelectionRange(len, len);
    this.textEl.setRangeText(text, len, len, "end");
    this.textEl.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertFromPaste", data: text })
    );
  }

  handleInput(e) {
    const native = e;
    const inputType = native.inputType || "";
    const prevCursor = this.cursorMetrics;
    const newCursor = this.measureCursor();
    this.cursorMetrics = newCursor;
    this.scrollOffset = 0;

    let carriageLineBreak = false;

    if (this.config.sound) {
      if (
        inputType === "insertLineBreak" ||
        inputType === "insertParagraph"
      ) {
        if (this.config.carriageReturn) this.sound.carriageReturn();
        carriageLineBreak = true;
      } else if (inputType.startsWith("insert")) {
        if (this.config.keySounds) {
          if (native.data === " ") {
            this.sound.space();
          } else {
            this.sound.key();
          }
        }

        if (newCursor.row > prevCursor.row) {
          if (this.config.carriageReturn) this.sound.carriageReturn();
          carriageLineBreak = true;
        } else if (this.config.bell) {
          const margin = this.metrics.cols - 8;
          if (prevCursor.col < margin && newCursor.col >= margin) {
            this.sound.bell();
          }
        }
      } else if (inputType.startsWith("delete") && this.config.keySounds) {
        this.sound.erase();
      }
    }

    const prevText = this.lastTextValue || "";
    const text = this.textEl.value;
    if (this.onInputText) {
      this.onInputText(prevText, text);
    }
    this.lastTextValue = text;

    const count = countWords(text);
    if (this.onWordCountChange) this.onWordCountChange(count);
    if (this.onTitleChange) this.onTitleChange(getPageTitle(text));

    this.saveState();
    this.stepPhysics(!carriageLineBreak);
  }

  applyTheme() {
    const paper = PAPERS[this.config.paper] || PAPERS.velin;
    const font = FONTS[this.config.font] || FONTS.courier;

    this.roomEl.style.background = getPaperBackground(paper);
    this.roomEl.style.color = paper.ink;
    this.roomEl.style.setProperty("--page-font", font.cssVar);
    this.roomEl.style.setProperty("--faded", paper.faded);
    this.roomEl.dataset.dark = paper.dark ? "true" : "false";

    // Vignette
    this.vignetteEl.style.background = `radial-gradient(ellipse 120% 90% at 50% 55%, rgba(0,0,0,0) 45%, ${paper.edge} 100%)`;

    // Lighting
    const light = getLightRgba(
      this.config.warmth,
      this.config.intensity,
      paper.dark
    );
    const haloSpan = 300 + 2.6 * this.config.halo;
    const spreadAngle = 44 + 0.3 * this.config.halo;

    this.beamEl.style.width = `${3 * haloSpan}px`;
    this.beamEl.style.height = `${1.5 * haloSpan}px`;
    this.beamEl.style.marginLeft = `${-(1.5 * haloSpan)}px`;
    this.beamEl.style.marginTop = `${-(1.5 * haloSpan)}px`;
    this.beamEl.style.background = `radial-gradient(ellipse 42% 72% at 50% 100%, ${light(1)} 0%, ${light(0.97)} 20%, ${light(0.78)} 40%, ${light(0.38)} 66%, ${light(0.08)} 88%, ${light(0)} 100%)`;
    this.beamEl.style.setProperty("--spread", `${spreadAngle}deg`);
    if (paper.texture) {
      this.beamEl.style.mixBlendMode = "overlay";
    } else {
      this.beamEl.style.mixBlendMode = "normal";
    }

    this.haloEl.style.background = `radial-gradient(ellipse 50% 50% at 50% 50%, ${light(0.12)} 0%, ${light(0.05)} 45%, ${light(0)} 100%)`;
    this.stageEl.style.setProperty("--lr", `${Math.round(haloSpan)}px`);

    this.railEl.dataset.machine = this.config.machine;
    this.carriageEl.dataset.machine = this.config.machine;

    this.textEl.spellcheck = this.config.spellcheck;

    this.sound.configure({
      machine: this.config.machine,
      volume: this.config.volume,
      keyVolume: this.config.keyVolume,
      ambienceVolume: this.config.ambienceVolume,
      muted: !this.config.sound,
    });
    this.sound.setAmbience(this.config.sound ? this.config.ambience : "silence");
  }

  updateConfig(newConfig) {
    this.config = { ...this.config, ...newConfig };
    this.applyTheme();
    this.recalculateLayout();
    this.isImmediate = true;
    this.stepPhysics(true);
    this.saveState();
  }

  getText() {
    return this.textEl.value;
  }

  setText(newText) {
    this.textEl.value = newText || "";
    this.lastTextValue = newText || "";
    this.textEl.setSelectionRange(this.textEl.value.length, this.textEl.value.length);
    const count = countWords(this.textEl.value);
    if (this.onWordCountChange) this.onWordCountChange(count);
    if (this.onTitleChange) this.onTitleChange(getPageTitle(this.textEl.value));
    this.recalculateLayout();
    this.isImmediate = true;
    this.stepPhysics(true);
  }
}
