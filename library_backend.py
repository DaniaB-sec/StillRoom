"""
StillRoom Phase 2 — Library Backend Module
Handles SQLite schema, strict ownership authorization, and CRUD endpoints for:
- Library Projects (including Daily Pages)
- Character Profiles & Relationships
- Worldbuilding Encyclopedia & Cross-References
- Project Timeline
- Inspiration Board & Validated Local Image Uploads
- Project Notes
"""

import os
import json
import base64
import secrets
from datetime import datetime

UPLOAD_DIR_NAME = "uploads"
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB

DEFAULT_SECTIONS_BY_TYPE = {
    "Novel": ["overview", "manuscripts", "characters", "worldbuilding", "timeline", "inspiration", "notes"],
    "Short Story": ["overview", "manuscripts", "characters", "worldbuilding", "timeline", "inspiration", "notes"],
    "Screenplay": ["overview", "manuscripts", "characters", "worldbuilding", "timeline", "inspiration", "notes"],
    "Poetry": ["overview", "manuscripts", "inspiration", "notes"],
    "Research": ["overview", "manuscripts", "timeline", "inspiration", "notes"],
    "Personal Writing": ["overview", "manuscripts", "inspiration", "notes"],
    "Other": ["overview", "manuscripts", "inspiration", "notes"],
    "Daily Pages": ["manuscripts"],
}


def init_library_schema(conn):
    """Create Phase 2 tables, indexes, and safe column migrations."""
    conn.executescript("""
    CREATE TABLE IF NOT EXISTS library_projects (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        project_type TEXT DEFAULT 'Novel',
        cover_color TEXT DEFAULT '#6b2a24',
        cover_image TEXT DEFAULT '',
        is_daily_pages INTEGER DEFAULT 0,
        enabled_sections TEXT DEFAULT '[]',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_lib_proj_user ON library_projects(user_id);

    CREATE TABLE IF NOT EXISTS characters (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        aliases TEXT DEFAULT '',
        age TEXT DEFAULT '',
        role TEXT DEFAULT '',
        occupation TEXT DEFAULT '',
        short_description TEXT DEFAULT '',
        appearance_json TEXT DEFAULT '{}',
        personality_json TEXT DEFAULT '{}',
        narrative_json TEXT DEFAULT '{}',
        custom_fields_json TEXT DEFAULT '[]',
        portrait_url TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_chars_proj ON characters(library_project_id, user_id);

    CREATE TABLE IF NOT EXISTS character_relationships (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
        related_character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
        relationship_type TEXT DEFAULT '',
        description TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_char_rels_char ON character_relationships(character_id);

    CREATE TABLE IF NOT EXISTS world_entries (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        category TEXT DEFAULT 'Locations',
        short_description TEXT DEFAULT '',
        content TEXT DEFAULT '',
        image_url TEXT DEFAULT '',
        tags_json TEXT DEFAULT '[]',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_world_proj ON world_entries(library_project_id, user_id);

    CREATE TABLE IF NOT EXISTS world_entry_references (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        source_entry_id TEXT NOT NULL REFERENCES world_entries(id) ON DELETE CASCADE,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        relation_label TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_world_refs_src ON world_entry_references(source_entry_id);

    CREATE TABLE IF NOT EXISTS timeline_events (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        date_label TEXT DEFAULT '',
        end_date_label TEXT DEFAULT '',
        sort_order INTEGER DEFAULT 0,
        character_ids_json TEXT DEFAULT '[]',
        location_ids_json TEXT DEFAULT '[]',
        world_ids_json TEXT DEFAULT '[]',
        notes TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_timeline_proj ON timeline_events(library_project_id, user_id);

    CREATE TABLE IF NOT EXISTS inspiration_items (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        item_type TEXT DEFAULT 'note',
        title TEXT DEFAULT '',
        description TEXT DEFAULT '',
        url TEXT DEFAULT '',
        file_path TEXT DEFAULT '',
        tags_json TEXT DEFAULT '[]',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_insp_proj ON inspiration_items(library_project_id, user_id);

    CREATE TABLE IF NOT EXISTS project_notes (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        content TEXT DEFAULT '',
        tags_json TEXT DEFAULT '[]',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_notes_proj ON project_notes(library_project_id, user_id);

    CREATE TABLE IF NOT EXISTS board_sections (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        tab_key TEXT NOT NULL,
        title TEXT NOT NULL,
        sort_order INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_board_sec_proj ON board_sections(library_project_id, tab_key, user_id);

    CREATE TABLE IF NOT EXISTS custom_entries (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        tab_key TEXT NOT NULL,
        section_id TEXT DEFAULT '',
        title TEXT NOT NULL,
        short_description TEXT DEFAULT '',
        content TEXT DEFAULT '',
        image_url TEXT DEFAULT '',
        custom_fields_json TEXT DEFAULT '[]',
        sort_order INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_custom_ent_proj ON custom_entries(library_project_id, tab_key, user_id);

    CREATE TABLE IF NOT EXISTS entity_references (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        library_project_id TEXT NOT NULL REFERENCES library_projects(id) ON DELETE CASCADE,
        source_type TEXT NOT NULL,
        source_id TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        description TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_ent_refs_src ON entity_references(library_project_id, source_type, source_id);
    CREATE INDEX IF NOT EXISTS idx_ent_refs_tgt ON entity_references(library_project_id, target_type, target_id);
    """)

    cursor = conn.cursor()
    cursor.execute("PRAGMA table_info(library_projects)")
    lp_cols = {row["name"] for row in cursor.fetchall()}
    if "custom_tabs_json" not in lp_cols:
        cursor.execute("ALTER TABLE library_projects ADD COLUMN custom_tabs_json TEXT DEFAULT '[]'")
    if "world_categories_json" not in lp_cols:
        cursor.execute("ALTER TABLE library_projects ADD COLUMN world_categories_json TEXT")

    cursor.execute("PRAGMA table_info(characters)")
    c_cols = {row["name"] for row in cursor.fetchall()}
    if "section_id" not in c_cols:
        cursor.execute("ALTER TABLE characters ADD COLUMN section_id TEXT DEFAULT ''")
    if "sort_order" not in c_cols:
        cursor.execute("ALTER TABLE characters ADD COLUMN sort_order INTEGER DEFAULT 0")

    cursor.execute("PRAGMA table_info(world_entries)")
    w_cols = {row["name"] for row in cursor.fetchall()}
    if "section_id" not in w_cols:
        cursor.execute("ALTER TABLE world_entries ADD COLUMN section_id TEXT DEFAULT ''")
    if "sort_order" not in w_cols:
        cursor.execute("ALTER TABLE world_entries ADD COLUMN sort_order INTEGER DEFAULT 0")
    if "custom_fields_json" not in w_cols:
        cursor.execute("ALTER TABLE world_entries ADD COLUMN custom_fields_json TEXT DEFAULT '[]'")
    cursor.execute("PRAGMA table_info(projects)")
    p_cols = {row["name"] for row in cursor.fetchall()}
    if "library_project_id" not in p_cols:
        cursor.execute(
            "ALTER TABLE projects ADD COLUMN library_project_id TEXT REFERENCES library_projects(id) ON DELETE CASCADE"
        )
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_projects_lib ON projects(library_project_id)")

    cursor.execute("PRAGMA table_info(folders)")
    f_cols = {row["name"] for row in cursor.fetchall()}
    if "library_project_id" not in f_cols:
        cursor.execute(
            "ALTER TABLE folders ADD COLUMN library_project_id TEXT REFERENCES library_projects(id) ON DELETE CASCADE"
        )
    conn.commit()


