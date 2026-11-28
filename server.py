#!/usr/bin/env python3
"""
StillRoom Backend Server
- SQLite database with 100% prepared parameterized SQL queries (SQL injection proof)
- PBKDF2-HMAC-SHA256 salted password hashing
- Cookie-based authentication sessions
- REST APIs for Auth, Onboarding, Projects, Writing Analytics, and Goals
- Multi-page routing (index.html, home.html, login.html, signup.html, onboarding.html, dashboard.html)
- Byte-range request support for smooth Web Audio streaming
"""

import os
import sys
import json
import base64
import sqlite3
import hashlib
import secrets
import mimetypes
import time
from datetime import datetime, date, timedelta
from urllib.parse import urlparse, parse_qs
from http.cookies import SimpleCookie
from http.server import HTTPServer, SimpleHTTPRequestHandler

from library_backend import (
    init_library_schema,
    create_daily_pages_for_user,
    ensure_user_library_migrated,
    handle_library_request,
    detect_image_type,
)

PORT = 8080
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "typewrite.db")
LOGIN_ATTEMPTS = {}  # key -> [timestamps]
LOGIN_WINDOW_SECS = 60
LOGIN_MAX_FAILURES = 5
SESSION_MAX_AGE_DAYS = 30

# Register custom MIME types
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("audio/mpeg", ".mp3")
mimetypes.add_type("video/mp4", ".mp4")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("font/woff", ".woff")


