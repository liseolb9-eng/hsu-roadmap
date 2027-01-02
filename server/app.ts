import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { gzipSync } from "node:zlib";
import catalogJson from "../data/catalog.json" with { type: "json" };
import { SEMS, type Catalog, type Item } from "../shared/types.ts";
import { LIMIT } from "../shared/note.ts";
import { LETTER, hideGrades, homeName, type LetterDoc } from "../shared/advisor.ts";
import type { Db } from "./db.ts";
import { HttpError, cleanGoals, cleanItems, cleanNote, text } from "./validate.ts";

const catalog = catalogJson as unknown as Catalog;
const trackName = new Map(catalog.tracks.map((t) => [t.id, t.name]));
const BADGES = ["졸업생", "추천", "우수"], COUNTED = ["초안 만들기", "다음 학기 맞추기", "비교과 고르기", "비교과 채우기", "선배 활동 담기", "학점 배분", "문 열어두기", "성적 붙여넣기", "트랙 추천", "트랙 비교", "트랙 바꿔보기", "학기 마치기", "로드맵 공개", "포트폴리오 저장", "과목 기록", "면접 노트 저장"];
const DAY = 86400_000, MIN_GROUP = 5, MAX_BODY = 400_000, MAX_NOTES = 3_000_000;
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const ALPHA = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
export const newCode = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ALPHA[randomInt(ALPHA.length)]).join("")).join("-");
const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const codeHash = (code: string) => sha("code:" + normCode(code));
const normStudentId = (v: unknown) => text(v, 20).replace(/\s+/g, "");
const validStudentId = (s: string) => /^\d{6,10}$/.test(s);
const hashPassword = (pw: string) => {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pw, salt, 64).toString("hex")}`;
};
const verifyPassword = (pw: string, stored: string | null | undefined) => {
  if (!stored || !stored.includes(":")) return false;
  const [salt, hex] = stored.split(":");
  if (!salt || !hex) return false;
  const a = Buffer.from(hex, "hex"), b = scryptSync(pw, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
};

interface UserRow { id: string; student_id: string | null; pw_hash?: string | null; now: string; record: string; version: number; seen: number }
interface AdvisorRow { id: string; name: string; unit: string; demo: number }
interface LetterRow { id: string; user_id: string; advisor_id: string; name: string; title: string; data: string; sent: number; opened: number; reply: string; replied: number; seen: number }
interface MapRow { id: string; user_id: string | null; title: string; career: string; track1: string; track2: string; items: string; after: string; goals: string; version: number; rep: number; public: number; badge: string; imports: number; demo: number; created: number; updated: number }

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon" };

export function createApp({ db, adminKey, dist, secure = false }: { db: Db; adminKey: string; dist?: string; secure?: boolean }) {
  const files = new Map<string, { body: Buffer; gz?: Buffer; type: string; immutable: boolean }>();
  const walk = (d: string) => readdirSync(d).forEach((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) return walk(p);
    const type = TYPES[extname(p)] ?? "application/octet-stream", body = readFileSync(p);
    const zip = /text|json|svg/.test(type) && body.length > 1000;
    // 윈도우는 경로를 \ 로 나누므로 주소에 맞게 / 로 바꾼다
    files.set("/" + relative(dist!, p).replaceAll("\\", "/"), { body, gz: zip ? gzipSync(body) : undefined, type, immutable: p.includes("assets") });
  });
  if (dist && existsSync(dist)) walk(dist);

  const adminToken = sha("admin:" + adminKey + randomUUID());
  let adminFails: number[] = [];
  const authFails = new Map<string, number[]>();
  let statsCache: { at: number; data: unknown } | null = null;
  const day = (t = Date.now()) => new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
  // 누가 했는지는 남기지 않고 날짜별 횟수만 센다
  const count = (name: string) => { db.run("INSERT INTO events VALUES(?,?,1) ON CONFLICT(day,name) DO UPDATE SET count=count+1", day(), name); };

  const cookies = (req: IncomingMessage) => Object.fromEntries((req.headers.cookie ?? "").split(";").map((c) => c.trim().split("=")).filter((p) => p.length === 2));
  const setCookie = (res: ServerResponse, name: string, value: string, days: number) => res.appendHeader("Set-Cookie", `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86400}${secure ? "; Secure" : ""}`);
  const maybeUserOf = (req: IncomingMessage): UserRow | undefined => {
    const t = cookies(req).sid;
    return t ? db.get<UserRow>("SELECT u.id,u.student_id,u.now,u.record,u.version,u.seen FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?", sha(t)) : undefined;
  };
  const userOf = (req: IncomingMessage): UserRow => {
    const u = maybeUserOf(req);
    if (!u) throw new HttpError(401, "로그인이 필요해요.");
    if (day(u.seen) !== day()) count("방문한 학생");
    if (Date.now() - u.seen > 3600_000 || day(u.seen) !== day()) db.run("UPDATE users SET seen=? WHERE id=?", Date.now(), u.id);
    return u;
  };
  const admin = (req: IncomingMessage) => { if (cookies(req).adm !== adminToken) throw new HttpError(401, "관리자 로그인이 필요해요."); };
  const advisorOf = (req: IncomingMessage): AdvisorRow => {
    const t = cookies(req).adv, a = t && db.get<AdvisorRow>("SELECT a.id,a.name,a.unit,a.demo FROM advisor_sessions s JOIN advisors a ON a.id=s.advisor_id WHERE s.token_hash=? AND a.active=1", sha(t));
    if (!a) throw new HttpError(401, "교수님 코드를 입력해 주세요.");
    return a;
  };
  const login = (res: ServerResponse, userId: string) => { const t = randomBytes(24).toString("base64url"); db.run("INSERT INTO sessions VALUES(?,?,?)", sha(t), userId, Date.now()); setCookie(res, "sid", t, 400); };
  const body = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
    if (!/^application\/json/.test(req.headers["content-type"] ?? "")) throw new HttpError(415, "JSON 요청만 받을 수 있어요.");
    if (Number(req.headers["content-length"]) > MAX_BODY) throw new HttpError(413, "저장할 내용이 너무 커요.");
    const parts: Buffer[] = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > MAX_BODY) throw new HttpError(413, "저장할 내용이 너무 커요."); parts.push(c); }
    try { const v = JSON.parse(Buffer.concat(parts).toString() || "{}"); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch { /* 아래에서 처리 */ }
    throw new HttpError(400, "요청 형식이 맞지 않아요.");
  };
  const track = (v: unknown) => (typeof v === "string" && (v === "" || trackName.has(v)) ? v : "");
  const sem = (v: unknown) => (SEMS.includes(v as string) ? (v as string) : "1-1");
  const mapOut = (r: MapRow) => ({ id: r.id, title: r.title, career: r.career, track1: r.track1, track2: r.track2, items: JSON.parse(r.items), after: r.after, goals: JSON.parse(r.goals), version: r.version, rep: !!r.rep, public: !!r.public, badge: r.badge, imports: r.imports, updated: r.updated });
  // tag는 저장하지 못한 내용을 다른 계정에 되살리지 않으려고 기기에서 견주는 값이다
  const meOut = (u: UserRow) => ({ tag: sha("tag:" + u.id).slice(0, 12), studentId: u.student_id ?? null, now: u.now, record: JSON.parse(u.record), version: u.version, roadmaps: db.all<MapRow>("SELECT * FROM roadmaps WHERE user_id=? ORDER BY rep DESC, created", u.id).map(mapOut) });
  const mapIn = (b: Record<string, unknown>) => ({ title: text(b.title, 60).trim() || "내 로드맵", career: text(b.career, 60).trim(), track1: track(b.track1), track2: track(b.track2), items: JSON.stringify(cleanItems(b.items ?? [], null).filter((i) => !i.done)), after: text(b.after, 3000), goals: JSON.stringify(cleanGoals(b.goals)) });
  const card = (r: MapRow) => ({ id: r.id, title: r.title, career: r.career, track1: r.track1, track2: r.track2, badge: r.badge, imports: r.imports, demo: !!r.demo, updated: r.updated });

  type Handler = (req: IncomingMessage, res: ServerResponse, p: string[], q: URLSearchParams) => unknown;
  const routes: [string, RegExp, Handler][] = [
    ["GET", /^\/api\/health$/, () => ({ ok: true, users: db.get<{ n: number }>("SELECT count(*) n FROM users")!.n })],
    ["POST", /^\/api\/auth\/register$/, async (req, res) => {
      const b = await body(req);
      const studentId = normStudentId(b.studentId);
      const password = text(b.password, 100);
      if (!validStudentId(studentId)) throw new HttpError(400, "학번은 숫자 6~10자리로 입력해 주세요. (예: 2612345)");
      if (password.length < 4) throw new HttpError(400, "비밀번호는 4자 이상으로 입력해 주세요.");
      if (db.get("SELECT 1 FROM users WHERE student_id=?", studentId)) throw new HttpError(409, "이미 등록된 학번이에요. 로그인 탭에서 로그인해 주세요.");
      const pwHash = hashPassword(password);
      const guest = maybeUserOf(req);
      if (guest && !guest.student_id) {
        // 비로그인 상태로 만들던 로드맵이 있으면 그대로 학번 계정에 연결한다
        db.run("UPDATE users SET student_id=?, pw_hash=?, seen=? WHERE id=?", studentId, pwHash, Date.now(), guest.id);
        return { me: meOut(db.get<UserRow>("SELECT * FROM users WHERE id=?", guest.id)!) };
      }
      const id = randomUUID(), code = newCode(), now = Date.now();
      db.tx(() => {
        db.run("INSERT INTO users(id,code_hash,student_id,pw_hash,now,created,seen) VALUES(?,?,?,?,?,?,?)", id, codeHash(code), studentId, pwHash, sem(b.now), now, now);
        login(res, id);
        count("가입");
        count("방문한 학생");
      });
      return { me: meOut(db.get<UserRow>("SELECT * FROM users WHERE id=?", id)!) };
    }],
    ["POST", /^\/api\/auth\/login$/, async (req, res) => {
      const b = await body(req);
      const studentId = normStudentId(b.studentId);
      const password = text(b.password, 100);
      if (!validStudentId(studentId) || !password) throw new HttpError(400, "학번과 비밀번호를 모두 입력해 주세요.");
      const t = Date.now();
      const fails = (authFails.get(studentId) ?? []).filter((x) => t - x < 60_000);
      if (fails.length >= 10) throw new HttpError(429, "로그인 시도가 많아요. 1분 뒤에 다시 시도해 주세요.");
      const u = db.get<UserRow>("SELECT * FROM users WHERE student_id=?", studentId);
      if (!u || !verifyPassword(password, u.pw_hash)) {
        fails.push(t);
        authFails.set(studentId, fails);
        throw new HttpError(401, "학번 또는 비밀번호가 맞지 않아요.");
      }
      authFails.delete(studentId);
      db.run("UPDATE users SET seen=? WHERE id=?", t, u.id);
      login(res, u.id);
      return { me: meOut(u) };
    }],
    ["POST", /^\/api\/session$/, async (req, res) => {
      const b = await body(req);
      const id = randomUUID(), code = newCode(), now = Date.now();
      db.tx(() => { db.run("INSERT INTO users(id,code_hash,now,created,seen) VALUES(?,?,?,?,?)", id, codeHash(code), sem(b.now), now, now); login(res, id); count("가입"); count("방문한 학생"); });
      return { code, me: meOut(db.get<UserRow>("SELECT * FROM users WHERE id=?", id)!) };
    }],
    ["POST", /^\/api\/session\/resume$/, async (req, res) => {
      const b = await body(req);
      const u = db.get<UserRow>("SELECT * FROM users WHERE code_hash=?", codeHash(text(b.code, 40)));
      if (!u) throw new HttpError(404, "이어하기 코드를 찾을 수 없어요. 글자를 다시 확인해 주세요.");
      login(res, u.id);
      return { me: meOut(u) };
    }],
    ["POST", /^\/api\/session\/end$/, async (req, res) => { await body(req); const t = cookies(req).sid; if (t) db.run("DELETE FROM sessions WHERE token_hash=?", sha(t)); setCookie(res, "sid", "", 0); return {}; }],
    ["GET", /^\/api\/me$/, (req) => meOut(userOf(req))],
    ["PUT", /^\/api\/me$/, async (req) => {
      const u = userOf(req), b = await body(req);
      const record = JSON.stringify(cleanItems(b.record ?? [], true));
      const r = db.run("UPDATE users SET record=?, now=?, version=version+1 WHERE id=? AND version=?", record, sem(b.now), u.id, Number(b.version) || 0);
      if (!r.changes) throw new HttpError(409, "다른 기기에서 먼저 바뀌었어요. 최신 내용을 불러올게요.");
      return { version: Number(b.version) + 1 };
    }],
    ["POST", /^\/api\/me\/code$/, async (req) => { const u = userOf(req); await body(req); const code = newCode(); db.run("UPDATE users SET code_hash=? WHERE id=?", codeHash(code), u.id); return { code }; }],
    ["DELETE", /^\/api\/me$/, async (req, res) => { const u = userOf(req); await body(req); db.run("DELETE FROM users WHERE id=?", u.id); setCookie(res, "sid", "", 0); return {}; }],
    ["POST", /^\/api\/roadmaps$/, async (req) => {
      const u = userOf(req), m = mapIn(await body(req));
      const n = db.get<{ n: number }>("SELECT count(*) n FROM roadmaps WHERE user_id=?", u.id)!.n;
      if (n >= 10) throw new HttpError(400, "로드맵은 10개까지 만들 수 있어요. 쓰지 않는 로드맵을 지워 주세요.");
      const id = randomBytes(9).toString("base64url"), t = Date.now();
      db.run("INSERT INTO roadmaps(id,user_id,title,career,track1,track2,items,after,goals,rep,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", id, u.id, m.title, m.career, m.track1, m.track2, m.items, m.after, m.goals, n ? 0 : 1, t, t);
      count("로드맵 만들기");
      return mapOut(db.get<MapRow>("SELECT * FROM roadmaps WHERE id=?", id)!);
    }],
    ["PUT", /^\/api\/roadmaps\/([\w-]+)$/, async (req, _res, [id]) => {
      const u = userOf(req), b = await body(req), m = mapIn(b);
      if (!db.get("SELECT 1 FROM roadmaps WHERE id=? AND user_id=?", id, u.id)) throw new HttpError(404, "로드맵을 찾을 수 없어요.");
      const r = db.run("UPDATE roadmaps SET title=?,career=?,track1=?,track2=?,items=?,after=?,goals=?,public=?,version=version+1,updated=? WHERE id=? AND user_id=? AND version=?", m.title, m.career, m.track1, m.track2, m.items, m.after, m.goals, b.public === true ? 1 : 0, Date.now(), id, u.id, Number(b.version) || 0);
      if (!r.changes) throw new HttpError(409, "다른 기기에서 먼저 바뀌었어요. 최신 내용을 불러올게요.");
      return { version: Number(b.version) + 1 };
    }],
    ["POST", /^\/api\/roadmaps\/([\w-]+)\/rep$/, async (req, _res, [id]) => {
      const u = userOf(req); await body(req);
      if (!db.get("SELECT 1 FROM roadmaps WHERE id=? AND user_id=?", id, u.id)) throw new HttpError(404, "로드맵을 찾을 수 없어요.");
      db.run("UPDATE roadmaps SET rep=(id=?) WHERE user_id=?", id, u.id);
      return {};
    }],
    ["DELETE", /^\/api\/roadmaps\/([\w-]+)$/, async (req, _res, [id]) => {
      const u = userOf(req); await body(req);
      db.tx(() => {
        db.run("DELETE FROM roadmaps WHERE id=? AND user_id=?", id, u.id);
        if (!db.get("SELECT 1 FROM roadmaps WHERE user_id=? AND rep=1", u.id)) db.run("UPDATE roadmaps SET rep=1 WHERE id=(SELECT id FROM roadmaps WHERE user_id=? ORDER BY created LIMIT 1)", u.id);
      });
      return {};
    }],
    // 과목 기록은 본인만 읽고 쓴다. 공개 로드맵, 관리자 화면, 통계 어디에도 넣지 않는다
    ["GET", /^\/api\/notes$/, (req) => ({ notes: db.all<{ data: string; version: number }>("SELECT data,version FROM notes WHERE user_id=?", userOf(req).id).map((r) => ({ ...JSON.parse(r.data), version: r.version })) })],
    ["PUT", /^\/api\/notes$/, async (req) => {
      const u = userOf(req), b = await body(req), n = cleanNote(b.note), data = JSON.stringify(n), v = Number(b.version) || 0;
      const sum = db.get<{ n: number; size: number | null }>("SELECT count(*) n, sum(length(data)) size FROM notes WHERE user_id=? AND key<>?", u.id, n.key)!;
      if (sum.n >= LIMIT.notes || (sum.size ?? 0) + data.length > MAX_NOTES) throw new HttpError(400, "기록을 더 저장할 자리가 없어요. 쓰지 않는 기록을 지워 주세요.");
      const r = v ? db.run("UPDATE notes SET data=?, version=version+1, updated=? WHERE user_id=? AND key=? AND version=?", data, Date.now(), u.id, n.key, v) : db.run("INSERT OR IGNORE INTO notes VALUES(?,?,?,1,?)", u.id, n.key, data, Date.now());
      if (!r.changes) throw new HttpError(409, "다른 기기에서 먼저 바뀌었어요.");
      return { version: v + 1 };
    }],
    ["DELETE", /^\/api\/notes$/, async (req) => { const u = userOf(req), b = await body(req); db.run("DELETE FROM notes WHERE user_id=? AND key=?", u.id, text(b.key, 90)); return {}; }],
    // 상담용 로드맵은 학생이 고른 교수 한 명만 읽는다. 관리자 화면과 통계에는 내용을 넣지 않는다
    ["GET", /^\/api\/advisors$/, (req) => { userOf(req); return { list: db.all<AdvisorRow>("SELECT id,name,unit,demo FROM advisors WHERE active=1 ORDER BY name").map((a) => ({ ...a, demo: !!a.demo })) }; }],
    ["GET", /^\/api\/letters$/, (req) => ({ list: db.all<LetterRow & { advisor: string; unit: string }>("SELECT l.*, a.name advisor, a.unit FROM letters l JOIN advisors a ON a.id=l.advisor_id WHERE l.user_id=? ORDER BY max(l.sent,l.replied) DESC", userOf(req).id).map((l) => ({ id: l.id, advisorId: l.advisor_id, advisor: l.advisor, unit: l.unit, title: l.title, sent: l.sent, opened: !!l.opened, reply: l.reply, replied: l.replied, seen: !!l.seen })) })],
    ["POST", /^\/api\/letters$/, async (req) => {
      const u = userOf(req), b = await body(req), name = text(b.name, LETTER.name).trim(), to = text(b.advisorId, 40), gpa = b.gpa === true;
      if (!name) throw new HttpError(400, "교수님이 알아볼 수 있게 이름을 적어 주세요.");
      if (!db.get("SELECT 1 FROM advisors WHERE id=? AND active=1", to)) throw new HttpError(404, "지금은 이 교수님께 보낼 수 없어요. 목록에서 다시 골라 주세요.");
      const items = cleanItems(b.items ?? [], null);
      const doc: LetterDoc = { now: sem(b.now), career: text(b.career, 60).trim(), track1: track(b.track1), track2: track(b.track2), items: gpa ? items : hideGrades(items), after: text(b.after, 3000), why: text(b.why, 500), ask: text(b.ask, LETTER.ask), gpa };
      const title = text(b.title, 60).trim() || "내 로드맵", data = JSON.stringify(doc), t = Date.now();
      return db.tx(() => {
        // 아직 답이 없는 교수에게 다시 보내면 새 내용으로 바꾼다
        const old = db.get<{ id: string }>("SELECT id FROM letters WHERE user_id=? AND advisor_id=? AND reply=''", u.id, to);
        if (old) { db.run("UPDATE letters SET name=?,title=?,data=?,sent=?,opened=0 WHERE id=?", name, title, data, t, old.id); return { id: old.id }; }
        if (db.get<{ n: number }>("SELECT count(*) n FROM letters WHERE user_id=?", u.id)!.n >= LETTER.max) throw new HttpError(400, `보낸 기록은 ${LETTER.max}개까지 남길 수 있어요. 지난 기록을 지워 주세요.`);
        const id = randomUUID();
        db.run("INSERT INTO letters(id,user_id,advisor_id,name,title,data,sent) VALUES(?,?,?,?,?,?,?)", id, u.id, to, name, title, data, t);
        count("교수님께 보내기");
        return { id };
      });
    }],
    ["POST", /^\/api\/letters\/([\w-]+)\/seen$/, async (req, _res, [id]) => { const u = userOf(req); await body(req); db.run("UPDATE letters SET seen=1 WHERE id=? AND user_id=? AND replied>0", id, u.id); return {}; }],
    ["DELETE", /^\/api\/letters\/([\w-]+)$/, async (req, _res, [id]) => { const u = userOf(req); await body(req); db.run("DELETE FROM letters WHERE id=? AND user_id=?", id, u.id); return {}; }],
    ["POST", /^\/api\/advisor\/login$/, async (req, res) => {
      const b = await body(req), a = db.get<{ id: string }>("SELECT id FROM advisors WHERE code_hash=? AND active=1", codeHash(text(b.code, 40)));
      if (!a) throw new HttpError(404, "교수님 코드를 찾을 수 없어요. 글자를 다시 확인해 주세요.");
      const t = randomBytes(24).toString("base64url");
      db.run("INSERT INTO advisor_sessions VALUES(?,?,?)", sha(t), a.id, Date.now());
      setCookie(res, "adv", t, 120);
      return {};
    }],
    ["POST", /^\/api\/advisor\/end$/, async (req, res) => { await body(req); const t = cookies(req).adv; if (t) db.run("DELETE FROM advisor_sessions WHERE token_hash=?", sha(t)); setCookie(res, "adv", "", 0); return {}; }],
    ["GET", /^\/api\/advisor$/, (req) => {
      const a = advisorOf(req);
      return { name: a.name, unit: a.unit, demo: !!a.demo, list: db.all<LetterRow>("SELECT * FROM letters WHERE advisor_id=? ORDER BY replied>0, sent DESC", a.id).map((l) => { const d = JSON.parse(l.data) as LetterDoc; return { id: l.id, name: l.name, now: d.now, career: d.career, track1: d.track1, track2: d.track2, sent: l.sent, opened: !!l.opened, replied: l.replied }; }) };
    }],
    ["POST", /^\/api\/advisor\/letters\/([\w-]+)\/open$/, async (req, _res, [id]) => {
      const a = advisorOf(req); await body(req);
      const l = db.get<LetterRow>("SELECT * FROM letters WHERE id=? AND advisor_id=?", id, a.id);
      if (!l) throw new HttpError(404, "학생이 보낸 것을 거두었거나 없는 로드맵이에요.");
      if (!l.opened) db.run("UPDATE letters SET opened=1 WHERE id=?", id);
      return { id: l.id, name: l.name, title: l.title, sent: l.sent, reply: l.reply, replied: l.replied, doc: JSON.parse(l.data) };
    }],
    ["POST", /^\/api\/advisor\/letters\/([\w-]+)\/reply$/, async (req, _res, [id]) => {
      const a = advisorOf(req), b = await body(req), reply = text(b.reply, LETTER.reply).trim(), t = Date.now();
      if (!reply) throw new HttpError(400, "피드백을 적어 주세요.");
      const l = db.get<LetterRow>("SELECT * FROM letters WHERE id=? AND advisor_id=?", id, a.id);
      if (!l) throw new HttpError(404, "학생이 보낸 것을 거두었거나 없는 로드맵이에요.");
      // 읽는 사이 학생이 새로 보냈으면 옛 내용에 답하지 않게 한다
      if (l.sent !== b.sent) throw new HttpError(409, "그사이 학생이 로드맵을 새로 보냈어요. 새 내용을 불러올게요.");
      db.run("UPDATE letters SET reply=?, replied=?, seen=0 WHERE id=?", reply, t, id);
      if (!l.replied) count("교수님 피드백");
      return { replied: t };
    }],
    ["GET", /^\/api\/explore$/, (_req, _res, _p, q) => {
      const t = track(q.get("track")), badge = BADGES.includes(q.get("badge") ?? "") ? q.get("badge")! : "", word = text(q.get("q"), 40).trim(), page = Math.max(0, Math.min(200, Math.trunc(Number(q.get("page"))) || 0));
      // 검색어는 제목·진로뿐 아니라 트랙 이름에서도 찾는다
      const like = `%${word.replace(/[\\%_]/g, "\\$&")}%`;
      const named = word ? catalog.tracks.filter((x) => x.name.includes(word)).map((x) => x.id) : [];
      const inList = named.length ? ` OR track1 IN (${named.map(() => "?")}) OR track2 IN (${named.map(() => "?")})` : "";
      const where = `public=1${badge ? " AND badge=?" : ""}${t ? " AND (track1=? OR track2=?)" : ""}${word ? ` AND (title LIKE ? ESCAPE '\\' OR career LIKE ? ESCAPE '\\'${inList})` : ""}`;
      const args = [...(badge ? [badge] : []), ...(t ? [t, t] : []), ...(word ? [like, like, ...named, ...named] : [])];
      const rows = db.all<MapRow>(`SELECT id,title,career,track1,track2,badge,imports,demo,updated FROM roadmaps WHERE ${where} ORDER BY badge='', badge<>'졸업생', imports DESC, updated DESC LIMIT 25 OFFSET ?`, ...args, page * 24);
      return { list: rows.slice(0, 24).map(card), more: rows.length > 24 };
    }],
    ["GET", /^\/api\/explore\/([\w-]+)$/, (_req, _res, [id]) => {
      const r = db.get<MapRow & { record: string | null }>("SELECT r.*, u.record FROM roadmaps r LEFT JOIN users u ON u.id=r.user_id WHERE r.id=? AND r.public=1", id);
      if (!r) throw new HttpError(404, "공개가 끝났거나 없는 로드맵이에요.");
      // 성적과 이수 여부, 학기 목표는 내보내지 않는다
      const items = ([...JSON.parse(r.record ?? "[]"), ...JSON.parse(r.items)] as Item[]).map(({ done: _d, grade: _g, ...i }) => i);
      return { ...card(r), items, after: r.after };
    }],
    ["POST", /^\/api\/explore\/([\w-]+)\/import$/, async (req, _res, [id]) => { userOf(req); await body(req); db.run("UPDATE roadmaps SET imports=imports+1 WHERE id=? AND public=1", id); count("로드맵 가져오기"); return {}; }],
    ["GET", /^\/api\/insights\/pairs$/, () => ({ min: MIN_GROUP, pairs: db.all("SELECT min(track1,track2) a, max(track1,track2) b, count(*) n, max(demo) demo FROM roadmaps WHERE rep=1 AND track1<>'' AND track2<>'' GROUP BY 1,2 HAVING n>=? ORDER BY n DESC LIMIT 30", MIN_GROUP) })],
    ["POST", /^\/api\/count$/, async (req) => { const b = await body(req); if (COUNTED.includes(b.name as string)) count(b.name as string); return {}; }],
    ["POST", /^\/api\/admin\/login$/, async (req, res) => {
      const b = await body(req), t = Date.now();
      adminFails = adminFails.filter((x) => t - x < 60_000);
      if (adminFails.length >= 10) throw new HttpError(429, "로그인 시도가 많아요. 1분 뒤에 다시 해 주세요.");
      if (!timingSafeEqual(Buffer.from(sha(text(b.key, 200))), Buffer.from(sha(adminKey)))) { adminFails.push(t); throw new HttpError(401, "관리자 키가 맞지 않아요."); }
      setCookie(res, "adm", adminToken, 1);
      return {};
    }],
    ["GET", /^\/api\/admin\/stats$/, (req) => { admin(req); return stats(); }],
    ["GET", /^\/api\/admin\/roadmaps$/, (req, _res, _p, q) => {
      admin(req);
      const word = `%${text(q.get("q"), 40).replace(/[\\%_]/g, "\\$&")}%`;
      return { list: db.all<MapRow>("SELECT * FROM roadmaps WHERE public=1 AND (title LIKE ? ESCAPE '\\' OR career LIKE ? ESCAPE '\\') ORDER BY badge='', imports DESC, updated DESC LIMIT 100", word, word).map(card) };
    }],
    ["POST", /^\/api\/admin\/roadmaps\/([\w-]+)$/, async (req, _res, [id]) => {
      admin(req);
      const b = await body(req);
      if (b.hide) db.run("UPDATE roadmaps SET public=0, badge='' WHERE id=?", id);
      else db.run("UPDATE roadmaps SET badge=? WHERE id=?", BADGES.includes(b.badge as string) ? (b.badge as string) : "", id);
      return {};
    }],
    ["GET", /^\/api\/admin\/advisors$/, (req) => { admin(req); return { list: db.all<AdvisorRow & { got: number; done: number }>("SELECT a.id,a.name,a.unit,a.demo, count(l.id) got, count(CASE WHEN l.replied>0 THEN 1 END) done FROM advisors a LEFT JOIN letters l ON l.advisor_id=a.id WHERE a.active=1 GROUP BY a.id ORDER BY a.unit, a.name").map((a) => ({ ...a, demo: !!a.demo })) }; }],
    ["POST", /^\/api\/admin\/advisors$/, async (req) => {
      admin(req);
      const b = await body(req), list = (Array.isArray(b.list) ? b.list : []).map((x) => ({ name: text(x?.name, LETTER.name).trim(), unit: text(x?.unit, 12) }));
      if (!list.length || list.length > 500 || list.some((x) => !x.name || !homeName(x.unit))) throw new HttpError(400, "이름과 학부·학과를 확인해 주세요.");
      return { list: db.tx(() => list.map((x) => { const id = randomUUID(), code = newCode(); db.run("INSERT INTO advisors(id,name,unit,code_hash,created) VALUES(?,?,?,?,?)", id, x.name, x.unit, codeHash(code), Date.now()); return { id, ...x, code }; })) };
    }],
    ["POST", /^\/api\/admin\/advisors\/([\w-]+)$/, async (req, _res, [id]) => {
      admin(req);
      const b = await body(req), code = newCode();
      // 명단에서 빼도 학생이 받은 피드백은 남긴다. 코드를 바꾸면 이전 코드로 들어온 기기도 나가게 한다
      db.tx(() => { db.run(b.remove === true ? "UPDATE advisors SET active=0, code_hash=? WHERE id=?" : "UPDATE advisors SET code_hash=? WHERE id=?", codeHash(code), id); db.run("DELETE FROM advisor_sessions WHERE advisor_id=?", id); });
      return b.remove === true ? {} : { code };
    }],
    ["POST", /^\/api\/admin\/recommended$/, async (req) => {
      admin(req);
      const b = await body(req), m = mapIn(b), t = Date.now(), id = randomBytes(9).toString("base64url");
      if (!m.track1) throw new HttpError(400, "제1트랙 이름을 확인해 주세요.");
      db.run("INSERT INTO roadmaps(id,user_id,title,career,track1,track2,items,after,goals,public,badge,created,updated) VALUES(?,NULL,?,?,?,?,?,?,?,1,?,?,?)", id, m.title, m.career, m.track1, m.track2, m.items, m.after, m.goals, b.badge === "졸업생" ? "졸업생" : "추천", t, t);
      return { id };
    }],
    ["GET", /^\/api\/admin\/export\.csv$/, (req, res) => {
      admin(req);
      const s = stats(), q = (v: unknown) => { const x = String(v); return `"${(/^[=+\-@\t]/.test(x) ? "'" + x : x).replace(/"/g, '""')}"`; };
      const lines = [["구분", "항목", "값"], ...s.demand.map((d) => [`${d.sem} 수강 예정`, `${d.title} (${d.code})`, d.n]), ...s.pairs.map((p) => ["트랙 조합", `${p.a} + ${p.b}`, p.n]), ...s.tried.map((p) => ["만들어 본 조합", `${p.a} + ${p.b}`, p.n]), ...s.careers.map((c) => ["희망 진로", c.name, c.n]), ...s.now.map((c) => ["현재 학기", c.name, c.n]), ...s.events.map((e) => [`이용 ${e.day}`, e.name, e.count])];
      res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=roadmap-stats.csv", "Cache-Control": "no-store" });
      res.end("\ufeff" + lines.map((l) => l.map(q).join(",")).join("\r\n"));
      return undefined;
    }],
  ];

  interface Stats { totals: Record<string, number>; demand: { sem: string; code: string; title: string; n: number }[]; pairs: { a: string; b: string; n: number }[]; tried: { a: string; b: string; n: number; rep: number | null }[]; careers: { name: string; n: number }[]; now: { name: string; n: number }[]; events: { day: string; name: string; count: number }[]; min: number; demo: number }
  function stats(): Stats {
    if (statsCache && Date.now() - statsCache.at < 60_000) return statsCache.data as Stats;
    const n = (sql: string, ...a: (string | number)[]) => db.get<{ n: number }>(sql, ...a)!.n;
    // 대표 로드맵에서 각 학생의 다음 학기 계획만 모아 과목별 예상 수강 인원을 센다
    const demand = new Map<string, { sem: string; code: string; title: string; n: number }>();
    for (const r of db.raw.prepare("SELECT r.items, u.now FROM roadmaps r JOIN users u ON u.id=r.user_id WHERE r.rep=1").iterate() as Iterable<{ items: string; now: string }>) {
      const next = SEMS[SEMS.indexOf(r.now) + 1];
      if (!next) continue;
      for (const i of JSON.parse(r.items) as Item[]) if (i.kind === "course" && i.code && i.sem === next) {
        const k = next[2] + i.code, d = demand.get(k);
        if (d) d.n++; else demand.set(k, { sem: `${next[2]}학기`, code: i.code, title: i.title, n: 1 });
      }
    }
    const data: Stats = {
      min: MIN_GROUP, demo: n("SELECT count(*) n FROM users WHERE demo=1"),
      totals: { 이용자: n("SELECT count(*) n FROM users"), "최근 7일 이용자": n("SELECT count(*) n FROM users WHERE seen>?", Date.now() - 7 * DAY), 로드맵: n("SELECT count(*) n FROM roadmaps WHERE user_id IS NOT NULL"), "공개 로드맵": n("SELECT count(*) n FROM roadmaps WHERE public=1") },
      demand: [...demand.values()].filter((d) => d.n >= MIN_GROUP).sort((a, b) => b.n - a.n).slice(0, 200),
      pairs: db.all<{ a: string; b: string; n: number }>("SELECT min(track1,track2) a, max(track1,track2) b, count(*) n FROM roadmaps WHERE rep=1 AND track1<>'' AND track2<>'' AND user_id IS NOT NULL GROUP BY 1,2 HAVING n>=? ORDER BY n DESC LIMIT 100", MIN_GROUP).map((p) => ({ a: trackName.get(p.a) ?? p.a, b: trackName.get(p.b) ?? p.b, n: p.n })),
      // 만들어 본 조합과 실제로 대표로 정한 조합의 차이. 5명 미만인 수는 숨긴다
      tried: db.all<{ a: string; b: string; n: number; rep: number }>("SELECT min(track1,track2) a, max(track1,track2) b, count(DISTINCT user_id) n, sum(rep) rep FROM roadmaps WHERE track1<>'' AND track2<>'' AND user_id IS NOT NULL GROUP BY 1,2 HAVING n>=? ORDER BY n-sum(rep) DESC, n DESC LIMIT 100", MIN_GROUP).map((p) => ({ a: trackName.get(p.a) ?? p.a, b: trackName.get(p.b) ?? p.b, n: p.n, rep: p.rep >= MIN_GROUP ? p.rep : null })),
      careers: db.all("SELECT career name, count(*) n FROM roadmaps WHERE rep=1 AND career<>'' GROUP BY career HAVING n>=? ORDER BY n DESC LIMIT 100", MIN_GROUP),
      now: db.all("SELECT now name, count(*) n FROM users GROUP BY now HAVING n>=? ORDER BY now", MIN_GROUP),
      events: db.all("SELECT day,name,count FROM events ORDER BY day DESC, name LIMIT 400"),
    };
    statsCache = { at: Date.now(), data };
    return data;
  }

  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'");
    let url: URL;
    // '//'처럼 주소로 읽을 수 없는 요청이 서버를 멈추지 않게 한다
    try { url = new URL("http://x" + (req.url ?? "/")); } catch { res.writeHead(400).end(); return; }
    try {
      if (url.pathname.startsWith("/api/")) {
        if (req.method !== "GET" && req.headers["sec-fetch-site"] === "cross-site") throw new HttpError(403, "다른 사이트에서 보낸 요청은 받지 않아요.");
        for (const [m, re, fn] of routes) {
          const x = m === req.method && re.exec(url.pathname);
          if (!x) continue;
          const out = await fn(req, res, x.slice(1), url.searchParams);
          if (out !== undefined) {
            const s = JSON.stringify(out);
            const zip = s.length > 2000 && /gzip/.test(String(req.headers["accept-encoding"]));
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...(zip ? { "Content-Encoding": "gzip" } : {}) }).end(zip ? gzipSync(s, { level: 4 }) : s);
          }
          return;
        }
        throw new HttpError(404, "없는 주소예요.");
      }
      const f = files.get(url.pathname) ?? files.get("/index.html");
      if (!f) { res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" }).end("화면 파일이 없어요. npm run build를 먼저 실행하세요."); return; }
      const zip = f.gz && /gzip/.test(String(req.headers["accept-encoding"]));
      res.writeHead(200, { "Content-Type": f.type, "Cache-Control": f.immutable && files.has(url.pathname) ? "public, max-age=31536000, immutable" : "no-cache", Vary: "Accept-Encoding", ...(zip ? { "Content-Encoding": "gzip" } : {}) }).end(zip ? f.gz : f.body);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(new Date().toISOString(), req.method, url.pathname, e);
      if (!res.headersSent) res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: status === 500 ? "서버에 문제가 생겼어요. 잠시 뒤 다시 해 주세요." : (e as Error).message }));
      req.resume();
    }
  });
}
