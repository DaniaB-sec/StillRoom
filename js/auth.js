// Type&Write - Client-Side Authentication, Profile, and Dynamic Time Greetings

const STORAGE_KEY_USERS = "typewrite_users";
const STORAGE_KEY_ACTIVE = "typewrite_active_user";

function hashPassword(password) {
  // Simple deterministic client-side hash for local vault
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    const char = password.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return "v1_" + Math.abs(hash).toString(36) + "_" + btoa(password).slice(0, 8);
}

export class AuthManager {
  constructor() {
    this.users = this.loadUsers();
    this.activeEmail = localStorage.getItem(STORAGE_KEY_ACTIVE) || null;
  }

  loadUsers() {
    try {
      const data = localStorage.getItem(STORAGE_KEY_USERS);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      console.warn("Could not load users:", e);
      return {};
    }
  }

  saveUsers() {
    try {
      localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify(this.users));
    } catch (e) {
      console.error("Could not save users:", e);
    }
  }

  getCurrentUser() {
    if (!this.activeEmail) return null;
    return this.users[this.activeEmail] || null;
  }

  signUp(email, password, confirmPassword) {
    const cleanEmail = (email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@") || !cleanEmail.includes(".")) {
      throw new Error("Please enter a valid email address.");
    }

    if (!password || password.length < 4) {
      throw new Error("Password must be at least 4 characters long.");
    }

    if (password !== confirmPassword) {
      throw new Error("Passwords do not match. Please verify your password.");
    }

    if (this.users[cleanEmail]) {
      throw new Error("An account with this email already exists. Please sign in.");
    }

    const defaultName = cleanEmail.split("@")[0];
    const user = {
      email: cleanEmail,
      displayName: defaultName.charAt(0).toUpperCase() + defaultName.slice(1),
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
      onboarded: false,
      dailyGoal: 500,
    };

    this.users[cleanEmail] = user;
    this.saveUsers();
    this.activeEmail = cleanEmail;
    localStorage.setItem(STORAGE_KEY_ACTIVE, cleanEmail);

    return user;
  }

  signIn(email, password) {
    const cleanEmail = (email || "").trim().toLowerCase();
    const user = this.users[cleanEmail];
    if (!user) {
      throw new Error("No account found with this email. Please check or sign up.");
    }

    if (user.passwordHash !== hashPassword(password)) {
      throw new Error("Incorrect password. Please try again.");
    }

    this.activeEmail = cleanEmail;
    localStorage.setItem(STORAGE_KEY_ACTIVE, cleanEmail);
    return user;
  }

  signOut() {
    this.activeEmail = null;
    localStorage.removeItem(STORAGE_KEY_ACTIVE);
  }

  setPreferredName(name) {
    const user = this.getCurrentUser();
    if (!user) return;
    const cleanName = (name || "").trim();
    if (cleanName.length > 0) {
      user.displayName = cleanName;
      user.onboarded = true;
      this.saveUsers();
    }
  }

  updateGoal(goal) {
    const user = this.getCurrentUser();
    if (!user) return;
    const num = parseInt(goal, 10);
    if (!isNaN(num) && num > 0) {
      user.dailyGoal = num;
      this.saveUsers();
    }
  }

  getGreeting() {
    const user = this.getCurrentUser();
    const name = user ? user.displayName : "Writer";
    const hour = new Date().getHours();

    if (hour >= 0 && hour < 5) {
      const lateGreetings = [
        `Quiet late hours, ${name}. The keys are all yours.`,
        `The world is asleep, ${name}. The room is yours.`,
        `Burning the midnight oil, ${name}?`,
      ];
      return {
        greeting: lateGreetings[Math.floor(Math.random() * lateGreetings.length)],
        tag: "",
        period: "night",
      };
    } else if (hour >= 5 && hour < 12) {
      const morningGreetings = [
        `Good morning, ${name}. Fresh thoughts and fresh paper.`,
        `Dawn is breaking. Welcome back to your desk, ${name}.`,
        `A quiet morning at the keys, ${name}.`,
      ];
      return {
        greeting: morningGreetings[Math.floor(Math.random() * morningGreetings.length)],
        tag: "",
        period: "morning",
      };
    } else if (hour >= 12 && hour < 17) {
      const afternoonGreetings = [
        `Good afternoon, ${name}. Welcome back to StillRoom.`,
        `Taking a quiet moment away from the noise, ${name}?`,
        `Midday flow. The room is ready, ${name}.`,
      ];
      return {
        greeting: afternoonGreetings[Math.floor(Math.random() * afternoonGreetings.length)],
        tag: "",
        period: "afternoon",
      };
    } else {
      const eveningGreetings = [
        `Good evening, ${name}. The fire is warm.`,
        `It's a quiet evening, ${name}. Come write a little.`,
        `Evening has settled in. Welcome back to StillRoom, ${name}.`,
      ];
      return {
        greeting: eveningGreetings[Math.floor(Math.random() * eveningGreetings.length)],
        tag: "",
        period: "evening",
      };
    }
  }
}