# ==============================================================================
# Database Initialization & Helpers (Using Parameterized Prepared Queries)
# ==============================================================================
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    with get_db() as conn:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            display_name TEXT DEFAULT 'Writer',
            theme TEXT DEFAULT 'cozy',
            writing_purpose TEXT DEFAULT 'creative',
            daily_goal INTEGER DEFAULT 500,
            weekly_goal INTEGER DEFAULT 2500,
            onboarded INTEGER DEFAULT 0,
            last_active_project_id TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS auth_sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS folders (
            id TEXT PRIMARY KEY,
            user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            sort_order INTEGER DEFAULT 0,
            is_collapsed INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            content TEXT DEFAULT '',
            target_date TEXT,
            word_goal INTEGER DEFAULT 0,
            folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
            sort_order INTEGER DEFAULT 0,
            custom_title INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS writing_stats (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
            project_id TEXT,
            date TEXT NOT NULL,
            active_seconds INTEGER DEFAULT 0,
            words_added INTEGER DEFAULT 0,
            words_deleted INTEGER DEFAULT 0,
            keystrokes INTEGER DEFAULT 0,
            UNIQUE(user_id, project_id, date)
        );

        CREATE TABLE IF NOT EXISTS user_settings (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            settings_json TEXT NOT NULL
        );
        """)
        # Safe migrations for existing projects table
        cursor = conn.cursor()
        cursor.execute("PRAGMA table_info(projects)")
        existing_cols = {row["name"] for row in cursor.fetchall()}
        if "folder_id" not in existing_cols:
            cursor.execute("ALTER TABLE projects ADD COLUMN folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL")
        if "sort_order" not in existing_cols:
            cursor.execute("ALTER TABLE projects ADD COLUMN sort_order INTEGER DEFAULT 0")
        if "custom_title" not in existing_cols:
            cursor.execute("ALTER TABLE projects ADD COLUMN custom_title INTEGER DEFAULT 0")
        cursor.execute("PRAGMA table_info(users)")
        user_cols = {row["name"] for row in cursor.fetchall()}
        for col, defn in [
            ("bio", "TEXT DEFAULT ''"),
            ("avatar_url", "TEXT DEFAULT ''"),
            ("theme_preset", "TEXT DEFAULT 'stillroom'"),
            ("custom_theme_json", "TEXT DEFAULT '{}'"),
            ("privacy_json", "TEXT DEFAULT '{}'"),
            ("connections_json", "TEXT DEFAULT '{}'"),
        ]:
            if col not in user_cols:
                cursor.execute(f"ALTER TABLE users ADD COLUMN {col} {defn}")
        conn.commit()
        init_library_schema(conn)


# ==============================================================================
# Password Hashing & Token Helpers
# ==============================================================================
def hash_password(password: str, salt: str = None) -> tuple[str, str]:
    if not salt:
        salt = secrets.token_hex(16)
    key = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        100000
    )
    return key.hex(), salt


def verify_password(password: str, stored_hash: str, salt: str) -> bool:
    new_hash, _ = hash_password(password, salt)
    return secrets.compare_digest(new_hash, stored_hash)


def get_time_greeting(name: str) -> dict:
    hour = datetime.now().hour
    if 0 <= hour < 5:
        greetings = [
            f"Quiet late hours, {name}. The keys are all yours.",
            f"The world is asleep, {name}. The room is yours.",
            f"Burning the midnight oil, {name}?",
        ]
        period = "night"
    elif 5 <= hour < 12:
        greetings = [
            f"Good morning, {name}. Fresh thoughts and fresh paper.",
            f"Dawn is breaking. Welcome back to your desk, {name}.",
            f"A quiet morning at the keys, {name}.",
        ]
        period = "morning"
    elif 12 <= hour < 17:
        greetings = [
            f"Good afternoon, {name}. Welcome back to StillRoom.",
            f"Taking a quiet moment away from the noise, {name}?",
            f"Midday flow. The room is ready, {name}.",
        ]
        period = "afternoon"
    else:
        greetings = [
            f"Good evening, {name}. The fire is warm.",
            f"It's a quiet evening, {name}. Come write a little.",
            f"Evening has settled in. Welcome back to StillRoom, {name}.",
        ]
        period = "evening"

    import random
    return {
        "greeting": random.choice(greetings),
        "tag": "",
        "period": period,
    }


# ==============================================================================
# Request Handler with REST API & Static Routing
# ==============================================================================
class TypeWriteHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    # Helper: read JSON body
    def read_json_body(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
            if length == 0:
                return {}
            data = self.rfile.read(length)
            return json.loads(data.decode("utf-8"))
        except Exception:
            return {}

    # Helper: send JSON response
    def send_json(self, data, status=200, set_cookie=None, clear_cookie=False):
        content = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")

        if set_cookie:
            self.send_header(
                "Set-Cookie",
                f"typewrite_session={set_cookie}; Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly"
            )
        elif clear_cookie:
            self.send_header(
                "Set-Cookie",
                "typewrite_session=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly"
            )

        self.end_headers()
        self.wfile.write(content)

    # Helper: verify resource ownership
    def authorize_resource(self, row, user):
        if not row:
            return False, 404, "Resource not found"
        owner_id = row["user_id"]
        if owner_id is not None:
            if not user:
                return False, 401, "Authentication required"
            if owner_id != user["id"]:
                return False, 403, "Forbidden: you do not have access to this resource"
        elif user is not None:
            return False, 403, "Forbidden: resource does not belong to your account"
        return True, 200, None

    # Helper: verify folder ownership when linking a project
    def verify_folder_owner(self, cursor, folder_id, user_id):
        if folder_id is None:
            return True
        cursor.execute("SELECT user_id FROM folders WHERE id = ?", (folder_id,))
        fld = cursor.fetchone()
        if not fld:
            return False
        return fld["user_id"] == user_id

    # Helper: get current authenticated user
    def get_current_user(self):
        cookie_header = self.headers.get("Cookie")
        if not cookie_header:
            return None
        cookie = SimpleCookie()
        try:
            cookie.load(cookie_header)
        except Exception:
            return None

        if "typewrite_session" not in cookie:
            return None

        token = cookie["typewrite_session"].value
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT u.*, s.created_at AS session_created_at FROM users u
                JOIN auth_sessions s ON u.id = s.user_id
                WHERE s.token = ?
                """,
                (token,)
            )
            row = cursor.fetchone()
            if row:
                try:
                    created_dt = datetime.fromisoformat(str(row["session_created_at"]).replace(" ", "T"))
                    if datetime.utcnow() - created_dt > timedelta(days=SESSION_MAX_AGE_DAYS):
                        cursor.execute("DELETE FROM auth_sessions WHERE token = ?", (token,))
                        conn.commit()
                        return None
                except Exception:
                    pass
                user_dict = dict(row)
                user_dict.pop("session_created_at", None)
                return user_dict
        return None

    # Handle all GET requests
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        # REST API Routes
        if path.startswith("/api/"):
            self.handle_api_get(path, parsed)
            return

        # Multi-page HTML route aliases
        if path in ("", "/"):
            self.path = "/index.html"
        elif path in ("/home", "/home/"):
            self.path = "/home.html"
        elif path in ("/login", "/login/"):
            self.path = "/login.html"
        elif path in ("/signup", "/signup/"):
            self.path = "/signup.html"
        elif path in ("/onboarding", "/onboarding/"):
            self.path = "/onboarding.html"
        elif path in ("/dashboard", "/dashboard/", "/ledger", "/ledger/"):
            self.path = "/dashboard.html"
        elif path in ("/library", "/library/"):
            self.path = "/library.html"
        elif path in ("/project", "/project/", "/archive", "/archive/"):
            self.path = "/project.html"
        elif path in ("/profile", "/profile/"):
            self.path = "/profile.html"

        super().do_GET()

    # Handle all POST requests
    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/"):
            self.handle_api_post(path)
            return

        self.send_error(404, "Not Found")

    # Handle all PUT requests
    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/projects/"):
            project_id = path.split("/api/projects/")[1].strip("/")
            self.handle_update_project(project_id)
            return
        elif path.startswith("/api/folders/"):
            folder_id = path.split("/api/folders/")[1].strip("/")
            self.handle_update_folder(folder_id)
            return
        elif path.startswith("/api/library"):
            if handle_library_request(self, "PUT", path, parse_qs(parsed.query), self.read_json_body(), self.get_current_user(), BASE_DIR, get_db):
                return
        elif path == "/api/auth/profile":
            self.handle_update_profile()
            return

        self.send_error(404, "Not Found")

    # Handle all DELETE requests
    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/projects/"):
            project_id = path.split("/api/projects/")[1].strip("/")
            self.handle_delete_project(project_id)
            return
        elif path.startswith("/api/folders/"):
            folder_id = path.split("/api/folders/")[1].strip("/")
            self.handle_delete_folder(folder_id)
            return
        elif path.startswith("/api/library"):
            if handle_library_request(self, "DELETE", path, parse_qs(parsed.query), None, self.get_current_user(), BASE_DIR, get_db):
                return
        elif path == "/api/auth/account":
            self.handle_delete_account()
            return

        self.send_error(404, "Not Found")

    # CORS options
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Range")
        self.end_headers()

    # --------------------------------------------------------------------------
    # API GET Handlers
    # --------------------------------------------------------------------------
    def handle_api_get(self, path, parsed):
        user = self.get_current_user()

        if path.startswith("/api/uploads/avatar/"):
            if not user:
                self.send_json({"error": "Authentication required"}, status=401)
                return
            parts = path.split("/api/uploads/avatar/")[1].split("/")
            if len(parts) != 2:
                self.send_json({"error": "Not found"}, status=404)
                return
            uid_str, fname = parts
            try:
                if int(uid_str) != user["id"]:
                    self.send_json({"error": "Forbidden"}, status=403)
                    return
            except ValueError:
                self.send_json({"error": "Not found"}, status=404)
                return
            safe_name = os.path.basename(fname)
            if not safe_name or safe_name != fname or ".." in safe_name:
                self.send_json({"error": "Invalid filename"}, status=400)
                return
            fpath = os.path.join(BASE_DIR, "uploads", "avatars", str(user["id"]), safe_name)
            if not os.path.isfile(fpath):
                self.send_json({"error": "File not found"}, status=404)
                return
            with open(fpath, "rb") as f:
                raw = f.read()
            detected = detect_image_type(raw)
            ctype = detected[1] if detected else "application/octet-stream"
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(raw)
            return

        if path.startswith("/api/library") or path.startswith("/api/uploads/"):
            if handle_library_request(self, "GET", path, parse_qs(parsed.query), None, user, BASE_DIR, get_db):
                return
            self.send_json({"error": "Not found"}, status=404)
            return

        if path == "/api/auth/me":
            if not user:
                self.send_json({"authenticated": False, "user": None})
                return
            greeting = get_time_greeting(user["display_name"])
            def _jload(raw, fb):
                try:
                    return json.loads(raw) if raw else fb
                except Exception:
                    return fb

            self.send_json({
                "authenticated": True,
                "user": {
                    "id": user["id"],
                    "email": user["email"],
                    "displayName": user["display_name"],
                    "theme": user["theme"],
                    "writingPurpose": user["writing_purpose"],
                    "dailyGoal": user["daily_goal"],
                    "weeklyGoal": user["weekly_goal"],
                    "onboarded": bool(user["onboarded"]),
                    "lastActiveProjectId": user["last_active_project_id"],
                    "bio": user["bio"] if "bio" in user.keys() else "",
                    "avatarUrl": user["avatar_url"] if "avatar_url" in user.keys() else "",
                    "themePreset": (user["theme_preset"] or "stillroom") if "theme_preset" in user.keys() else "stillroom",
                    "customTheme": _jload(user["custom_theme_json"] if "custom_theme_json" in user.keys() else "{}", {}),
                    "privacy": _jload(user["privacy_json"] if "privacy_json" in user.keys() else "{}", {}),
                    "connections": _jload(user["connections_json"] if "connections_json" in user.keys() else "{}", {}),
                },
                "greeting": greeting
            })

        elif path == "/api/projects":
            user_id = user["id"] if user else None
            qs = parse_qs(parsed.query)
            library_id = (qs.get("library") or [None])[0]
            with get_db() as conn:
                cursor = conn.cursor()
                lib_row = None
                if library_id:
                    if not user_id:
                        self.send_json({"error": "Unauthorized"}, status=401)
                        return
                    ensure_user_library_migrated(conn, user_id)
                    cursor.execute("SELECT * FROM library_projects WHERE id = ?", (library_id,))
                    lib_row = cursor.fetchone()
                    if not lib_row:
                        self.send_json({"error": "Library project not found"}, status=404)
                        return
                    if lib_row["user_id"] != user_id:
                        self.send_json({"error": "Forbidden"}, status=403)
                        return
                    cursor.execute(
                        "SELECT * FROM projects WHERE user_id = ? AND library_project_id = ? ORDER BY COALESCE(sort_order, 0) ASC, updated_at DESC",
                        (user_id, library_id)
                    )
                elif user_id:
                    ensure_user_library_migrated(conn, user_id)
                    cursor.execute(
                        "SELECT * FROM projects WHERE user_id = ? ORDER BY COALESCE(sort_order, 0) ASC, updated_at DESC",
                        (user_id,)
                    )
                else:
                    cursor.execute(
                        "SELECT * FROM projects WHERE user_id IS NULL ORDER BY COALESCE(sort_order, 0) ASC, updated_at DESC"
                    )
                rows = cursor.fetchall()

                # If no projects exist, create a default project
                if not rows:
                    default_id = "proj_" + secrets.token_hex(6)
                    if lib_row and lib_row["is_daily_pages"]:
                        default_title = datetime.now().strftime("%b %d, %Y").replace(" 0", " ")
                        default_content = ""
                    else:
                        default_title = "New Draft"
                        default_content = "What are we writing today?\n\n"
                    cursor.execute(
                        """
                        INSERT INTO projects (id, user_id, title, content, library_project_id)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (default_id, user_id, default_title, default_content, library_id)
                    )
                    conn.commit()
                    cursor.execute("SELECT * FROM projects WHERE id = ?", (default_id,))
                    rows = cursor.fetchall()

                if library_id and user_id:
                    cursor.execute(
                        "SELECT * FROM folders WHERE user_id = ? AND library_project_id = ? ORDER BY COALESCE(sort_order, 0) ASC, created_at ASC",
                        (user_id, library_id)
                    )
                elif user_id:
                    cursor.execute(
                        "SELECT * FROM folders WHERE user_id = ? ORDER BY COALESCE(sort_order, 0) ASC, created_at ASC",
                        (user_id,)
                    )
                else:
                    cursor.execute(
                        "SELECT * FROM folders WHERE user_id IS NULL ORDER BY COALESCE(sort_order, 0) ASC, created_at ASC"
                    )
                folder_rows = cursor.fetchall()

                projects = [
                    {
                        "id": r["id"],
                        "title": r["title"],
                        "content": r["content"],
                        "targetDate": r["target_date"],
                        "wordGoal": r["word_goal"],
                        "folderId": r["folder_id"],
                        "libraryProjectId": r["library_project_id"] if "library_project_id" in r.keys() else None,
                        "sortOrder": r["sort_order"] or 0,
                        "customTitle": bool(r["custom_title"]),
                        "createdAt": r["created_at"],
                        "updatedAt": r["updated_at"],
                    }
                    for r in rows
                ]
                folders = [
                    {
                        "id": f["id"],
                        "name": f["name"],
                        "libraryProjectId": f["library_project_id"] if "library_project_id" in f.keys() else None,
                        "sortOrder": f["sort_order"] or 0,
                        "isCollapsed": bool(f["is_collapsed"]),
                        "createdAt": f["created_at"],
                    }
                    for f in folder_rows
                ]
            self.send_json({"projects": projects, "folders": folders})

        elif path.startswith("/api/projects/"):
            project_id = path.split("/api/projects/")[1].strip("/")
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT * FROM projects WHERE id = ?", (project_id,))
                row = cursor.fetchone()
                ok, err_status, err_msg = self.authorize_resource(row, user)
                if not ok:
                    self.send_json({"error": err_msg}, status=err_status)
                    return
                self.send_json({
                    "project": {
                        "id": row["id"],
                        "title": row["title"],
                        "content": row["content"],
                        "folderId": row["folder_id"],
                        "customTitle": bool(row["custom_title"]),
                        "targetDate": row["target_date"],
                        "wordGoal": row["word_goal"],
                        "createdAt": row["created_at"],
                        "updatedAt": row["updated_at"],
                    }
                })

        elif path == "/api/dashboard":
            user_id = user["id"] if user else None
            qs = parse_qs(parsed.query)
            selected_date = (qs.get("date", [None])[0] or date.today().isoformat()).strip()
            today_str = date.today().isoformat()

            with get_db() as conn:
                cursor = conn.cursor()

                # Projects summary ordered by sort_order
                if user_id:
                    cursor.execute(
                        "SELECT * FROM projects WHERE user_id = ? ORDER BY COALESCE(sort_order, 0) ASC, updated_at DESC",
                        (user_id,)
                    )
                else:
                    cursor.execute(
                        "SELECT * FROM projects WHERE user_id IS NULL ORDER BY COALESCE(sort_order, 0) ASC, updated_at DESC"
                    )
                project_rows = cursor.fetchall()

                # Total words across projects
                net_words = 0
                for r in project_rows:
                    txt = r["content"] or ""
                    net_words += len(txt.split())

                # Stats aggregate (all-time)
                if user_id:
                    cursor.execute(
                        """
                        SELECT 
                            COALESCE(SUM(active_seconds), 0) as total_seconds,
                            COALESCE(SUM(words_added), 0) as total_added,
                            COALESCE(SUM(words_deleted), 0) as total_deleted
                        FROM writing_stats WHERE user_id = ?
                        """,
                        (user_id,)
                    )
                else:
                    cursor.execute(
                        """
                        SELECT 
                            COALESCE(SUM(active_seconds), 0) as total_seconds,
                            COALESCE(SUM(words_added), 0) as total_added,
                            COALESCE(SUM(words_deleted), 0) as total_deleted
                        FROM writing_stats WHERE user_id IS NULL
                        """
                    )
                totals = cursor.fetchone()

                # Selected date stats (defaults to today)
                if user_id:
                    cursor.execute(
                        """
                        SELECT 
                            COALESCE(SUM(active_seconds), 0) as day_seconds,
                            COALESCE(SUM(words_added), 0) as day_added,
                            COALESCE(SUM(words_deleted), 0) as day_deleted
                        FROM writing_stats WHERE user_id = ? AND date = ?
                        """,
                        (user_id, selected_date)
                    )
                else:
                    cursor.execute(
                        """
                        SELECT 
                            COALESCE(SUM(active_seconds), 0) as day_seconds,
                            COALESCE(SUM(words_added), 0) as day_added,
                            COALESCE(SUM(words_deleted), 0) as day_deleted
                        FROM writing_stats WHERE user_id IS NULL AND date = ?
                        """,
                        (selected_date,)
                    )
                day_stats = cursor.fetchone()

                # Per-project stats
                project_stats = {}
                if user_id:
                    cursor.execute(
                        """
                        SELECT project_id, 
                               SUM(active_seconds) as secs, 
                               SUM(words_added) as added, 
                               SUM(words_deleted) as deleted 
                        FROM writing_stats WHERE user_id = ? 
                        GROUP BY project_id
                        """,
                        (user_id,)
                    )
                else:
                    cursor.execute(
                        """
                        SELECT project_id, 
                               SUM(active_seconds) as secs, 
                               SUM(words_added) as added, 
                               SUM(words_deleted) as deleted 
                        FROM writing_stats WHERE user_id IS NULL 
                        GROUP BY project_id
                        """
                    )
                for s in cursor.fetchall():
                    project_stats[s["project_id"]] = {
                        "activeSeconds": s["secs"] or 0,
                        "added": s["added"] or 0,
                        "deleted": s["deleted"] or 0,
                    }

                # Daily activity map for heatmap & history
                if user_id:
                    cursor.execute(
                        """
                        SELECT date, 
                               COALESCE(SUM(words_added), 0) as added,
                               COALESCE(SUM(active_seconds), 0) as secs
                        FROM writing_stats
                        WHERE user_id = ?
                        GROUP BY date
                        ORDER BY date DESC
                        """,
                        (user_id,)
                    )
                else:
                    cursor.execute(
                        """
                        SELECT date, 
                               COALESCE(SUM(words_added), 0) as added,
                               COALESCE(SUM(active_seconds), 0) as secs
                        FROM writing_stats
                        WHERE user_id IS NULL
                        GROUP BY date
                        ORDER BY date DESC
                        """
                    )
                daily_map = {}
                available_dates = []
                for row in cursor.fetchall():
                    d = row["date"]
                    available_dates.append(d)
                    daily_map[d] = {
                        "wordsAdded": row["added"] or 0,
                        "activeSeconds": row["secs"] or 0,
                    }

                # Build 119-day (17 weeks) activity array ending today
                from datetime import timedelta
                daily_goal = user["daily_goal"] if user else 500
                activity = []
                end_d = date.today()
                start_d = end_d - timedelta(days=118)
                cur_d = start_d
                while cur_d <= end_d:
                    d_iso = cur_d.isoformat()
                    info = daily_map.get(d_iso, {"wordsAdded": 0, "activeSeconds": 0})
                    w = info["wordsAdded"]
                    s = info["activeSeconds"]
                    if w <= 0 and s <= 0:
                        lvl = 0
                    elif w < max(50, daily_goal * 0.25):
                        lvl = 1
                    elif w < max(150, daily_goal * 0.6):
                        lvl = 2
                    elif w < daily_goal:
                        lvl = 3
                    else:
                        lvl = 4
                    activity.append({
                        "date": d_iso,
                        "wordsAdded": w,
                        "activeSeconds": s,
                        "level": lvl,
                    })
                    cur_d += timedelta(days=1)

                # Streak calculation
                active_days = [d for d in available_dates if daily_map.get(d, {}).get("wordsAdded", 0) > 0]
                streak = 0
                check_d = date.today()
                if active_days and active_days[0] == check_d.isoformat():
                    streak += 1
                    prev_d = check_d - timedelta(days=1)
                    idx = 1
                    while idx < len(active_days) and active_days[idx] == prev_d.isoformat():
                        streak += 1
                        prev_d -= timedelta(days=1)
                        idx += 1
                elif active_days and len(active_days) > 0:
                    yesterday = (check_d - timedelta(days=1)).isoformat()
                    if active_days[0] == yesterday:
                        streak = 1
                        prev_d = check_d - timedelta(days=2)
                        idx = 1
                        while idx < len(active_days) and active_days[idx] == prev_d.isoformat():
                            streak += 1
                            prev_d -= timedelta(days=1)
                            idx += 1

            weekly_goal = user["weekly_goal"] if user else 2500
            day_added = day_stats["day_added"] or 0

            projects_list = []
            for p in project_rows:
                txt = p["content"] or ""
                p_words = len(txt.split())
                p_stat = project_stats.get(p["id"], {"activeSeconds": 0, "added": 0, "deleted": 0})
                projects_list.append({
                    "id": p["id"],
                    "title": p["title"],
                    "content": txt,
                    "words": p_words,
                    "targetDate": p["target_date"],
                    "wordGoal": p["word_goal"],
                    "folderId": p["folder_id"],
                    "sortOrder": p["sort_order"] or 0,
                    "activeSeconds": p_stat["activeSeconds"],
                    "wordsAdded": p_stat["added"],
                    "wordsDeleted": p_stat["deleted"],
                    "updatedAt": p["updated_at"],
                    "updated_at": p["updated_at"],
                })

            greeting = get_time_greeting(user["display_name"] if user else "Writer")

            self.send_json({
                "selectedDate": selected_date,
                "isToday": selected_date == today_str,
                "availableDates": available_dates,
                "activity": activity,
                "overview": {
                    "totalActiveSeconds": totals["total_seconds"] or 0,
                    "totalTimeSeconds": totals["total_seconds"] or 0,
                    "todayActiveSeconds": day_stats["day_seconds"] or 0,
                    "todayTimeSeconds": day_stats["day_seconds"] or 0,
                    "totalWordsAdded": totals["total_added"] or 0,
                    "todayWordsAdded": day_added,
                    "totalWordsDeleted": totals["total_deleted"] or 0,
                    "todayWordsDeleted": day_stats["day_deleted"] or 0,
                    "totalNetWords": net_words,
                    "netWords": net_words,
                    "streakDays": streak,
                    "streak": streak,
                    "dailyGoal": daily_goal,
                    "weeklyGoal": weekly_goal,
                    "goalProgress": min(100, int((day_added / daily_goal) * 100)) if daily_goal > 0 else 0,
                },
                "greeting": greeting,
                "projects": projects_list,
                "user": {
                    "displayName": user["display_name"] if user else "Writer",
                    "email": user["email"] if user else None,
                    "dailyGoal": daily_goal,
                    "weeklyGoal": weekly_goal,
                    "onboarded": bool(user["onboarded"]) if user else True,
                } if user else None
            })

        elif path == "/api/settings":
            user_id = user["id"] if user else None
            if not user_id:
                self.send_json({"settings": None})
                return
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT settings_json FROM user_settings WHERE user_id = ?", (user_id,))
                row = cursor.fetchone()
                settings = json.loads(row["settings_json"]) if row else None
            self.send_json({"settings": settings})

        else:
            self.send_json({"error": "Unknown API endpoint"}, status=404)

    # --------------------------------------------------------------------------
    # API POST Handlers
    # --------------------------------------------------------------------------
    def handle_api_post(self, path):
        body = self.read_json_body()

        if path.startswith("/api/library"):
            if handle_library_request(self, "POST", path, {}, body, self.get_current_user(), BASE_DIR, get_db):
                return
            self.send_json({"error": "Not found"}, status=404)
            return

        if path == "/api/auth/signup":
            email = (body.get("email") or "").strip().lower()
            password = body.get("password") or ""
            confirm = body.get("confirmPassword") or ""

            if not email or "@" not in email or "." not in email:
                self.send_json({"error": "Please provide a valid email address."}, status=400)
                return
            if len(password) < 4:
                self.send_json({"error": "Password must be at least 4 characters long."}, status=400)
                return
            if password != confirm:
                self.send_json({"error": "Passwords do not match. Please verify your password."}, status=400)
                return

            pwd_hash, salt = hash_password(password)
            default_name = email.split("@")[0].capitalize()

            try:
                with get_db() as conn:
                    cursor = conn.cursor()
                    cursor.execute(
                        """
                        INSERT INTO users (email, password_hash, salt, display_name)
                        VALUES (?, ?, ?, ?)
                        """,
                        (email, pwd_hash, salt, default_name)
                    )
                    user_id = cursor.lastrowid
                    token = secrets.token_urlsafe(32)
                    cursor.execute(
                        "INSERT INTO auth_sessions (token, user_id) VALUES (?, ?)",
                        (token, user_id)
                    )
                    # Create first project draft with "What are we writing today?"
                    daily_lib_id = create_daily_pages_for_user(conn, user_id)
                    first_proj_id = "proj_" + secrets.token_hex(6)
                    today_label = datetime.now().strftime("%b %d, %Y").replace(" 0", " ")
                    cursor.execute(
                        """
                        INSERT INTO projects (id, user_id, title, content, library_project_id)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (first_proj_id, user_id, today_label, "What are we writing today?\n\n", daily_lib_id)
                    )
                    cursor.execute(
                        "UPDATE users SET last_active_project_id = ? WHERE id = ?",
                        (first_proj_id, user_id)
                    )
                    conn.commit()

                self.send_json(
                    {
                        "success": True,
                        "user": {
                            "id": user_id,
                            "email": email,
                            "displayName": default_name,
                            "onboarded": False,
                        },
                        "redirectTo": "/onboarding.html"
                    },
                    set_cookie=token
                )
            except sqlite3.IntegrityError:
                self.send_json({"error": "An account with this email already exists. Please sign in."}, status=409)

        elif path == "/api/auth/login":
            email = (body.get("email") or "").strip().lower()
            password = body.get("password") or ""
            client_ip = self.client_address[0] if self.client_address else "local"
            rate_key = f"{client_ip}:{email}"
            now_ts = time.time()
            recent = [t for t in LOGIN_ATTEMPTS.get(rate_key, []) if now_ts - t < LOGIN_WINDOW_SECS]
            LOGIN_ATTEMPTS[rate_key] = recent
            if len(recent) >= LOGIN_MAX_FAILURES:
                self.send_json(
                    {"error": "Too many login attempts. Please wait a minute and try again."},
                    status=429
                )
                return

            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
                user = cursor.fetchone()
                if not user or not verify_password(password, user["password_hash"], user["salt"]):
                    LOGIN_ATTEMPTS[rate_key].append(now_ts)
                    self.send_json({"error": "Invalid email or password. Please try again."}, status=401)
                    return

                LOGIN_ATTEMPTS.pop(rate_key, None)
                token = secrets.token_urlsafe(32)
                cursor.execute(
                    "INSERT INTO auth_sessions (token, user_id) VALUES (?, ?)",
                    (token, user["id"])
                )
                conn.commit()
                ensure_user_library_migrated(conn, user["id"])

            redirect = "/onboarding.html" if not user["onboarded"] else "/library.html"
            self.send_json(
                {
                    "success": True,
                    "user": {
                        "id": user["id"],
                        "email": user["email"],
                        "displayName": user["display_name"],
                        "onboarded": bool(user["onboarded"]),
                    },
                    "redirectTo": redirect
                },
                set_cookie=token
            )

        elif path == "/api/auth/logout":
            cookie_header = self.headers.get("Cookie", "")
            cookie = SimpleCookie()
            try:
                cookie.load(cookie_header)
                if "typewrite_session" in cookie:
                    token = cookie["typewrite_session"].value
                    with get_db() as conn:
                        cursor = conn.cursor()
                        cursor.execute("DELETE FROM auth_sessions WHERE token = ?", (token,))
                        conn.commit()
            except Exception:
                pass
            self.send_json({"success": True}, clear_cookie=True)

        elif path == "/api/auth/avatar":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Unauthorized"}, status=401)
                return
            data_url = body.get("dataUrl") or ""
            if not data_url:
                with get_db() as conn:
                    conn.execute("UPDATE users SET avatar_url = '' WHERE id = ?", (user["id"],))
                    conn.commit()
                self.send_json({"success": True, "avatarUrl": ""})
                return
            if "," in data_url:
                data_url = data_url.split(",", 1)[1]
            try:
                raw = base64.b64decode(data_url, validate=True)
            except Exception:
                self.send_json({"error": "Invalid image encoding"}, status=400)
                return
            if len(raw) > 5 * 1024 * 1024:
                self.send_json({"error": "Image exceeds 5 MB limit"}, status=400)
                return
            detected = detect_image_type(raw)
            if not detected:
                self.send_json({"error": "Unsupported image format (PNG, JPEG, GIF, WebP only)"}, status=400)
                return
            ext, _ = detected
            fname = f"avatar_{secrets.token_hex(8)}.{ext}"
            target_dir = os.path.join(BASE_DIR, "uploads", "avatars", str(user["id"]))
            os.makedirs(target_dir, exist_ok=True)
            with open(os.path.join(target_dir, fname), "wb") as f:
                f.write(raw)
            avatar_url = f"/api/uploads/avatar/{user['id']}/{fname}"
            with get_db() as conn:
                conn.execute("UPDATE users SET avatar_url = ? WHERE id = ?", (avatar_url, user["id"]))
                conn.commit()
            self.send_json({"success": True, "avatarUrl": avatar_url})

        elif path == "/api/auth/password":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Unauthorized"}, status=401)
                return
            cur_pw = body.get("currentPassword") or ""
            new_pw = body.get("newPassword") or ""
            conf_pw = body.get("confirmPassword") or ""
            if not verify_password(cur_pw, user["password_hash"], user["salt"]):
                self.send_json({"error": "Current password is incorrect."}, status=403)
                return
            if len(new_pw) < 6:
                self.send_json({"error": "New password must be at least 6 characters long."}, status=400)
                return
            if new_pw != conf_pw:
                self.send_json({"error": "New passwords do not match."}, status=400)
                return
            new_hash, new_salt = hash_password(new_pw)
            cur_token = None
            cookie = SimpleCookie()
            try:
                cookie.load(self.headers.get("Cookie", ""))
                if "typewrite_session" in cookie:
                    cur_token = cookie["typewrite_session"].value
            except Exception:
                pass
            with get_db() as conn:
                conn.execute(
                    "UPDATE users SET password_hash = ?, salt = ? WHERE id = ?",
                    (new_hash, new_salt, user["id"]),
                )
                if cur_token:
                    conn.execute(
                        "DELETE FROM auth_sessions WHERE user_id = ? AND token != ?",
                        (user["id"], cur_token),
                    )
                conn.commit()
            self.send_json({"success": True})

        elif path == "/api/onboarding":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Unauthorized"}, status=401)
                return

            display_name = (body.get("displayName") or "").strip() or user["display_name"]
            theme = body.get("theme") or "cozy"
            writing_purpose = body.get("writingPurpose") or "creative"

            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute(
                    """
                    UPDATE users 
                    SET display_name = ?, theme = ?, writing_purpose = ?, onboarded = 1
                    WHERE id = ?
                    """,
                    (display_name, theme, writing_purpose, user["id"])
                )
                conn.commit()

            self.send_json({"success": True, "redirectTo": "/library.html"})

        elif path == "/api/projects":
            user = self.get_current_user()
            user_id = user["id"] if user else None
            title = (body.get("title") or "New Draft").strip()
            content = body.get("content") if body.get("content") is not None else "What are we writing today?\n\n"
            folder_id = body.get("folderId")
            library_project_id = body.get("libraryProjectId")
            proj_id = "proj_" + secrets.token_hex(6)

            with get_db() as conn:
                cursor = conn.cursor()
                if library_project_id is not None:
                    if not user_id:
                        self.send_json({"error": "Unauthorized"}, status=401)
                        return
                    cursor.execute("SELECT user_id FROM library_projects WHERE id = ?", (library_project_id,))
                    lib_row = cursor.fetchone()
                    if not lib_row or lib_row["user_id"] != user_id:
                        self.send_json({"error": "Forbidden: invalid library project"}, status=403)
                        return
                if folder_id is not None and not self.verify_folder_owner(cursor, folder_id, user_id):
                    self.send_json({"error": "Forbidden: invalid project folder"}, status=403)
                    return
                cursor.execute(
                    """
                    INSERT INTO projects (id, user_id, title, content, folder_id, library_project_id, sort_order, custom_title)
                    VALUES (?, ?, ?, ?, ?, ?, 0, 0)
                    """,
                    (proj_id, user_id, title, content, folder_id, library_project_id)
                )
                if user_id:
                    cursor.execute(
                        "UPDATE users SET last_active_project_id = ? WHERE id = ?",
                        (proj_id, user_id)
                    )
                conn.commit()

            self.send_json({
                "success": True,
                "project": {
                    "id": proj_id,
                    "title": title,
                    "content": content,
                    "folderId": folder_id,
                    "libraryProjectId": library_project_id,
                    "sortOrder": 0,
                    "customTitle": False,
                }
            })

        elif path == "/api/projects/reorder":
            user = self.get_current_user()
            user_id = user["id"] if user else None
            order = body.get("order") or []
            with get_db() as conn:
                cursor = conn.cursor()
                for item in order:
                    pid = item.get("id") if isinstance(item, dict) else item
                    fid = item.get("folderId") if isinstance(item, dict) else None
                    if not isinstance(pid, str):
                        continue
                    cursor.execute("SELECT * FROM projects WHERE id = ?", (pid,))
                    ok, err_status, err_msg = self.authorize_resource(cursor.fetchone(), user)
                    if not ok:
                        self.send_json({"error": err_msg}, status=err_status)
                        return
                    if isinstance(item, dict) and "folderId" in item and fid is not None:
                        if not self.verify_folder_owner(cursor, fid, user_id):
                            self.send_json({"error": "Forbidden: cannot move draft to another user's folder"}, status=403)
                            return

                for idx, item in enumerate(order):
                    if isinstance(item, dict):
                        pid = item.get("id")
                        fid = item.get("folderId")
                        if pid:
                            cursor.execute(
                                "UPDATE projects SET sort_order = ?, folder_id = ? WHERE id = ?",
                                (idx, fid, pid)
                            )
                    elif isinstance(item, str):
                        cursor.execute(
                            "UPDATE projects SET sort_order = ? WHERE id = ?",
                            (idx, item)
                        )
                conn.commit()
            self.send_json({"success": True})

        elif path == "/api/folders":
            user = self.get_current_user()
            user_id = user["id"] if user else None
            name = (body.get("name") or "New Project").strip()
            library_project_id = body.get("libraryProjectId")
            folder_id = "fld_" + secrets.token_hex(6)
            with get_db() as conn:
                cursor = conn.cursor()
                if library_project_id is not None:
                    if not user_id:
                        self.send_json({"error": "Unauthorized"}, status=401)
                        return
                    cursor.execute("SELECT user_id FROM library_projects WHERE id = ?", (library_project_id,))
                    lib_row = cursor.fetchone()
                    if not lib_row or lib_row["user_id"] != user_id:
                        self.send_json({"error": "Forbidden: invalid library project"}, status=403)
                        return
                cursor.execute(
                    "SELECT COALESCE(MAX(sort_order), -1) + 1 as next_order FROM folders WHERE user_id IS ?",
                    (user_id,)
                )
                next_order = cursor.fetchone()["next_order"]
                cursor.execute(
                    """
                    INSERT INTO folders (id, user_id, name, library_project_id, sort_order, is_collapsed)
                    VALUES (?, ?, ?, ?, ?, 0)
                    """,
                    (folder_id, user_id, name, library_project_id, next_order)
                )
                conn.commit()
            self.send_json({
                "success": True,
                "folder": {
                    "id": folder_id,
                    "name": name,
                    "libraryProjectId": library_project_id,
                    "sortOrder": next_order,
                    "isCollapsed": False,
                }
            })

        elif path == "/api/folders/reorder":
            user = self.get_current_user()
            order = body.get("order") or []
            with get_db() as conn:
                cursor = conn.cursor()
                for fid in order:
                    if not isinstance(fid, str):
                        continue
                    cursor.execute("SELECT * FROM folders WHERE id = ?", (fid,))
                    ok, err_status, err_msg = self.authorize_resource(cursor.fetchone(), user)
                    if not ok:
                        self.send_json({"error": err_msg}, status=err_status)
                        return
                for idx, fid in enumerate(order):
                    if isinstance(fid, str):
                        cursor.execute(
                            "UPDATE folders SET sort_order = ? WHERE id = ?",
                            (idx, fid)
                        )
                conn.commit()
            self.send_json({"success": True})

        elif path == "/api/stats/track":
            user = self.get_current_user()
            user_id = user["id"] if user else None
            project_id = body.get("projectId")
            added = max(0, int(body.get("wordsAdded", 0)))
            deleted = max(0, int(body.get("wordsDeleted", 0)))
            active_secs = max(0, int(body.get("activeSeconds", 0)))
            today_str = date.today().isoformat()

            with get_db() as conn:
                cursor = conn.cursor()
                if project_id:
                    cursor.execute("SELECT * FROM projects WHERE id = ?", (project_id,))
                    ok, err_status, err_msg = self.authorize_resource(cursor.fetchone(), user)
                    if not ok:
                        self.send_json({"error": err_msg}, status=err_status)
                        return
                cursor.execute(
                    """
                    INSERT INTO writing_stats (user_id, project_id, date, active_seconds, words_added, words_deleted)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(user_id, project_id, date) DO UPDATE SET
                        active_seconds = active_seconds + excluded.active_seconds,
                        words_added = words_added + excluded.words_added,
                        words_deleted = words_deleted + excluded.words_deleted
                    """,
                    (user_id, project_id, today_str, active_secs, added, deleted)
                )
                conn.commit()

            self.send_json({"success": True})

        elif path == "/api/goals":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Unauthorized"}, status=401)
                return

            daily_goal = body.get("dailyGoal")
            weekly_goal = body.get("weeklyGoal")

            with get_db() as conn:
                cursor = conn.cursor()
                if daily_goal is not None:
                    cursor.execute("UPDATE users SET daily_goal = ? WHERE id = ?", (int(daily_goal), user["id"]))
                if weekly_goal is not None:
                    cursor.execute("UPDATE users SET weekly_goal = ? WHERE id = ?", (int(weekly_goal), user["id"]))
                conn.commit()

            self.send_json({"success": True})

        elif path == "/api/settings":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Unauthorized"}, status=401)
                return

            settings_json = json.dumps(body.get("settings", {}))
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute(
                    """
                    INSERT INTO user_settings (user_id, settings_json)
                    VALUES (?, ?)
                    ON CONFLICT(user_id) DO UPDATE SET settings_json = excluded.settings_json
                    """,
                    (user["id"], settings_json)
                )
                conn.commit()

            self.send_json({"success": True})

        else:
            self.send_json({"error": "Unknown API endpoint"}, status=404)

    # --------------------------------------------------------------------------
    # PUT & DELETE Handlers
    # --------------------------------------------------------------------------
    def handle_update_project(self, project_id):
        user = self.get_current_user()
        user_id = user["id"] if user else None
        body = self.read_json_body()
        title = body.get("title")
        content = body.get("content")
        target_date = body.get("targetDate")
        word_goal = body.get("wordGoal")

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM projects WHERE id = ?", (project_id,))
            proj = cursor.fetchone()
            ok, err_status, err_msg = self.authorize_resource(proj, user)
            if not ok:
                self.send_json({"error": err_msg}, status=err_status)
                return

            if "folderId" in body and body.get("folderId") is not None:
                if not self.verify_folder_owner(cursor, body.get("folderId"), user_id):
                    self.send_json({"error": "Forbidden: cannot move draft to another user's folder"}, status=403)
                    return

            updates = []
            params = []
            if title is not None:
                updates.append("title = ?")
                params.append(title.strip())
            if content is not None:
                updates.append("content = ?")
                params.append(content)
            if target_date is not None:
                updates.append("target_date = ?")
                params.append(target_date)
            if word_goal is not None:
                updates.append("word_goal = ?")
                params.append(int(word_goal))
            if "folderId" in body:
                updates.append("folder_id = ?")
                params.append(body.get("folderId"))
            if "customTitle" in body:
                updates.append("custom_title = ?")
                params.append(1 if body.get("customTitle") else 0)
            if "sortOrder" in body:
                updates.append("sort_order = ?")
                params.append(int(body.get("sortOrder") or 0))

            updates.append("updated_at = CURRENT_TIMESTAMP")
            params.append(project_id)

            cursor.execute(f"UPDATE projects SET {', '.join(updates)} WHERE id = ?", tuple(params))
            if user:
                cursor.execute("UPDATE users SET last_active_project_id = ? WHERE id = ?", (project_id, user["id"]))
            conn.commit()

        self.send_json({"success": True})

    def handle_update_folder(self, folder_id):
        user = self.get_current_user()
        body = self.read_json_body()
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM folders WHERE id = ?", (folder_id,))
            ok, err_status, err_msg = self.authorize_resource(cursor.fetchone(), user)
            if not ok:
                self.send_json({"error": err_msg}, status=err_status)
                return
            updates = []
            params = []
            if "name" in body:
                updates.append("name = ?")
                params.append((body.get("name") or "Untitled Project").strip())
            if "isCollapsed" in body:
                updates.append("is_collapsed = ?")
                params.append(1 if body.get("isCollapsed") else 0)
            if updates:
                params.append(folder_id)
                cursor.execute(f"UPDATE folders SET {', '.join(updates)} WHERE id = ?", tuple(params))
                conn.commit()
        self.send_json({"success": True})

    def handle_delete_folder(self, folder_id):
        user = self.get_current_user()
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM folders WHERE id = ?", (folder_id,))
            ok, err_status, err_msg = self.authorize_resource(cursor.fetchone(), user)
            if not ok:
                self.send_json({"error": err_msg}, status=err_status)
                return
            cursor.execute("UPDATE projects SET folder_id = NULL WHERE folder_id = ?", (folder_id,))
            cursor.execute("DELETE FROM folders WHERE id = ?", (folder_id,))
            conn.commit()
        self.send_json({"success": True})

    def handle_delete_project(self, project_id):
        user = self.get_current_user()
        user_id = user["id"] if user else None

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM projects WHERE id = ?", (project_id,))
            ok, err_status, err_msg = self.authorize_resource(cursor.fetchone(), user)
            if not ok:
                self.send_json({"error": err_msg}, status=err_status)
                return
            # Ensure at least 1 project remains
            if user_id:
                cursor.execute("SELECT COUNT(*) as cnt FROM projects WHERE user_id = ?", (user_id,))
            else:
                cursor.execute("SELECT COUNT(*) as cnt FROM projects WHERE user_id IS NULL")
            cnt = cursor.fetchone()["cnt"]
            if cnt <= 1:
                self.send_json({"error": "You must keep at least one project draft."}, status=400)
                return

            cursor.execute("DELETE FROM projects WHERE id = ?", (project_id,))
            cursor.execute("DELETE FROM writing_stats WHERE project_id = ?", (project_id,))
            conn.commit()

        self.send_json({"success": True})

    def handle_update_profile(self):
        user = self.get_current_user()
        if not user:
            self.send_json({"error": "Unauthorized"}, status=401)
            return
        body = self.read_json_body()
        updates, params = [], []
        if "displayName" in body:
            name = (body.get("displayName") or "").strip()
            if not name:
                self.send_json({"error": "Username / Display name cannot be empty."}, status=400)
                return
            updates.append("display_name = ?")
            params.append(name[:64])
        if "bio" in body:
            updates.append("bio = ?")
            params.append((body.get("bio") or "")[:600])
        if "writingPurpose" in body:
            updates.append("writing_purpose = ?")
            params.append((body.get("writingPurpose") or "creative")[:64])
        if "theme" in body:
            updates.append("theme = ?")
            params.append((body.get("theme") or "cozy")[:32])
        if "themePreset" in body:
            updates.append("theme_preset = ?")
            params.append((body.get("themePreset") or "stillroom")[:32])
        if "customTheme" in body and isinstance(body.get("customTheme"), dict):
            updates.append("custom_theme_json = ?")
            params.append(json.dumps(body.get("customTheme")))
        if "privacy" in body and isinstance(body.get("privacy"), dict):
            updates.append("privacy_json = ?")
            params.append(json.dumps(body.get("privacy")))
        if "connections" in body and isinstance(body.get("connections"), dict):
            updates.append("connections_json = ?")
            params.append(json.dumps(body.get("connections")))
        if updates:
            params.append(user["id"])
            with get_db() as conn:
                conn.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = ?", tuple(params))
                conn.commit()
        self.send_json({"success": True})

    def handle_delete_account(self):
        user = self.get_current_user()
        if not user:
            self.send_json({"error": "Unauthorized"}, status=401)
            return
        body = self.read_json_body()
        pw = body.get("password") or ""
        if not verify_password(pw, user["password_hash"], user["salt"]):
            self.send_json({"error": "Password is incorrect. Account was not deleted."}, status=403)
            return
        with get_db() as conn:
            conn.execute("DELETE FROM users WHERE id = ?", (user["id"],))
            conn.commit()
        self.send_json({"success": True}, clear_cookie=True)

    # Support End Headers with Range and Cache-Control
    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()


def run():
    init_db()
    port = PORT
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass

    server_address = ("127.0.0.1", port)
    httpd = HTTPServer(server_address, TypeWriteHandler)
    print(f"StillRoom server running at: http://localhost:{port}/")
    print(f"Database: {DB_PATH}")
    print(f"Root Directory: {BASE_DIR}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server.")
        httpd.server_close()


if __name__ == "__main__":
    run()
