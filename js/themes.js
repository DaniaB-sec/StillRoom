// StillRoom Shared Theme Presets, Custom Tumblr-style Theme Applier & Starfield

export const THEME_PRESETS = {
  stillroom: {
    name: "StillRoom Classic",
    desc: "Warm cocoa, parchment, and ember terracotta.",
    bg: "#1d1815",
    surface: "#26201c",
    elevated: "#2f2823",
    text: "#f3ece2",
    secondary: "#cbbfae",
    muted: "#988b7a",
    accent: "#b46a47",
    accentHover: "#c97a54",
    parchment: "#ece2d2",
    font: '"Inter", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  midnight: {
    name: "Midnight Ink",
    desc: "Deep slate night sky with cool silver and steel blue.",
    bg: "#0e1318",
    surface: "#161d24",
    elevated: "#1f2933",
    text: "#e9eff5",
    secondary: "#b8c4d0",
    muted: "#7c8b99",
    accent: "#4f83ad",
    accentHover: "#649ac4",
    parchment: "#dce5ee",
    font: '"Inter", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  moss: {
    name: "Moss & Parchment",
    desc: "Quiet forest green, soft sage, and warm cream.",
    bg: "#141c17",
    surface: "#1c2720",
    elevated: "#24332a",
    text: "#eef2ea",
    secondary: "#c2ccb9",
    muted: "#87967f",
    accent: "#6d966a",
    accentHover: "#80ab7d",
    parchment: "#e6ebe0",
    font: 'Georgia, "Times New Roman", serif',
  },
  velvet: {
    name: "Velvet Plum",
    desc: "Dusky burgundy, rosewood accents, and soft blush.",
    bg: "#1d1319",
    surface: "#271a22",
    elevated: "#33222d",
    text: "#f5eaf0",
    secondary: "#cfb9c6",
    muted: "#987f8d",
    accent: "#b85d7b",
    accentHover: "#cc708e",
    parchment: "#f0dfe8",
    font: 'Georgia, "Times New Roman", serif',
  },
  sunlit: {
    name: "Sunlit Paper",
    desc: "Daylight cream desk with espresso ink and ochre.",
    bg: "#f3ede2",
    surface: "#ebe2d2",
    elevated: "#e1d6c3",
    text: "#261f18",
    secondary: "#524538",
    muted: "#7e6e5e",
    accent: "#a95c32",
    accentHover: "#bd6d41",
    parchment: "#2b221a",
    font: 'Georgia, "Times New Roman", serif',
  },
  terminal: {
    name: "Phosphor Night",
    desc: "Obsidian dark with gentle mint-amber typewriter glow.",
    bg: "#0a0d0c",
    surface: "#121715",
    elevated: "#1a221f",
    text: "#e2efe8",
    secondary: "#a9c2b5",
    muted: "#6e877a",
    accent: "#4aa879",
    accentHover: "#5dbe8d",
    parchment: "#d8efe3",
    font: '"Courier Prime", monospace',
  },
};

export function applyUserTheme(user) {
  const root = document.documentElement;
  const presetKey = user?.themePreset || localStorage.getItem("stillroom:theme_preset") || "stillroom";
  const custom = user?.customTheme || (() => {
    try { return JSON.parse(localStorage.getItem("stillroom:custom_theme") || "{}"); } catch { return {}; }
  })();

  const base = THEME_PRESETS[presetKey] || THEME_PRESETS.stillroom;
  const merged = presetKey === "custom" ? { ...THEME_PRESETS.stillroom, ...custom } : base;

  root.style.setProperty("--bg-primary", merged.bg);
  root.style.setProperty("--bg-surface", merged.surface);
  root.style.setProperty("--bg-elevated", merged.elevated || merged.surface);
  root.style.setProperty("--text-primary", merged.text);
  root.style.setProperty("--text-secondary", merged.secondary || merged.text);
  root.style.setProperty("--text-muted", merged.muted || "#988b7a");
  root.style.setProperty("--accent", merged.accent);
  root.style.setProperty("--accent-hover", merged.accentHover || merged.accent);
  root.style.setProperty("--parchment", merged.parchment || merged.text);

  // Sync Ledger (--sr-*) variables as well
  root.style.setProperty("--sr-bg", merged.bg);
  root.style.setProperty("--sr-surface", merged.surface);
  root.style.setProperty("--sr-surface-soft", merged.elevated || merged.surface);
  root.style.setProperty("--sr-ivory", merged.text);
  root.style.setProperty("--sr-latte", merged.secondary || merged.text);
  root.style.setProperty("--sr-muted", merged.muted || "#988b7a");
  root.style.setProperty("--sr-cta", merged.accent);
  root.style.setProperty("--sr-cta-hover", merged.accentHover || merged.accent);

  if (merged.font) document.body.style.fontFamily = merged.font;

  localStorage.setItem("stillroom:theme_preset", presetKey);
  if (presetKey === "custom") {
    localStorage.setItem("stillroom:custom_theme", JSON.stringify(merged));
  } else {
    localStorage.removeItem("stillroom:custom_theme");
  }
}

export function initStarfield(canvasId = "srStarCanvas") {
  const starCanvas = document.getElementById(canvasId);
  if (!starCanvas || !starCanvas.getContext) return;
  const ctx = starCanvas.getContext("2d");
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  let stars = [];
  let cw = 0, ch = 0;

  const buildStars = () => {
    const rect = starCanvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = Math.max(320, Math.floor(rect.width));
    ch = Math.max(260, Math.floor(rect.height));
    starCanvas.width = cw * dpr;
    starCanvas.height = ch * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.min(90, Math.max(40, Math.floor(cw / 18)));
    stars = Array.from({ length: count }, (_, i) => {
      const isSpark = i % 9 === 0;
      const isWarm = i % 3 !== 0;
      return {
        x: Math.random() * cw,
        y: 10 + Math.pow(Math.random(), 1.15) * (ch - 32),
        r: isSpark ? 1.4 + Math.random() * 1.1 : 0.65 + Math.random() * 1.2,
        baseAlpha: 0.25 + Math.random() * 0.55,
        speed: 0.0007 + Math.random() * 0.0014,
        phase: Math.random() * Math.PI * 2,
        isSpark,
        color: isWarm ? "246, 216, 164" : "243, 236, 226",
      };
    });
  };

  const drawSparkle = (x, y, size, alpha, rgb) => {
    ctx.save();
    ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(x, y - size * 2.8);
    ctx.quadraticCurveTo(x + size * 0.35, y - size * 0.35, x + size * 2.8, y);
    ctx.quadraticCurveTo(x + size * 0.35, y + size * 0.35, x, y + size * 2.8);
    ctx.quadraticCurveTo(x - size * 0.35, y + size * 0.35, x - size * 2.8, y);
    ctx.quadraticCurveTo(x - size * 0.35, y - size * 0.35, x, y - size * 2.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const renderStars = (t) => {
    ctx.clearRect(0, 0, cw, ch);
    for (const s of stars) {
      const wave = reduceMotion ? 0.5 : (Math.sin(t * s.speed + s.phase) + 1) * 0.5;
      const alpha = Math.min(0.95, s.baseAlpha * (0.45 + 0.75 * wave));
      if (s.isSpark) {
        drawSparkle(s.x, s.y, s.r, alpha, s.color);
      } else {
        ctx.fillStyle = `rgba(${s.color}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!reduceMotion) requestAnimationFrame(renderStars);
  };

  buildStars();
  window.addEventListener("resize", buildStars);
  requestAnimationFrame(renderStars);
}