def create_daily_pages_for_user(conn, user_id):
    """Create the initial Daily Pages desk + today's dated page for a user."""
    cursor = conn.cursor()
    lib_id = "lib_" + secrets.token_hex(6)
    sections = json.dumps(DEFAULT_SECTIONS_BY_TYPE["Daily Pages"])
    cursor.execute(
        """
        INSERT INTO library_projects (id, user_id, title, description, project_type, cover_color, is_daily_pages, enabled_sections)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?)
        """,
        (
            lib_id,
            user_id,
            "Daily Pages",
            "An open daily journal to jot down thoughts without pressure.",
            "Daily Pages",
            "#5a3d31",
            sections,
        ),
    )

    today_title = datetime.now().strftime("%b %d, %Y")
    page_id = "proj_" + secrets.token_hex(6)
    cursor.execute(
        """
        INSERT INTO projects (id, user_id, library_project_id, title, content, sort_order, custom_title)
        VALUES (?, ?, ?, ?, ?, 0, 1)
        """,
        (page_id, user_id, lib_id, today_title, "What are we writing today?\n\n"),
    )
    conn.commit()
    return lib_id


def ensure_user_library_migrated(conn, user_id):
    """Ensure existing pre-Phase-2 users have Daily Pages and no orphaned manuscripts."""
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) as cnt FROM library_projects WHERE user_id = ?", (user_id,))
    if cursor.fetchone()["cnt"] == 0:
        daily_id = create_daily_pages_for_user(conn, user_id)
        cursor.execute(
            "SELECT COUNT(*) as cnt FROM projects WHERE user_id = ? AND library_project_id IS NULL",
            (user_id,),
        )
        if cursor.fetchone()["cnt"] > 0:
            # Attach any legacy pre-Phase-2 manuscripts into a default Novel project so nothing is lost
            legacy_lib_id = "lib_" + secrets.token_hex(6)
            sections = json.dumps(DEFAULT_SECTIONS_BY_TYPE["Novel"])
            cursor.execute(
                """
                INSERT INTO library_projects (id, user_id, title, description, project_type, cover_color, is_daily_pages, enabled_sections)
                VALUES (?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    legacy_lib_id,
                    user_id,
                    "My Writing",
                    "Manuscripts brought over from your desk.",
                    "Novel",
                    "#6b2a24",
                    sections,
                ),
            )
            cursor.execute(
                "UPDATE projects SET library_project_id = ? WHERE user_id = ? AND library_project_id IS NULL",
                (legacy_lib_id, user_id),
            )
            cursor.execute(
                "UPDATE folders SET library_project_id = ? WHERE user_id = ? AND library_project_id IS NULL",
                (legacy_lib_id, user_id),
            )
            conn.commit()
        return daily_id
    return None


def detect_image_type(raw_bytes):
    """Validate image magic bytes (never trust filename extension alone)."""
    if len(raw_bytes) < 12:
        return None
    if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png", "image/png"
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        return "jpg", "image/jpeg"
    if raw_bytes.startswith(b"GIF87a") or raw_bytes.startswith(b"GIF89a"):
        return "gif", "image/gif"
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        return "webp", "image/webp"
    return None


def _parse_json(raw, fallback):
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def _get_owned_library_project(cursor, lib_id, user_id):
    cursor.execute("SELECT * FROM library_projects WHERE id = ?", (lib_id,))
    row = cursor.fetchone()
    if not row:
        return None, 404, "Project not found"
    if row["user_id"] != user_id:
        return None, 403, "Forbidden: you do not own this project"
    return row, 200, None


def _serialize_library_project(row, manuscript_count=0):
    ptype = row["project_type"] or "Novel"
    sections = _parse_json(row["enabled_sections"], DEFAULT_SECTIONS_BY_TYPE.get(ptype, DEFAULT_SECTIONS_BY_TYPE["Novel"]))
    custom_tabs = _parse_json(row["custom_tabs_json"] if "custom_tabs_json" in row.keys() else "[]", [])
    default_world_cats = ["Locations", "Organizations", "Cultures", "Species", "Objects", "Events", "Concepts", "Custom"]
    raw_wc = row["world_categories_json"] if "world_categories_json" in row.keys() else None
    world_cats = _parse_json(raw_wc, default_world_cats) if raw_wc is not None else default_world_cats
    return {
        "id": row["id"],
        "title": row["title"],
        "description": row["description"] or "",
        "projectType": ptype,
        "coverColor": row["cover_color"] or "#6b2a24",
        "coverImage": row["cover_image"] or "",
        "isDailyPages": bool(row["is_daily_pages"]),
        "enabledSections": sections,
        "customTabs": custom_tabs,
        "worldCategories": world_cats,
        "manuscriptCount": manuscript_count,
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def handle_library_request(handler, method, path, query, body, user, base_dir, get_db):
    """Dispatch /api/library* and /api/uploads/* requests. Returns True if handled."""
    if path.startswith("/api/uploads/"):
        if method != "GET":
            handler.send_json({"error": "Method not allowed"}, status=405)
            return True
        if not user:
            handler.send_json({"error": "Authentication required"}, status=401)
            return True
        parts = path.split("/api/uploads/")[1].split("/")
        if len(parts) != 3:
            handler.send_json({"error": "Not found"}, status=404)
            return True
        uid_str, lib_id, fname = parts
        try:
            if int(uid_str) != user["id"]:
                handler.send_json({"error": "Forbidden"}, status=403)
                return True
        except ValueError:
            handler.send_json({"error": "Not found"}, status=404)
            return True

        safe_name = os.path.basename(fname)
        if not safe_name or safe_name != fname or ".." in safe_name:
            handler.send_json({"error": "Invalid filename"}, status=400)
            return True

        with get_db() as conn:
            cursor = conn.cursor()
            proj, err_code, err_msg = _get_owned_library_project(cursor, lib_id, user["id"])
            if not proj:
                handler.send_json({"error": err_msg}, status=err_code)
                return True

        file_path = os.path.join(base_dir, UPLOAD_DIR_NAME, "inspiration", str(user["id"]), lib_id, safe_name)
        if not os.path.isfile(file_path):
            handler.send_json({"error": "File not found"}, status=404)
            return True

        with open(file_path, "rb") as f:
            raw = f.read()
        detected = detect_image_type(raw)
        ctype = detected[1] if detected else "application/octet-stream"
        handler.send_response(200)
        handler.send_header("Content-Type", ctype)
        handler.send_header("Content-Length", str(len(raw)))
        handler.send_header("X-Content-Type-Options", "nosniff")
        handler.end_headers()
        handler.wfile.write(raw)
        return True

    if not path.startswith("/api/library"):
        return False

    if not user:
        handler.send_json({"error": "Authentication required"}, status=401)
        return True

    user_id = user["id"]
    sub = path[len("/api/library"):].strip("/")
    segments = [s for s in sub.split("/") if s]

    # ------------------------------------------------------------------
    # /api/library
    # ------------------------------------------------------------------
    if len(segments) == 0:
        if method == "GET":
            q = (query.get("q", [""])[0] or "").strip().lower()
            with get_db() as conn:
                ensure_user_library_migrated(conn, user_id)
                cursor = conn.cursor()
                cursor.execute(
                    """
                    SELECT lp.*, COUNT(p.id) as ms_count
                    FROM library_projects lp
                    LEFT JOIN projects p ON p.library_project_id = lp.id
                    WHERE lp.user_id = ?
                    GROUP BY lp.id
                    ORDER BY lp.is_daily_pages DESC, lp.updated_at DESC
                    """,
                    (user_id,),
                )
                rows = cursor.fetchall()
            items = [_serialize_library_project(r, r["ms_count"]) for r in rows]
            if q:
                items = [i for i in items if q in i["title"].lower() or q in i["description"].lower()]
            handler.send_json({"projects": items})
            return True

        if method == "POST":
            title = (body.get("title") or "").strip() or "Untitled Project"
            description = (body.get("description") or "").strip()
            ptype = body.get("projectType") or "Novel"
            if ptype not in DEFAULT_SECTIONS_BY_TYPE:
                ptype = "Other"
            cover_color = body.get("coverColor") or "#6b2a24"
            cover_image = body.get("coverImage") or ""
            sections = body.get("enabledSections") or DEFAULT_SECTIONS_BY_TYPE[ptype]
            lib_id = "lib_" + secrets.token_hex(6)
            first_ms_id = "proj_" + secrets.token_hex(6)

            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute(
                    """
                    INSERT INTO library_projects
                    (id, user_id, title, description, project_type, cover_color, cover_image, is_daily_pages, enabled_sections)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
                    """,
                    (lib_id, user_id, title, description, ptype, cover_color, cover_image, json.dumps(sections)),
                )
                cursor.execute(
                    """
                    INSERT INTO projects (id, user_id, library_project_id, title, content, sort_order, custom_title)
                    VALUES (?, ?, ?, ?, ?, 0, 0)
                    """,
                    (first_ms_id, user_id, lib_id, "New Draft", "What are we writing today?\n\n"),
                )
                conn.commit()
                cursor.execute("SELECT * FROM library_projects WHERE id = ?", (lib_id,))
                row = cursor.fetchone()
            handler.send_json({"success": True, "project": _serialize_library_project(row, 1)})
            return True

    # ------------------------------------------------------------------
    # /api/library/<lib_id>...
    # ------------------------------------------------------------------
    lib_id = segments[0]
    with get_db() as conn:
        cursor = conn.cursor()
        lib_row, err_code, err_msg = _get_owned_library_project(cursor, lib_id, user_id)
        if not lib_row:
            handler.send_json({"error": err_msg}, status=err_code)
            return True

        # /api/library/<lib_id>
        if len(segments) == 1:
            if method == "GET":
                cursor.execute(
                    "SELECT * FROM projects WHERE library_project_id = ? AND user_id = ? ORDER BY COALESCE(sort_order, 0) ASC, updated_at DESC",
                    (lib_id, user_id),
                )
                ms_rows = cursor.fetchall()
                cursor.execute(
                    "SELECT * FROM folders WHERE library_project_id = ? AND user_id = ? ORDER BY COALESCE(sort_order, 0) ASC, created_at ASC",
                    (lib_id, user_id),
                )
                fld_rows = cursor.fetchall()

                counts = {}
                for tbl, key in [
                    ("characters", "characters"),
                    ("world_entries", "worldbuilding"),
                    ("timeline_events", "timeline"),
                    ("inspiration_items", "inspiration"),
                    ("project_notes", "notes"),
                ]:
                    cursor.execute(f"SELECT COUNT(*) as c FROM {tbl} WHERE library_project_id = ? AND user_id = ?", (lib_id, user_id))
                    counts[key] = cursor.fetchone()["c"]
                counts["manuscripts"] = len(ms_rows)

                manuscripts = [
                    {
                        "id": r["id"],
                        "title": r["title"],
                        "content": r["content"],
                        "folderId": r["folder_id"],
                        "sortOrder": r["sort_order"] or 0,
                        "customTitle": bool(r["custom_title"]),
                        "createdAt": r["created_at"],
                        "updatedAt": r["updated_at"],
                    }
                    for r in ms_rows
                ]
                folders = [
                    {
                        "id": f["id"],
                        "name": f["name"],
                        "sortOrder": f["sort_order"] or 0,
                        "isCollapsed": bool(f["is_collapsed"]),
                    }
                    for f in fld_rows
                ]
                handler.send_json({
                    "project": _serialize_library_project(lib_row, len(manuscripts)),
                    "manuscripts": manuscripts,
                    "folders": folders,
                    "counts": counts,
                })
                return True

            if method == "PUT":
                updates = []
                params = []
                if "title" in body:
                    updates.append("title = ?")
                    params.append((body.get("title") or "Untitled Project").strip())
                if "description" in body:
                    updates.append("description = ?")
                    params.append((body.get("description") or "").strip())
                if "projectType" in body:
                    ptype = body.get("projectType") or "Novel"
                    if ptype not in DEFAULT_SECTIONS_BY_TYPE:
                        ptype = "Other"
                    updates.append("project_type = ?")
                    params.append(ptype)
                if "coverColor" in body:
                    updates.append("cover_color = ?")
                    params.append(body.get("coverColor") or "#6b2a24")
                if "coverImage" in body:
                    updates.append("cover_image = ?")
                    params.append(body.get("coverImage") or "")
                if "enabledSections" in body and isinstance(body.get("enabledSections"), list):
                    updates.append("enabled_sections = ?")
                    params.append(json.dumps(body.get("enabledSections")))
                if "customTabs" in body and isinstance(body.get("customTabs"), list):
                    updates.append("custom_tabs_json = ?")
                    params.append(json.dumps(body.get("customTabs")))
                if "worldCategories" in body and isinstance(body.get("worldCategories"), list):
                    updates.append("world_categories_json = ?")
                    params.append(json.dumps(body.get("worldCategories")))
                if updates:
                    updates.append("updated_at = CURRENT_TIMESTAMP")
                    params.append(lib_id)
                    cursor.execute(f"UPDATE library_projects SET {', '.join(updates)} WHERE id = ?", tuple(params))
                    conn.commit()
                cursor.execute("SELECT * FROM library_projects WHERE id = ?", (lib_id,))
                updated = cursor.fetchone()
                handler.send_json({"success": True, "project": _serialize_library_project(updated)})
                return True

            if method == "DELETE":
                cursor.execute("DELETE FROM writing_stats WHERE project_id IN (SELECT id FROM projects WHERE library_project_id = ?)", (lib_id,))
                cursor.execute("DELETE FROM library_projects WHERE id = ? AND user_id = ?", (lib_id, user_id))
                conn.commit()
                handler.send_json({"success": True})
                return True

        # Resource sub-routes
        resource = segments[1]

        # --------------------------------------------------------------
        # CHARACTERS & RELATIONSHIPS
        # --------------------------------------------------------------
        if resource == "characters":
            if len(segments) == 2:
                if method == "GET":
                    cursor.execute(
                        "SELECT * FROM characters WHERE library_project_id = ? AND user_id = ? ORDER BY name COLLATE NOCASE ASC",
                        (lib_id, user_id),
                    )
                    rows = cursor.fetchall()
                    chars = [_serialize_character(r) for r in rows]
                    handler.send_json({"characters": chars})
                    return True
                if method == "POST":
                    name = (body.get("name") or "").strip()
                    if not name:
                        handler.send_json({"error": "Character name is required"}, status=400)
                        return True
                    cid = "chr_" + secrets.token_hex(6)
                    cursor.execute(
                        """
                        INSERT INTO characters (
                            id, user_id, library_project_id, name, aliases, age, role, occupation,
                            short_description, appearance_json, personality_json, narrative_json,
                            custom_fields_json, portrait_url, section_id, sort_order
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            cid, user_id, lib_id, name,
                            body.get("aliases", ""), body.get("age", ""), body.get("role", ""),
                            body.get("occupation", ""), body.get("shortDescription", ""),
                            json.dumps(body.get("appearance", {})),
                            json.dumps(body.get("personality", {})),
                            json.dumps(body.get("narrative", {})),
                            json.dumps(body.get("customFields", [])),
                            body.get("portraitUrl", ""),
                            body.get("sectionId", ""),
                            int(body.get("sortOrder") or 0),
                        ),
                    )
                    cursor.execute("UPDATE library_projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (lib_id,))
                    conn.commit()
                    cursor.execute("SELECT * FROM characters WHERE id = ?", (cid,))
                    handler.send_json({"success": True, "character": _serialize_character(cursor.fetchone())})
                    return True

            elif len(segments) >= 3:
                cid = segments[2]
                cursor.execute("SELECT * FROM characters WHERE id = ? AND library_project_id = ? AND user_id = ?", (cid, lib_id, user_id))
                crow = cursor.fetchone()
                if not crow:
                    handler.send_json({"error": "Character not found"}, status=404)
                    return True

                if len(segments) == 3:
                    if method == "GET":
                        cursor.execute(
                            """
                            SELECT cr.*, c2.name AS related_name
                            FROM character_relationships cr
                            JOIN characters c2 ON c2.id = cr.related_character_id
                            WHERE cr.character_id = ? AND cr.library_project_id = ? AND cr.user_id = ?
                            """,
                            (cid, lib_id, user_id),
                        )
                        rels = [
                            {
                                "id": r["id"],
                                "characterId": r["character_id"],
                                "relatedCharacterId": r["related_character_id"],
                                "relatedName": r["related_name"],
                                "relationshipType": r["relationship_type"],
                                "description": r["description"],
                            }
                            for r in cursor.fetchall()
                        ]
                        ch = _serialize_character(crow)
                        ch["relationships"] = rels
                        handler.send_json({"character": ch})
                        return True
                    if method == "PUT":
                        updates, params = [], []
                        for key, col, is_json in [
                            ("name", "name", False), ("aliases", "aliases", False),
                            ("age", "age", False), ("role", "role", False),
                            ("occupation", "occupation", False), ("shortDescription", "short_description", False),
                            ("portraitUrl", "portrait_url", False), ("sectionId", "section_id", False),
                            ("appearance", "appearance_json", True),
                            ("personality", "personality_json", True),
                            ("narrative", "narrative_json", True),
                            ("customFields", "custom_fields_json", True),
                        ]:
                            if key in body:
                                updates.append(f"{col} = ?")
                                params.append(json.dumps(body[key]) if is_json else (body[key] or ""))
                        if "sortOrder" in body:
                            updates.append("sort_order = ?")
                            params.append(int(body.get("sortOrder") or 0))
                        if updates:
                            updates.append("updated_at = CURRENT_TIMESTAMP")
                            params.append(cid)
                            cursor.execute(f"UPDATE characters SET {', '.join(updates)} WHERE id = ?", tuple(params))
                            cursor.execute("UPDATE library_projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (lib_id,))
                            conn.commit()
                        cursor.execute("SELECT * FROM characters WHERE id = ?", (cid,))
                        handler.send_json({"success": True, "character": _serialize_character(cursor.fetchone())})
                        return True
                    if method == "DELETE":
                        cursor.execute("DELETE FROM character_relationships WHERE related_character_id = ? OR character_id = ?", (cid, cid))
                        cursor.execute("DELETE FROM characters WHERE id = ?", (cid,))
                        conn.commit()
                        handler.send_json({"success": True})
                        return True

                elif len(segments) >= 4 and segments[3] == "relationships":
                    if len(segments) == 4 and method == "POST":
                        rel_cid = body.get("relatedCharacterId")
                        cursor.execute(
                            "SELECT id, name FROM characters WHERE id = ? AND library_project_id = ? AND user_id = ?",
                            (rel_cid, lib_id, user_id),
                        )
                        target = cursor.fetchone()
                        if not target:
                            handler.send_json({"error": "Related character not found in this project"}, status=400)
                            return True
                        rid = "rel_" + secrets.token_hex(6)
                        cursor.execute(
                            """
                            INSERT INTO character_relationships (id, user_id, library_project_id, character_id, related_character_id, relationship_type, description)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (rid, user_id, lib_id, cid, rel_cid, body.get("relationshipType", ""), body.get("description", "")),
                        )
                        conn.commit()
                        handler.send_json({
                            "success": True,
                            "relationship": {
                                "id": rid,
                                "characterId": cid,
                                "relatedCharacterId": rel_cid,
                                "relatedName": target["name"],
                                "relationshipType": body.get("relationshipType", ""),
                                "description": body.get("description", ""),
                            },
                        })
                        return True
                    if len(segments) == 5 and method == "DELETE":
                        rid = segments[4]
                        cursor.execute(
                            "DELETE FROM character_relationships WHERE id = ? AND character_id = ? AND library_project_id = ? AND user_id = ?",
                            (rid, cid, lib_id, user_id),
                        )
                        conn.commit()
                        handler.send_json({"success": True})
                        return True

        # --------------------------------------------------------------
        # WORLDBUILDING ENCYCLOPEDIA & REFERENCES
        # --------------------------------------------------------------
        elif resource == "world":
            if len(segments) == 2:
                if method == "GET":
                    q = (query.get("q", [""])[0] or "").strip().lower()
                    cat = (query.get("category", [""])[0] or "").strip()
                    cursor.execute(
                        "SELECT * FROM world_entries WHERE library_project_id = ? AND user_id = ? ORDER BY name COLLATE NOCASE ASC",
                        (lib_id, user_id),
                    )
                    entries = [_serialize_world_entry(r) for r in cursor.fetchall()]
                    if cat:
                        entries = [e for e in entries if e["category"] == cat]
                    if q:
                        entries = [
                            e for e in entries
                            if q in e["name"].lower() or q in e["shortDescription"].lower() or q in e["content"].lower()
                            or any(q in t.lower() for t in e["tags"])
                        ]
                    handler.send_json({"entries": entries})
                    return True
                if method == "POST":
                    name = (body.get("name") or "").strip()
                    if not name:
                        handler.send_json({"error": "Entry name is required"}, status=400)
                        return True
                    eid = "wld_" + secrets.token_hex(6)
                    cursor.execute(
                        """
                        INSERT INTO world_entries (id, user_id, library_project_id, name, category, short_description, content, image_url, tags_json, section_id, sort_order, custom_fields_json)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            eid, user_id, lib_id, name,
                            body.get("category") or "Locations",
                            body.get("shortDescription", ""),
                            body.get("content", ""),
                            body.get("imageUrl", ""),
                            json.dumps(body.get("tags", [])),
                            body.get("sectionId", ""),
                            int(body.get("sortOrder") or 0),
                            json.dumps(body.get("customFields", [])),
                        ),
                    )
                    cursor.execute("UPDATE library_projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (lib_id,))
                    conn.commit()
                    cursor.execute("SELECT * FROM world_entries WHERE id = ?", (eid,))
                    handler.send_json({"success": True, "entry": _serialize_world_entry(cursor.fetchone())})
                    return True

            elif len(segments) >= 3:
                eid = segments[2]
                cursor.execute("SELECT * FROM world_entries WHERE id = ? AND library_project_id = ? AND user_id = ?", (eid, lib_id, user_id))
                erow = cursor.fetchone()
                if not erow:
                    handler.send_json({"error": "World entry not found"}, status=404)
                    return True

                if len(segments) == 3:
                    if method == "GET":
                        cursor.execute(
                            "SELECT * FROM world_entry_references WHERE source_entry_id = ? AND library_project_id = ? AND user_id = ?",
                            (eid, lib_id, user_id),
                        )
                        refs = []
                        for rr in cursor.fetchall():
                            tname = ""
                            if rr["target_type"] == "character":
                                cursor.execute("SELECT name FROM characters WHERE id = ? AND library_project_id = ?", (rr["target_id"], lib_id))
                            else:
                                cursor.execute("SELECT name FROM world_entries WHERE id = ? AND library_project_id = ?", (rr["target_id"], lib_id))
                            trow = cursor.fetchone()
                            if trow:
                                tname = trow["name"]
                            refs.append({
                                "id": rr["id"],
                                "targetType": rr["target_type"],
                                "targetId": rr["target_id"],
                                "targetName": tname,
                                "relationLabel": rr["relation_label"],
                            })
                        entry = _serialize_world_entry(erow)
                        entry["references"] = refs
                        handler.send_json({"entry": entry})
                        return True
                    if method == "PUT":
                        updates, params = [], []
                        for key, col, is_json in [
                            ("name", "name", False), ("category", "category", False),
                            ("shortDescription", "short_description", False), ("content", "content", False),
                            ("imageUrl", "image_url", False), ("sectionId", "section_id", False),
                            ("tags", "tags_json", True), ("customFields", "custom_fields_json", True),
                        ]:
                            if key in body:
                                updates.append(f"{col} = ?")
                                params.append(json.dumps(body[key]) if is_json else (body[key] or ""))
                        if "sortOrder" in body:
                            updates.append("sort_order = ?")
                            params.append(int(body.get("sortOrder") or 0))
                        if updates:
                            updates.append("updated_at = CURRENT_TIMESTAMP")
                            params.append(eid)
                            cursor.execute(f"UPDATE world_entries SET {', '.join(updates)} WHERE id = ?", tuple(params))
                            cursor.execute("UPDATE library_projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (lib_id,))
                            conn.commit()
                        cursor.execute("SELECT * FROM world_entries WHERE id = ?", (eid,))
                        handler.send_json({"success": True, "entry": _serialize_world_entry(cursor.fetchone())})
                        return True
                    if method == "DELETE":
                        cursor.execute("DELETE FROM world_entry_references WHERE source_entry_id = ? OR target_id = ?", (eid, eid))
                        cursor.execute("DELETE FROM world_entries WHERE id = ?", (eid,))
                        conn.commit()
                        handler.send_json({"success": True})
                        return True

                elif len(segments) >= 4 and segments[3] == "references":
                    if len(segments) == 4 and method == "POST":
                        ttype = body.get("targetType", "world")
                        tid = body.get("targetId")
                        if ttype == "character":
                            cursor.execute("SELECT id, name FROM characters WHERE id = ? AND library_project_id = ? AND user_id = ?", (tid, lib_id, user_id))
                        else:
                            ttype = "world"
                            cursor.execute("SELECT id, name FROM world_entries WHERE id = ? AND library_project_id = ? AND user_id = ?", (tid, lib_id, user_id))
                        trow = cursor.fetchone()
                        if not trow:
                            handler.send_json({"error": "Referenced resource not found in this project"}, status=400)
                            return True
                        ref_id = "wref_" + secrets.token_hex(6)
                        cursor.execute(
                            """
                            INSERT INTO world_entry_references (id, user_id, library_project_id, source_entry_id, target_type, target_id, relation_label)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (ref_id, user_id, lib_id, eid, ttype, tid, body.get("relationLabel", "")),
                        )
                        conn.commit()
                        handler.send_json({
                            "success": True,
                            "reference": {
                                "id": ref_id,
                                "targetType": ttype,
                                "targetId": tid,
                                "targetName": trow["name"],
                                "relationLabel": body.get("relationLabel", ""),
                            },
                        })
                        return True
                    if len(segments) == 5 and method == "DELETE":
                        ref_id = segments[4]
                        cursor.execute(
                            "DELETE FROM world_entry_references WHERE id = ? AND source_entry_id = ? AND library_project_id = ? AND user_id = ?",
                            (ref_id, eid, lib_id, user_id),
                        )
                        conn.commit()
                        handler.send_json({"success": True})
                        return True

        # --------------------------------------------------------------
        # TIMELINE EVENTS
        # --------------------------------------------------------------
        elif resource == "timeline":
            if len(segments) == 2:
                if method == "GET":
                    cursor.execute(
                        "SELECT * FROM timeline_events WHERE library_project_id = ? AND user_id = ? ORDER BY sort_order ASC, created_at ASC",
                        (lib_id, user_id),
                    )
                    events = [_serialize_timeline_event(r) for r in cursor.fetchall()]
                    handler.send_json({"events": events})
                    return True
                if method == "POST":
                    title = (body.get("title") or "").strip()
                    if not title:
                        handler.send_json({"error": "Event title is required"}, status=400)
                        return True
                    cursor.execute(
                        "SELECT COALESCE(MAX(sort_order), -1) + 1 as nxt FROM timeline_events WHERE library_project_id = ?",
                        (lib_id,),
                    )
                    nxt = cursor.fetchone()["nxt"]
                    ev_id = "evt_" + secrets.token_hex(6)
                    cursor.execute(
                        """
                        INSERT INTO timeline_events (
                            id, user_id, library_project_id, title, description, date_label, end_date_label,
                            sort_order, character_ids_json, location_ids_json, world_ids_json, notes
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            ev_id, user_id, lib_id, title,
                            body.get("description", ""), body.get("dateLabel", ""), body.get("endDateLabel", ""),
                            nxt,
                            json.dumps(body.get("characterIds", [])),
                            json.dumps(body.get("locationIds", [])),
                            json.dumps(body.get("worldIds", [])),
                            body.get("notes", ""),
                        ),
                    )
                    cursor.execute("UPDATE library_projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (lib_id,))
                    conn.commit()
                    cursor.execute("SELECT * FROM timeline_events WHERE id = ?", (ev_id,))
                    handler.send_json({"success": True, "event": _serialize_timeline_event(cursor.fetchone())})
                    return True
            elif len(segments) == 3 and segments[2] == "reorder" and method == "POST":
                order = body.get("order") or []
                for idx, ev_id in enumerate(order):
                    cursor.execute(
                        "UPDATE timeline_events SET sort_order = ? WHERE id = ? AND library_project_id = ? AND user_id = ?",
                        (idx, ev_id, lib_id, user_id),
                    )
                conn.commit()
                handler.send_json({"success": True})
                return True
            elif len(segments) == 3:
                ev_id = segments[2]
                cursor.execute("SELECT * FROM timeline_events WHERE id = ? AND library_project_id = ? AND user_id = ?", (ev_id, lib_id, user_id))
                if not cursor.fetchone():
                    handler.send_json({"error": "Timeline event not found"}, status=404)
                    return True
                if method == "PUT":
                    updates, params = [], []
                    for key, col, is_json in [
                        ("title", "title", False), ("description", "description", False),
                        ("dateLabel", "date_label", False), ("endDateLabel", "end_date_label", False),
                        ("notes", "notes", False),
                        ("characterIds", "character_ids_json", True),
                        ("locationIds", "location_ids_json", True),
                        ("worldIds", "world_ids_json", True),
                    ]:
                        if key in body:
                            updates.append(f"{col} = ?")
                            params.append(json.dumps(body[key]) if is_json else (body[key] or ""))
                    if updates:
                        updates.append("updated_at = CURRENT_TIMESTAMP")
                        params.append(ev_id)
                        cursor.execute(f"UPDATE timeline_events SET {', '.join(updates)} WHERE id = ?", tuple(params))
                        conn.commit()
                    cursor.execute("SELECT * FROM timeline_events WHERE id = ?", (ev_id,))
                    handler.send_json({"success": True, "event": _serialize_timeline_event(cursor.fetchone())})
                    return True
                if method == "DELETE":
                    cursor.execute("DELETE FROM timeline_events WHERE id = ?", (ev_id,))
                    conn.commit()
                    handler.send_json({"success": True})
                    return True

        # --------------------------------------------------------------
        # INSPIRATION BOARD & VALIDATED IMAGE UPLOADS
        # --------------------------------------------------------------
        elif resource == "inspiration":
            if len(segments) == 2:
                if method == "GET":
                    cursor.execute(
                        "SELECT * FROM inspiration_items WHERE library_project_id = ? AND user_id = ? ORDER BY created_at DESC",
                        (lib_id, user_id),
                    )
                    items = [_serialize_inspiration_item(r) for r in cursor.fetchall()]
                    handler.send_json({"items": items})
                    return True
                if method == "POST":
                    iid = "ins_" + secrets.token_hex(6)
                    cursor.execute(
                        """
                        INSERT INTO inspiration_items (id, user_id, library_project_id, item_type, title, description, url, file_path, tags_json)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            iid, user_id, lib_id,
                            body.get("itemType") or "note",
                            body.get("title", ""), body.get("description", ""),
                            body.get("url", ""), body.get("filePath", ""),
                            json.dumps(body.get("tags", [])),
                        ),
                    )
                    cursor.execute("UPDATE library_projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (lib_id,))
                    conn.commit()
                    cursor.execute("SELECT * FROM inspiration_items WHERE id = ?", (iid,))
                    handler.send_json({"success": True, "item": _serialize_inspiration_item(cursor.fetchone())})
                    return True

            elif len(segments) == 3 and segments[2] == "upload" and method == "POST":
                data_url = body.get("dataUrl") or ""
                if "," in data_url:
                    data_url = data_url.split(",", 1)[1]
                try:
                    raw = base64.b64decode(data_url, validate=True)
                except Exception:
                    handler.send_json({"error": "Invalid image encoding"}, status=400)
                    return True
                if len(raw) > MAX_IMAGE_BYTES:
                    handler.send_json({"error": "Image exceeds 5 MB limit"}, status=400)
                    return True
                detected = detect_image_type(raw)
                if not detected:
                    handler.send_json({"error": "Unsupported image format (PNG, JPEG, GIF, WebP only)"}, status=400)
                    return True

                ext, _ = detected
                safe_fname = f"img_{secrets.token_hex(8)}.{ext}"
                target_dir = os.path.join(base_dir, UPLOAD_DIR_NAME, "inspiration", str(user_id), lib_id)
                os.makedirs(target_dir, exist_ok=True)
                target_path = os.path.join(target_dir, safe_fname)
                with open(target_path, "wb") as f:
                    f.write(raw)

                serve_url = f"/api/uploads/{user_id}/{lib_id}/{safe_fname}"
                iid = "ins_" + secrets.token_hex(6)
                cursor.execute(
                    """
                    INSERT INTO inspiration_items (id, user_id, library_project_id, item_type, title, description, url, file_path, tags_json)
                    VALUES (?, ?, ?, 'image', ?, ?, ?, ?, ?)
                    """,
                    (
                        iid, user_id, lib_id,
                        body.get("title") or "Uploaded Image",
                        body.get("description", ""),
                        serve_url,
                        safe_fname,
                        json.dumps(body.get("tags", [])),
                    ),
                )
                conn.commit()
                cursor.execute("SELECT * FROM inspiration_items WHERE id = ?", (iid,))
                handler.send_json({"success": True, "item": _serialize_inspiration_item(cursor.fetchone())})
                return True

            elif len(segments) == 3:
                iid = segments[2]
                cursor.execute("SELECT * FROM inspiration_items WHERE id = ? AND library_project_id = ? AND user_id = ?", (iid, lib_id, user_id))
                irow = cursor.fetchone()
                if not irow:
                    handler.send_json({"error": "Inspiration item not found"}, status=404)
                    return True
                if method == "PUT":
                    updates, params = [], []
                    for key, col, is_json in [
                        ("title", "title", False), ("description", "description", False),
                        ("url", "url", False), ("tags", "tags_json", True),
                    ]:
                        if key in body:
                            updates.append(f"{col} = ?")
                            params.append(json.dumps(body[key]) if is_json else (body[key] or ""))
                    if updates:
                        updates.append("updated_at = CURRENT_TIMESTAMP")
                        params.append(iid)
                        cursor.execute(f"UPDATE inspiration_items SET {', '.join(updates)} WHERE id = ?", tuple(params))
                        conn.commit()
                    cursor.execute("SELECT * FROM inspiration_items WHERE id = ?", (iid,))
                    handler.send_json({"success": True, "item": _serialize_inspiration_item(cursor.fetchone())})
                    return True
                if method == "DELETE":
                    if irow["file_path"]:
                        fpath = os.path.join(base_dir, UPLOAD_DIR_NAME, "inspiration", str(user_id), lib_id, os.path.basename(irow["file_path"]))
                        if os.path.isfile(fpath):
                            try:
                                os.remove(fpath)
                            except OSError:
                                pass
                    cursor.execute("DELETE FROM inspiration_items WHERE id = ?", (iid,))
                    conn.commit()
                    handler.send_json({"success": True})
                    return True

        # --------------------------------------------------------------
        # PROJECT NOTES
        # --------------------------------------------------------------
        elif resource == "notes":
            if len(segments) == 2:
                if method == "GET":
                    q = (query.get("q", [""])[0] or "").strip().lower()
                    cursor.execute(
                        "SELECT * FROM project_notes WHERE library_project_id = ? AND user_id = ? ORDER BY updated_at DESC",
                        (lib_id, user_id),
                    )
                    notes = [_serialize_note(r) for r in cursor.fetchall()]
                    if q:
                        notes = [
                            n for n in notes
                            if q in n["title"].lower() or q in n["content"].lower()
                            or any(q in t.lower() for t in n["tags"])
                        ]
                    handler.send_json({"notes": notes})
                    return True
                if method == "POST":
                    nid = "nte_" + secrets.token_hex(6)
                    title = (body.get("title") or "").strip() or "Untitled Note"
                    cursor.execute(
                        """
                        INSERT INTO project_notes (id, user_id, library_project_id, title, content, tags_json)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (nid, user_id, lib_id, title, body.get("content", ""), json.dumps(body.get("tags", []))),
                    )
                    cursor.execute("UPDATE library_projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (lib_id,))
                    conn.commit()
                    cursor.execute("SELECT * FROM project_notes WHERE id = ?", (nid,))
                    handler.send_json({"success": True, "note": _serialize_note(cursor.fetchone())})
                    return True
            elif len(segments) == 3:
                nid = segments[2]
                cursor.execute("SELECT * FROM project_notes WHERE id = ? AND library_project_id = ? AND user_id = ?", (nid, lib_id, user_id))
                if not cursor.fetchone():
                    handler.send_json({"error": "Note not found"}, status=404)
                    return True
                if method == "PUT":
                    updates, params = [], []
                    for key, col, is_json in [("title", "title", False), ("content", "content", False), ("tags", "tags_json", True)]:
                        if key in body:
                            updates.append(f"{col} = ?")
                            params.append(json.dumps(body[key]) if is_json else (body[key] or ""))
                    if updates:
                        updates.append("updated_at = CURRENT_TIMESTAMP")
                        params.append(nid)
                        cursor.execute(f"UPDATE project_notes SET {', '.join(updates)} WHERE id = ?", tuple(params))
                        conn.commit()
                    cursor.execute("SELECT * FROM project_notes WHERE id = ?", (nid,))
                    handler.send_json({"success": True, "note": _serialize_note(cursor.fetchone())})
                    return True
                if method == "DELETE":
                    cursor.execute("DELETE FROM project_notes WHERE id = ?", (nid,))
                    conn.commit()
                    handler.send_json({"success": True})
                    return True

        # --------------------------------------------------------------
        # GENERIC IMAGE UPLOAD (Character portraits, World, Custom boxes)
        # --------------------------------------------------------------
        elif resource == "upload-image" and method == "POST":
            data_url = body.get("dataUrl") or ""
            if "," in data_url:
                data_url = data_url.split(",", 1)[1]
            try:
                raw = base64.b64decode(data_url, validate=True)
            except Exception:
                handler.send_json({"error": "Invalid image encoding"}, status=400)
                return True
            if len(raw) > MAX_IMAGE_BYTES:
                handler.send_json({"error": "Image exceeds 5 MB limit"}, status=400)
                return True
            detected = detect_image_type(raw)
            if not detected:
                handler.send_json({"error": "Unsupported image format (PNG, JPEG, GIF, WebP only)"}, status=400)
                return True
            ext, _ = detected
            safe_fname = f"img_{secrets.token_hex(8)}.{ext}"
            target_dir = os.path.join(base_dir, UPLOAD_DIR_NAME, "inspiration", str(user_id), lib_id)
            os.makedirs(target_dir, exist_ok=True)
            with open(os.path.join(target_dir, safe_fname), "wb") as f:
                f.write(raw)
            handler.send_json({"success": True, "url": f"/api/uploads/{user_id}/{lib_id}/{safe_fname}"})
            return True

        # --------------------------------------------------------------
        # BOARD SECTIONS (for Characters, Worldbuilding, Custom Tabs)
        # --------------------------------------------------------------
        elif resource == "sections":
            if len(segments) == 2:
                if method == "GET":
                    tab_key = (query.get("tab", [""])[0] or "").strip()
                    if tab_key:
                        cursor.execute(
                            "SELECT * FROM board_sections WHERE library_project_id = ? AND user_id = ? AND tab_key = ? ORDER BY sort_order ASC, created_at ASC",
                            (lib_id, user_id, tab_key),
                        )
                    else:
                        cursor.execute(
                            "SELECT * FROM board_sections WHERE library_project_id = ? AND user_id = ? ORDER BY sort_order ASC, created_at ASC",
                            (lib_id, user_id),
                        )
                    secs = [
                        {
                            "id": r["id"],
                            "libraryProjectId": r["library_project_id"],
                            "tabKey": r["tab_key"],
                            "title": r["title"],
                            "sortOrder": r["sort_order"] or 0,
                        }
                        for r in cursor.fetchall()
                    ]
                    handler.send_json({"sections": secs})
                    return True
                if method == "POST":
                    tab_key = (body.get("tabKey") or "").strip()
                    title = (body.get("title") or "").strip() or "New Section"
                    if not tab_key:
                        handler.send_json({"error": "tabKey is required"}, status=400)
                        return True
                    sid = "sec_" + secrets.token_hex(6)
                    cursor.execute(
                        "SELECT COALESCE(MAX(sort_order), -1) + 1 AS nxt FROM board_sections WHERE library_project_id = ? AND tab_key = ?",
                        (lib_id, tab_key),
                    )
                    nxt = cursor.fetchone()["nxt"]
                    cursor.execute(
                        "INSERT INTO board_sections (id, user_id, library_project_id, tab_key, title, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
                        (sid, user_id, lib_id, tab_key, title, nxt),
                    )
                    conn.commit()
                    handler.send_json({"success": True, "section": {"id": sid, "libraryProjectId": lib_id, "tabKey": tab_key, "title": title, "sortOrder": nxt}})
                    return True
            elif len(segments) == 3 and segments[2] == "reorder" and method == "POST":
                order = body.get("order") or []
                for idx, sid in enumerate(order):
                    cursor.execute(
                        "UPDATE board_sections SET sort_order = ? WHERE id = ? AND library_project_id = ? AND user_id = ?",
                        (idx, sid, lib_id, user_id),
                    )
                conn.commit()
                handler.send_json({"success": True})
                return True
            elif len(segments) == 3:
                sid = segments[2]
                cursor.execute("SELECT * FROM board_sections WHERE id = ? AND library_project_id = ? AND user_id = ?", (sid, lib_id, user_id))
                srow = cursor.fetchone()
                if not srow:
                    handler.send_json({"error": "Section not found"}, status=404)
                    return True
                if method == "PUT":
                    title = (body.get("title") or "").strip() or srow["title"]
                    sort_order = int(body.get("sortOrder")) if "sortOrder" in body else srow["sort_order"]
                    cursor.execute("UPDATE board_sections SET title = ?, sort_order = ? WHERE id = ?", (title, sort_order, sid))
                    conn.commit()
                    handler.send_json({"success": True, "section": {"id": sid, "libraryProjectId": lib_id, "tabKey": srow["tab_key"], "title": title, "sortOrder": sort_order}})
                    return True
                if method == "DELETE":
                    cursor.execute("UPDATE characters SET section_id = '' WHERE section_id = ? AND library_project_id = ?", (sid, lib_id))
                    cursor.execute("UPDATE world_entries SET section_id = '' WHERE section_id = ? AND library_project_id = ?", (sid, lib_id))
                    cursor.execute("UPDATE custom_entries SET section_id = '' WHERE section_id = ? AND library_project_id = ?", (sid, lib_id))
                    cursor.execute("DELETE FROM board_sections WHERE id = ?", (sid,))
                    conn.commit()
                    handler.send_json({"success": True})
                    return True

        # --------------------------------------------------------------
        # CUSTOM ENTRIES (for user-defined custom Overview tabs)
        # --------------------------------------------------------------
        elif resource == "custom-entries":
            if len(segments) == 2:
                if method == "GET":
                    tab_key = (query.get("tab", [""])[0] or "").strip()
                    if tab_key:
                        cursor.execute(
                            "SELECT * FROM custom_entries WHERE library_project_id = ? AND user_id = ? AND tab_key = ? ORDER BY sort_order ASC, title COLLATE NOCASE ASC",
                            (lib_id, user_id, tab_key),
                        )
                    else:
                        cursor.execute(
                            "SELECT * FROM custom_entries WHERE library_project_id = ? AND user_id = ? ORDER BY sort_order ASC, title COLLATE NOCASE ASC",
                            (lib_id, user_id),
                        )
                    handler.send_json({"entries": [_serialize_custom_entry(r) for r in cursor.fetchall()]})
                    return True
                if method == "POST":
                    tab_key = (body.get("tabKey") or "").strip()
                    title = (body.get("title") or "").strip()
                    if not tab_key or not title:
                        handler.send_json({"error": "tabKey and title are required"}, status=400)
                        return True
                    eid = "cus_" + secrets.token_hex(6)
                    cursor.execute(
                        """
                        INSERT INTO custom_entries (id, user_id, library_project_id, tab_key, section_id, title, short_description, content, image_url, custom_fields_json, sort_order)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            eid, user_id, lib_id, tab_key, body.get("sectionId", ""), title,
                            body.get("shortDescription", ""), body.get("content", ""),
                            body.get("imageUrl", ""), json.dumps(body.get("customFields", [])),
                            int(body.get("sortOrder") or 0),
                        ),
                    )
                    cursor.execute("UPDATE library_projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (lib_id,))
                    conn.commit()
                    cursor.execute("SELECT * FROM custom_entries WHERE id = ?", (eid,))
                    handler.send_json({"success": True, "entry": _serialize_custom_entry(cursor.fetchone())})
                    return True
            elif len(segments) == 3:
                eid = segments[2]
                cursor.execute("SELECT * FROM custom_entries WHERE id = ? AND library_project_id = ? AND user_id = ?", (eid, lib_id, user_id))
                erow = cursor.fetchone()
                if not erow:
                    handler.send_json({"error": "Entry not found"}, status=404)
                    return True
                if method == "GET":
                    handler.send_json({"entry": _serialize_custom_entry(erow)})
                    return True
                if method == "PUT":
                    updates, params = [], []
                    for key, col, is_json in [
                        ("title", "title", False), ("sectionId", "section_id", False),
                        ("shortDescription", "short_description", False), ("content", "content", False),
                        ("imageUrl", "image_url", False), ("customFields", "custom_fields_json", True),
                    ]:
                        if key in body:
                            updates.append(f"{col} = ?")
                            params.append(json.dumps(body[key]) if is_json else (body[key] or ""))
                    if "sortOrder" in body:
                        updates.append("sort_order = ?")
                        params.append(int(body.get("sortOrder") or 0))
                    if updates:
                        updates.append("updated_at = CURRENT_TIMESTAMP")
                        params.append(eid)
                        cursor.execute(f"UPDATE custom_entries SET {', '.join(updates)} WHERE id = ?", tuple(params))
                        conn.commit()
                    cursor.execute("SELECT * FROM custom_entries WHERE id = ?", (eid,))
                    handler.send_json({"success": True, "entry": _serialize_custom_entry(cursor.fetchone())})
                    return True
                if method == "DELETE":
                    cursor.execute("DELETE FROM entity_references WHERE library_project_id = ? AND ((source_type = 'custom' AND source_id = ?) OR (target_type = 'custom' AND target_id = ?))", (lib_id, eid, eid))
                    cursor.execute("DELETE FROM custom_entries WHERE id = ?", (eid,))
                    conn.commit()
                    handler.send_json({"success": True})
                    return True

        # --------------------------------------------------------------
        # UNIFIED CROSS-REFERENCES (any entity <-> any entity)
        # --------------------------------------------------------------
        elif resource == "references":
            if len(segments) == 2:
                if method == "GET":
                    src_type = (query.get("sourceType", [""])[0] or "").strip()
                    src_id = (query.get("sourceId", [""])[0] or "").strip()
                    if src_type and src_id:
                        cursor.execute(
                            """
                            SELECT * FROM entity_references
                            WHERE library_project_id = ? AND user_id = ?
                              AND ((source_type = ? AND source_id = ?) OR (target_type = ? AND target_id = ?))
                            ORDER BY created_at ASC
                            """,
                            (lib_id, user_id, src_type, src_id, src_type, src_id),
                        )
                    else:
                        cursor.execute(
                            "SELECT * FROM entity_references WHERE library_project_id = ? AND user_id = ? ORDER BY created_at ASC",
                            (lib_id, user_id),
                        )
                    refs = []
                    for r in cursor.fetchall():
                        refs.append({
                            "id": r["id"],
                            "sourceType": r["source_type"],
                            "sourceId": r["source_id"],
                            "targetType": r["target_type"],
                            "targetId": r["target_id"],
                            "description": r["description"] or "",
                        })
                    handler.send_json({"references": refs})
                    return True
                if method == "POST":
                    src_type = (body.get("sourceType") or "").strip()
                    src_id = (body.get("sourceId") or "").strip()
                    tgt_type = (body.get("targetType") or "").strip()
                    tgt_id = (body.get("targetId") or "").strip()
                    desc = (body.get("description") or "").strip()
                    if not (src_type and src_id and tgt_type and tgt_id):
                        handler.send_json({"error": "sourceType, sourceId, targetType, targetId are required"}, status=400)
                        return True
                    rid = "xref_" + secrets.token_hex(6)
                    cursor.execute(
                        """
                        INSERT INTO entity_references (id, user_id, library_project_id, source_type, source_id, target_type, target_id, description)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (rid, user_id, lib_id, src_type, src_id, tgt_type, tgt_id, desc),
                    )
                    conn.commit()
                    handler.send_json({
                        "success": True,
                        "reference": {
                            "id": rid,
                            "sourceType": src_type,
                            "sourceId": src_id,
                            "targetType": tgt_type,
                            "targetId": tgt_id,
                            "description": desc,
                        },
                    })
                    return True
            elif len(segments) == 3 and method == "DELETE":
                rid = segments[2]
                cursor.execute("DELETE FROM entity_references WHERE id = ? AND library_project_id = ? AND user_id = ?", (rid, lib_id, user_id))
                conn.commit()
                handler.send_json({"success": True})
                return True

    handler.send_json({"error": "Unknown library endpoint"}, status=404)
    return True


def _serialize_custom_entry(r):
    return {
        "id": r["id"],
        "libraryProjectId": r["library_project_id"],
        "tabKey": r["tab_key"],
        "sectionId": r["section_id"] or "",
        "title": r["title"],
        "shortDescription": r["short_description"] or "",
        "content": r["content"] or "",
        "imageUrl": r["image_url"] or "",
        "customFields": _parse_json(r["custom_fields_json"], []),
        "sortOrder": r["sort_order"] or 0,
        "createdAt": r["created_at"],
        "updatedAt": r["updated_at"],
    }


def _serialize_character(r):
    return {
        "id": r["id"],
        "libraryProjectId": r["library_project_id"],
        "name": r["name"],
        "aliases": r["aliases"] or "",
        "age": r["age"] or "",
        "role": r["role"] or "",
        "occupation": r["occupation"] or "",
        "shortDescription": r["short_description"] or "",
        "appearance": _parse_json(r["appearance_json"], {}),
        "personality": _parse_json(r["personality_json"], {}),
        "narrative": _parse_json(r["narrative_json"], {}),
        "customFields": _parse_json(r["custom_fields_json"], []),
        "portraitUrl": r["portrait_url"] or "",
        "sectionId": r["section_id"] if "section_id" in r.keys() else "",
        "sortOrder": (r["sort_order"] or 0) if "sort_order" in r.keys() else 0,
        "createdAt": r["created_at"],
        "updatedAt": r["updated_at"],
    }


def _serialize_world_entry(r):
    return {
        "id": r["id"],
        "libraryProjectId": r["library_project_id"],
        "name": r["name"],
        "category": r["category"] or "Locations",
        "shortDescription": r["short_description"] or "",
        "content": r["content"] or "",
        "imageUrl": r["image_url"] or "",
        "sectionId": r["section_id"] if "section_id" in r.keys() else "",
        "sortOrder": (r["sort_order"] or 0) if "sort_order" in r.keys() else 0,
        "customFields": _parse_json(r["custom_fields_json"] if "custom_fields_json" in r.keys() else "[]", []),
        "tags": _parse_json(r["tags_json"], []),
        "createdAt": r["created_at"],
        "updatedAt": r["updated_at"],
    }


def _serialize_timeline_event(r):
    return {
        "id": r["id"],
        "libraryProjectId": r["library_project_id"],
        "title": r["title"],
        "description": r["description"] or "",
        "dateLabel": r["date_label"] or "",
        "endDateLabel": r["end_date_label"] or "",
        "sortOrder": r["sort_order"] or 0,
        "characterIds": _parse_json(r["character_ids_json"], []),
        "locationIds": _parse_json(r["location_ids_json"], []),
        "worldIds": _parse_json(r["world_ids_json"], []),
        "notes": r["notes"] or "",
        "createdAt": r["created_at"],
        "updatedAt": r["updated_at"],
    }


def _serialize_inspiration_item(r):
    return {
        "id": r["id"],
        "libraryProjectId": r["library_project_id"],
        "itemType": r["item_type"] or "note",
        "title": r["title"] or "",
        "description": r["description"] or "",
        "url": r["url"] or "",
        "filePath": r["file_path"] or "",
        "tags": _parse_json(r["tags_json"], []),
        "createdAt": r["created_at"],
        "updatedAt": r["updated_at"],
    }


def _serialize_note(r):
    return {
        "id": r["id"],
        "libraryProjectId": r["library_project_id"],
        "title": r["title"],
        "content": r["content"] or "",
        "tags": _parse_json(r["tags_json"], []),
        "createdAt": r["created_at"],
        "updatedAt": r["updated_at"],
    }
