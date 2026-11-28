# StillRoom 🖋️

> A typewriter for the quiet hours. A sheet under a warm lamp, the sound of each key, nothing else on screen.

StillRoom is an authentic vintage typewriter web application with real Web Audio API acoustic synthesis, real ambient background audio, multi-project sessions, client-side authentication, witty context-aware greetings, and a comprehensive writing dashboard (tracking active writing time, words added, words deleted, and streaks).

---

## 🚀 How to Host on GitHub Pages (in 2 Minutes)

Because StillRoom is designed with a **zero-backend client-side architecture** and **100% relative asset paths**, it is immediately ready to deploy to GitHub Pages without any build steps or server configurations.

### Step 1: Initialize Git and Commit
Open your terminal in this `StillRoom` folder:

```bash
cd /path/to/StillRoom
git init
git add .
git commit -m "Initial release of StillRoom"
```

### Step 2: Create a GitHub Repository and Push
1. Go to [GitHub.com/new](https://github.com/new) and create a repository (e.g., `StillRoom`).
2. Link and push your code:

```bash
git remote add origin https://github.com/<YOUR-GITHUB-USERNAME>/type-and-write.git
git branch -M main
git push -u origin main
```

### Step 3: Turn on GitHub Pages
1. On GitHub, navigate to your repository's **Settings** tab.
2. In the left menu under *Code and automation*, click **Pages**.
3. Under **Build and deployment > Source**, select **Deploy from a branch**.
4. Choose Branch: **`main`**, Folder: **`/(root)`**, and click **Save**.
5. Within 60 seconds, your site will be live at:
   ```
   https://<YOUR-GITHUB-USERNAME>.github.io/type-and-write/
   ```

---

## 💻 Local Development

You can run StillRoom locally anytime using Python:

```bash
python3 server.py 8080
```

Then visit [http://localhost:8080](http://localhost:8080) in your web browser.

---

## ✨ Features

- **Mechanical Acoustic Synthesis**: Web Audio API engine accurately synthesizing key strikes, spacebar, carriage return lever, bell chimes 8 characters before the right margin, and blocked error tones.
- **Real Ambient Background Sounds**: Looping fireplace crackles, forest breezes, and gentle rain recorded audio.
- **Client-Side Authentication & Onboarding**: Email and password verification, with a personalized *"What should we call you?"* pen name prompt.
- **Dynamic Context-Aware Greetings**: Adapts to the time of day with witty greetings (e.g., night owl, morning coffee, afternoon flow, quiet hours).
- **Left-Side Sessions Sidebar**: Organize multiple project drafts with real typewriter clicks and carriage return sound effects when switching projects.
- **"My Dashboard" Analytics**:
  - ⏱️ Active writing session timer.
  - ✍️ Words added counter.
  - ⌫ Words deleted / edited counter.
  - 🎯 Daily word target progress bar.
  - 🔥 Consecutive writing streak counter.
  - 📋 Project-by-project breakdown table.
- **Typewriter Themes & Lighting**: 4 paper styles (*Vélin*, *Bond*, *Vintage* with texture, *Nuit* dark mode), 3 typewriter typefaces (*Courier Prime*, *Special Elite*, *Cutive Mono*), and adjustable lamp warmth/brightness/halo sliders.
- **Forward-Only Mode**: Authentic typewriter constraint preventing backspaces, deletion, and undos.
