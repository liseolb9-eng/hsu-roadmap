import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { createApp } from "./app.ts";
import { openDb } from "./db.ts";

const root = join(import.meta.dirname, "..");
const DB = process.env.DB_PATH ?? join(root, "storage/app.db");
const PORT = Number(process.env.PORT ?? 8787);
const adminKey = process.env.ADMIN_KEY || randomBytes(12).toString("base64url");
const db = openDb(DB);

// 하루 한 번 데이터베이스 사본을 만들고 최근 7개만 남긴다
const dir = join(dirname(DB), "backup");
function backup() {
  mkdirSync(dir, { recursive: true });
  const f = join(dir, `app-${new Date().toISOString().slice(0, 10)}.db`);
  if (!existsSync(f)) db.raw.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
  readdirSync(dir).filter((x) => /^app-\d{4}-\d\d-\d\d\.db$/.test(x)).sort().slice(0, -7).forEach((x) => unlinkSync(join(dir, x)));
}
backup();
setInterval(() => { try { backup(); } catch (e) { console.error("백업 실패", e); } }, 3600_000).unref();

const server = createApp({ db, adminKey, dist: join(root, "dist"), secure: process.env.COOKIE_SECURE === "1" });
server.listen(PORT, () => {
  console.log(`http://localhost:${PORT}`);
  if (!process.env.ADMIN_KEY) console.log(`관리자 키(이번 실행에만 유효): ${adminKey}  → /#/admin`);
});
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { server.close(() => { db.close(); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
