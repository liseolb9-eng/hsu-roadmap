import { SEMS, semName, type Item } from "./types.ts";

/** 과목에서 한 일을 적어 두는 기록. 로드맵과 따로 저장하고 다른 사람에게 보여 주지 않는다 */
export interface Work { id: string; kind: "과제" | "프로젝트" | "활동"; title: string; what: string; role: string; /** 처음 만든 기록에는 없던 칸이라 비어 있을 수 있다 */ result?: string; link: string }
export interface Trouble { id: string; problem: string; tried: string; fix: string; learned: string }
export interface Note { key: string; title: string; sem: string; works: Work[]; troubles: Trouble[]; exam: string; study: string; insight: string }

export const LIMIT = { title: 80, what: 2000, role: 1000, result: 600, link: 300, trouble: 1500, long: 3000, insight: 500, rows: 10, notes: 120 };
/** 같은 과목이면 어느 로드맵에서 열어도 같은 기록이 나온다. 코드가 없는 과목은 이름으로 찾는다 */
export const noteKey = (i: Pick<Item, "code" | "title">) => i.code || "t:" + i.title;
export const emptyNote = (key: string, title: string, sem: string): Note => ({ key, title, sem, works: [], troubles: [], exam: "", study: "", insight: "" });

export const PARTS = ["works", "troubles", "exam", "study", "insight"] as const;
export type Part = (typeof PARTS)[number];
export const PART_NAME: Record<Part, string> = { works: "과제·프로젝트", troubles: "막혔던 점", exam: "시험", study: "공부 방법", insight: "남는 직관" };
/** 비교과나 공모전에는 시험과 공부 방법을 묻지 않는다 */
export const ACT_PARTS: readonly Part[] = ["works", "troubles", "insight"];
const some = (...v: (string | undefined)[]) => v.some((x) => x?.trim());
export const realWorks = (n: Note) => n.works.filter((w) => some(w.title, w.what, w.role, w.result, w.link));
export const realTroubles = (n: Note) => n.troubles.filter((t) => some(t.problem, t.tried, t.fix, t.learned));
export const has = (n: Note, p: Part) => (p === "works" ? realWorks(n).length > 0 : p === "troubles" ? realTroubles(n).length > 0 : some(n[p]));
export const filled = (n: Note | undefined) => (n ? PARTS.filter((p) => has(n, p)).length : 0);
export const bySem = (a: Note, b: Note) => SEMS.indexOf(a.sem) - SEMS.indexOf(b.sem) || a.title.localeCompare(b.title, "ko");

export function search(notes: Note[], word: string) {
  const w = word.trim().toLowerCase();
  return w ? notes.filter((n) => [n.title, n.exam, n.study, n.insight, ...n.works.flatMap((x) => [x.title, x.what, x.role, x.result ?? ""]), ...n.troubles.flatMap((x) => [x.problem, x.tried, x.fix, x.learned])].some((t) => t.toLowerCase().includes(w))) : notes;
}

/** 두 기기에서 따로 고친 기록을 합친다. 어느 쪽 글도 버리지 않고, 서로 다르면 둘 다 남긴다 */
export function mergeNote(mine: Note, theirs: Note): Note {
  const text = (a: string, b: string, max: number) => (a === b || a.includes(b) ? a : b.includes(a) ? b : `${a}\n\n[다른 기기에서 쓴 내용]\n${b}`.slice(0, max));
  const rows = <T extends { id: string }>(a: T[], b: T[]) => {
    const out = [...a];
    for (const y of b) {
      const x = out.find((r) => r.id === y.id);
      if (!x) out.push(y);
      else if (JSON.stringify(x) !== JSON.stringify(y)) out[out.indexOf(x)] = Object.fromEntries(Object.entries({ ...y, ...x }).map(([k, v]) => [k, k === "id" || k === "kind" || k === "title" || k === "link" ? v || y[k as keyof T] : text((v as string) ?? "", (y[k as keyof T] as string) ?? "", k === "what" ? LIMIT.what : k === "role" ? LIMIT.role : k === "result" ? LIMIT.result : LIMIT.trouble)])) as T;
    }
    return out.slice(0, LIMIT.rows);
  };
  return { ...mine, works: rows(mine.works, theirs.works), troubles: rows(mine.troubles, theirs.troubles), exam: text(mine.exam, theirs.exam, LIMIT.long), study: text(mine.study, theirs.study, LIMIT.long), insight: text(mine.insight, theirs.insight, LIMIT.insight) };
}

