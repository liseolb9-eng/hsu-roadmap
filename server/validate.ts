import { SEMS, type Item, type Kind, type Zone } from "../shared/types.ts";
import { LIMIT, type Note } from "../shared/note.ts";
import { GRADES, rules } from "../shared/plan.ts";

export class HttpError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
const bad = (m: string): never => { throw new HttpError(400, m); };
export const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, max) : "");
const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v * 2) / 2)) : 0);
const KINDS: Kind[] = ["course", "extra", "system", "external"];
const ZONES: Zone[] = ["t1", "t2", "gen", "free"];

export function cleanItems(v: unknown, done: boolean | null): Item[] {
  if (!Array.isArray(v)) return bad("항목 형식이 맞지 않아요.");
  if (v.length > 300) return bad("항목은 300개까지 저장할 수 있어요.");
  const ids = new Set<string>();
  return v.map((x): Item => {
    const o = (x ?? {}) as Record<string, unknown>;
    const id = text(o.id, 40), title = text(o.title, 80).trim();
    if (!id || !title || !KINDS.includes(o.kind as Kind) || !SEMS.includes(o.sem as string)) return bad("항목 형식이 맞지 않아요.");
    if (ids.has(id)) return bad("같은 항목이 두 번 들어 있어요.");
    ids.add(id);
    const i: Item = { id, kind: o.kind as Kind, sem: o.sem as string, title, credits: num(o.credits, 21) };
    if (o.code) i.code = text(o.code, 12);
    if (o.points) i.points = num(o.points, 800);
    if (done ?? o.done) i.done = true;
    if (i.done && typeof o.grade === "string" && (o.grade in GRADES || o.grade === "P")) i.grade = o.grade;
    if (ZONES.includes(o.zone as Zone)) i.zone = o.zone as Zone;
    if ((i.zone === "t1" || i.zone === "t2") && (o.major === "전기" || o.major === "전필" || o.major === "전선")) i.major = o.major;
    if (rules.areas.includes(o.area as string)) i.area = o.area as string;
    if (o.open) i.open = true;
    return i;
  });
}
export function cleanGoals(v: unknown) {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  // 학기별 목표와 함께 트랙을 고른 이유(why), 상담 질문(ask), 복학생 옵션(skipGeneralReq, skipMajorBasic), 입학한 모집단위(unit), 취업용 포트폴리오의 한 줄 소개(intro)·역량(skills)·대표 경험(cases)을 둔다
  return Object.fromEntries([...SEMS, "why", "ask", "skipGeneralReq", "skipMajorBasic", "unit", "intro", "skills", "cases"].filter((s) => o[s]).map((s) => [s, text(o[s], s.length === 3 && s[1] === "-" ? 200 : 500)]));
}
export function cleanNote(v: unknown): Note {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const key = text(o.key, 90), title = text(o.title, LIMIT.title).trim();
  if (!key || !title || !SEMS.includes(o.sem as string)) return bad("기록 형식이 맞지 않아요.");
  const rows = (x: unknown) => {
    if (x !== undefined && !Array.isArray(x)) return bad("기록 형식이 맞지 않아요.");
    const list = ((x ?? []) as Record<string, unknown>[]).filter((r) => r && typeof r === "object" && text(r.id, 40));
    if (list.length > LIMIT.rows) return bad(`한 과목에 ${LIMIT.rows}개까지 적을 수 있어요.`);
    return list;
  };
  return {
    key, title, sem: o.sem as string,
    works: rows(o.works).map((r) => ({ id: text(r.id, 40), kind: r.kind === "프로젝트" || r.kind === "활동" ? r.kind : "과제", title: text(r.title, LIMIT.title), what: text(r.what, LIMIT.what), role: text(r.role, LIMIT.role), ...(r.result ? { result: text(r.result, LIMIT.result) } : {}), link: text(r.link, LIMIT.link) })),
    troubles: rows(o.troubles).map((r) => ({ id: text(r.id, 40), problem: text(r.problem, LIMIT.trouble), tried: text(r.tried, LIMIT.trouble), fix: text(r.fix, LIMIT.trouble), learned: text(r.learned, LIMIT.trouble) })),
    exam: text(o.exam, LIMIT.long), study: text(o.study, LIMIT.long), insight: text(o.insight, LIMIT.insight),
  };
}
