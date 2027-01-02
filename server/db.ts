import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDb(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;
    CREATE TABLE IF NOT EXISTS users(
      id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, student_id TEXT, pw_hash TEXT, now TEXT NOT NULL DEFAULT '1-1',
      record TEXT NOT NULL DEFAULT '[]', version INTEGER NOT NULL DEFAULT 1,
      created INTEGER NOT NULL, seen INTEGER NOT NULL, demo INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS roadmaps(
      id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, career TEXT NOT NULL DEFAULT '', track1 TEXT NOT NULL DEFAULT '', track2 TEXT NOT NULL DEFAULT '',
      items TEXT NOT NULL DEFAULT '[]', after TEXT NOT NULL DEFAULT '', goals TEXT NOT NULL DEFAULT '{}',
      version INTEGER NOT NULL DEFAULT 1, rep INTEGER NOT NULL DEFAULT 0, public INTEGER NOT NULL DEFAULT 0,
      badge TEXT NOT NULL DEFAULT '', imports INTEGER NOT NULL DEFAULT 0, demo INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL, updated INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS roadmaps_user ON roadmaps(user_id);
    CREATE INDEX IF NOT EXISTS roadmaps_public ON roadmaps(public, badge, imports, updated);
    CREATE TABLE IF NOT EXISTS notes(
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, data TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL, PRIMARY KEY(user_id, key)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS advisors(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE,
      active INTEGER NOT NULL DEFAULT 1, demo INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS advisor_sessions(token_hash TEXT PRIMARY KEY, advisor_id TEXT NOT NULL REFERENCES advisors(id) ON DELETE CASCADE, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS letters(
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, advisor_id TEXT NOT NULL REFERENCES advisors(id) ON DELETE CASCADE,
      name TEXT NOT NULL, title TEXT NOT NULL, data TEXT NOT NULL, sent INTEGER NOT NULL, opened INTEGER NOT NULL DEFAULT 0,
      reply TEXT NOT NULL DEFAULT '', replied INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS letters_user ON letters(user_id);
    CREATE INDEX IF NOT EXISTS letters_advisor ON letters(advisor_id);
    CREATE TABLE IF NOT EXISTS events(day TEXT NOT NULL, name TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(day, name));
  `);
  // 기존 DB 파일에 학번·비밀번호 컬럼이 없으면 무중단 마이그레이션으로 추가한다
  const cols = new Set((db.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name));
  if (!cols.has("student_id")) db.exec("ALTER TABLE users ADD COLUMN student_id TEXT");
  if (!cols.has("pw_hash")) db.exec("ALTER TABLE users ADD COLUMN pw_hash TEXT");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_student_id ON users(student_id) WHERE student_id IS NOT NULL");
  const cache = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
  const st = (sql: string) => { let s = cache.get(sql); if (!s) cache.set(sql, (s = db.prepare(sql))); return s; };
  return {
    raw: db,
    get: <T>(sql: string, ...a: SQLInputValue[]) => st(sql).get(...a) as T | undefined,
    all: <T>(sql: string, ...a: SQLInputValue[]) => st(sql).all(...a) as T[],
    run: (sql: string, ...a: SQLInputValue[]) => st(sql).run(...a),
    tx<T>(fn: () => T): T { db.exec("BEGIN IMMEDIATE"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } },
    close: () => { cache.clear(); db.close(); },
  };
}
export type Db = ReturnType<typeof openDb>;