/** http(s) 주소만 누를 수 있는 링크로 바꾼다 */
export function safeLink(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  try { const u = new URL(/^[a-z][\w+.-]*:/i.test(s) ? s : "https://" + s); return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".") ? u.href : null; } catch { return null; }
}

export interface Piece { label?: string; text: string }
/** 면접에서 자주 나오는 질문과, 기록에서 답변 재료를 꺼내는 방법. 질문은 팀이 고른 예시다 */
export const QUESTIONS: { q: string; from: (n: Note) => Piece[][] }[] = [
  { q: "가장 기억에 남는 프로젝트를 소개해 주세요", from: (n) => realWorks(n).filter((w) => w.kind !== "과제").map((w) => [{ text: w.title }, { label: "내용", text: w.what }, { label: "내 역할", text: w.role }, { label: "결과", text: w.result ?? "" }]) },
  { q: "가장 어려웠던 문제를 어떻게 해결했나요?", from: (n) => realTroubles(n).map((t) => [{ label: "문제", text: t.problem }, { label: "시도", text: t.tried }, { label: "해결", text: t.fix }]) },
  { q: "실패나 시행착오에서 무엇을 배웠나요?", from: (n) => realTroubles(n).filter((t) => some(t.learned)).map((t) => [{ label: "문제", text: t.problem }, { label: "배운 점", text: t.learned }]) },
  { q: "팀에서 어떤 역할을 맡았나요?", from: (n) => realWorks(n).filter((w) => some(w.role)).map((w) => [{ text: w.title }, { label: "내 역할", text: w.role }]) },
  { q: "이 과목에서 무엇을 배웠나요?", from: (n) => (some(n.insight) ? [[{ text: n.insight }]] : []) },
  { q: "이 과목의 핵심 내용은 무엇인가요?", from: (n) => (some(n.exam) ? [[{ text: n.exam }]] : []) },
  { q: "모르는 것을 어떻게 공부하나요?", from: (n) => (some(n.study) ? [[{ text: n.study }]] : []) },
];

/** 앱이 없어져도 읽을 수 있게 글 파일로 내보낸다 */
export function toText(notes: Note[], when: string): string {
  const out = [`과목 기록 (${when} 저장, ${notes.length}과목)`];
  const add = (label: string, t: string) => { if (t.trim()) out.push(`${label}: ${t.trim()}`); };
  for (const n of [...notes].sort(bySem)) {
    out.push("", "=".repeat(40), `${n.title} (${semName(n.sem)})`, "=".repeat(40));
    if (some(n.insight)) out.push("", "[남는 직관]", n.insight.trim());
    for (const w of realWorks(n)) { out.push("", `[${w.kind}] ${w.title.trim()}`); add("내용", w.what); add("내 역할", w.role); add("결과", w.result ?? ""); add("링크", w.link); }
    for (const t of realTroubles(n)) { out.push("", "[막혔던 점]"); add("문제", t.problem); add("시도한 것", t.tried); add("해결", t.fix); add("배운 점", t.learned); }
    if (some(n.exam)) out.push("", "[시험]", n.exam.trim());
    if (some(n.study)) out.push("", "[공부 방법]", n.study.trim());
  }
  return out.join("\r\n").replace(/\r?\n/g, "\r\n") + "\r\n";
}
