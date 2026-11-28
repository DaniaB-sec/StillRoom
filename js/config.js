// StillRoom Configuration, Themes, and Defaults

export const DEFAULT_CONFIG = {
  paper: "velin",
  font: "courier",
  machine: "portable",
  linePosition: 64,
  warmth: 55,
  intensity: 85,
  halo: 50,
  volume: 70,
  keyVolume: 75,
  ambienceVolume: 45,
  sound: true,
  keySounds: true,
  bell: true,
  carriageReturn: true,
  ambience: "silence",
  noBackspace: false,
  spellcheck: false,
  showDeletedWords: true,
  showActivity: true,
};

export const PAPERS = {
  bond: {
    id: "bond",
    name: "Bond",
    background: "#FFFFFF",
    ink: "#17150F",
    faded: "23,21,15",
    edge: "rgba(0,0,0,0.22)",
    ambient: 0.5,
    dark: false,
  },
  velin: {
    id: "velin",
    name: "Vélin",
    background: "#F1EBE6",
    ink: "#2A251C",
    faded: "42,37,28",
    edge: "rgba(0,0,0,0.22)",
    ambient: 0.5,
    dark: false,
  },
  vintage: {
    id: "vintage",
    name: "Vintage",
    background: "#EBE1CB",
    ink: "#2B2318",
    faded: "43,35,24",
    edge: "rgba(0,0,0,0.24)",
    ambient: 0.5,
    dark: false,
    texture: "./assets/paper-vintage.svg",
  },
  nuit: {
    id: "nuit",
    name: "Nuit",
    background: "#1B1A18",
    ink: "#E9E3D6",
    faded: "233,227,214",
    edge: "rgba(0,0,0,0.4)",
    ambient: 0.62,
    dark: true,
  },
};

export const FONTS = {
  courier: {
    id: "courier",
    name: "Courier Prime",
    cssVar: "var(--font-courier)",
  },
  elite: {
    id: "elite",
    name: "Special Elite",
    cssVar: "var(--font-elite)",
  },
  cutive: {
    id: "cutive",
    name: "Cutive Mono",
    cssVar: "var(--font-cutive)",
  },
};

export const MACHINES = {
  portable: {
    id: "portable",
    name: "Portable",
    description: "Light, bright keys",
  },
  bureau: {
    id: "bureau",
    name: "Vintage",
    description: "A sixties portable, firm and round keys",
  },
};

export const AMBIENCES = {
  silence: "Silence",
  fire_rain: "Fireplace + Rain",
  fire: "Fireplace",
  rain: "Rain",
  drizzle: "Gentle Drizzle",
  river: "River Stream",
  fan: "Ceiling Fan",
  white_noise: "White Noise",
  brown_noise: "Brown Noise",
  nature: "Nature",
  night_wind: "Night Wind",
};

export const INITIAL_TEXT = "What are we writing today?\n\n";

export function getAmbientColor(paper) {
  const hex = paper.background.replace("#", "");
  const mul = paper.dark ? [1, 1, 1] : [1.06, 1, 0.96];
  const rgb = [0, 2, 4].map((offset, idx) =>
    Math.min(
      255,
      Math.round(
        parseInt(hex.slice(offset, offset + 2), 16) * paper.ambient * mul[idx]
      )
    )
  );
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

export function getPaperBackground(paper) {
  if (!paper.texture) return getAmbientColor(paper);
  const t = `rgba(22,13,4,${(1 - paper.ambient).toFixed(2)})`;
  return `linear-gradient(${t}, ${t}), url(${paper.texture}) 0 0 / 640px 640px repeat, ${getAmbientColor(paper)}`;
}

export function getLightRgba(warmth, intensity, isDark) {
  const a = warmth / 100;
  const cool = [214, 228, 255];
  const warmWhite = [255, 246, 228];
  const amber = [250, 226, 186];
  const lerp = (c1, c2, t) =>
    c1.map((val, idx) => Math.round(val + (c2[idx] - val) * t));
  const rgb =
    a < 0.5 ? lerp(cool, warmWhite, 2 * a) : lerp(warmWhite, amber, (a - 0.5) * 2);
  const baseIntensity =
    (isDark ? 0.32 : 1) * (0.35 + (intensity / 100) * 0.65);
  return (alpha) =>
    `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(baseIntensity * alpha).toFixed(3)})`;
}

export function countWords(text) {
  if (!text) return 0;
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function getPageTitle(text) {
  if (!text) return "stillroom.";
  const firstLine = text.split("\n").find((line) => line.trim().length > 0);
  if (!firstLine) return "stillroom.";
  const trimmed = firstLine.trim();
  return trimmed.length > 70 ? `${trimmed.slice(0, 68)}…` : trimmed;
}
