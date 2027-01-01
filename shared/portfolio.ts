import { summarize, type Index } from "./plan.ts";
import { noteKey, realTroubles, realWorks, type Note, type Part, type Piece, type Trouble, type Work } from "./note.ts";
import { SEMS, type Item, type Roadmap } from "./types.ts";

/** 취업용 포트폴리오에 넣을 대표 경험 하나. 과목이나 활동에 적어 둔 기록에서만 만든다 */
export interface Case { id: string; note: Note; work: Work; trouble?: Trouble }
export interface Skill { name: string; proof: string }
export const MAX_CASES = 3, MAX_SKILLS = 3, SKILL = { name: 30, proof: 100 };
const NONE = "-";

/** 막혔던 점은 과목에 붙어 있어 어느 프로젝트의 것인지 알 수 없다. 기록에 프로젝트가 하나일 때만 이어 준다 */
export function cases(notes: Note[]): Case[] {
  return notes.flatMap((note) => { const w = realWorks(note), t = realTroubles(note); return w.map((work) => ({ id: work.id, note, work, trouble: w.length === 1 ? t[0] : undefined })); });
}
/** 프로젝트가 여러 개인 과목이라 적어 둔 막혔던 점을 어느 것에 이을지 모르는 경우 */
export const unsure = (c: Case) => !c.trouble && realTroubles(c.note).length > 0;
/** 면접관이 보고 싶어 하는 칸 가운데 비어 있는 것 */
export function missing(c: Case): ("what" | "role" | "fix" | "result")[] {
  const no = (v?: string) => !v?.trim();
  return [no(c.work.what) && "what", no(c.work.role) && "role", no(c.trouble?.fix) && !unsure(c) && "fix", no(c.work.result) && "result"].filter((x): x is "what" | "role" | "fix" | "result" => !!x);
}
/** 빈칸이 적은 기록을 앞에, 같으면 과제보다 프로젝트와 활동을, 그다음은 최근 것을 앞에 둔다 */
export const ranked = (list: Case[]) => [...list].sort((a, b) => missing(a).length - missing(b).length || Number(a.work.kind === "과제") - Number(b.work.kind === "과제") || SEMS.indexOf(b.note.sem) - SEMS.indexOf(a.note.sem));
/** 고른 적이 없으면 채워진 기록 둘을 먼저 놓는다 */
export function pickedCases(all: Case[], saved?: string): Case[] {
  if (saved === undefined || saved === "") return ranked(all).filter((c) => missing(c).length < 4).slice(0, 2);
  return saved.split(",").map((id) => all.find((c) => c.id === id)).filter((c): c is Case => !!c).slice(0, MAX_CASES);
}
export const saveCases = (ids: string[]) => ids.slice(0, MAX_CASES).join(",") || NONE;

/** 포트폴리오를 본 면접관이 물을 만한 질문. 질문은 팀이 고른 예시이고, 답변 재료는 학생이 적은 것에서만 꺼낸다 */
export const CASE_QUESTIONS: { q: string; part: Part; from: (c: Case) => Piece[] }[] = [
  { q: "이 경험을 1분 안에 소개해 주세요", part: "works", from: (c) => [{ label: "문제", text: c.work.what }, { label: "결과", text: c.work.result ?? "" }] },
  { q: "여기서 맡은 역할은 무엇이었나요?", part: "works", from: (c) => [{ label: "내 역할", text: c.work.role }] },
  { q: "가장 어려웠던 점을 어떻게 해결했나요?", part: "troubles", from: (c) => realTroubles(c.note).flatMap((t) => [{ label: "문제", text: t.problem }, { label: "시도", text: t.tried }, { label: "해결", text: t.fix }]) },
  { q: "결과는 어땠고, 어떻게 확인했나요?", part: "works", from: (c) => [{ label: "결과", text: c.work.result ?? "" }] },
  { q: "무엇을 배웠고, 다시 한다면 무엇을 바꿀 건가요?", part: "troubles", from: (c) => realTroubles(c.note).map((t) => ({ label: "배운 점", text: t.learned })) },
];
export const answer = (x: (typeof CASE_QUESTIONS)[number], c: Case) => x.from(c).filter((p) => p.text.trim());

/** 이수한 전공 과목을 학교가 정한 모듈(없으면 트랙)로 묶어 역량 후보를 만든다. 과목이 두 개 이상이어야 근거로 본다 */
export function skillIdeas(ix: Index, r: Pick<Roadmap, "track1" | "track2" | "items">): Skill[] {
  const s = summarize(ix, r), groups = new Map<string, Item[]>();
  for (const i of r.items) {
    const z = s.zoneOf.get(i.id)?.zone;
    if (i.kind !== "course" || !i.done || i.open || i.grade === "F" || (z !== "t1" && z !== "t2")) continue;
    const t = ix.tracks.get(z === "t1" ? r.track1 : r.track2);
    if (!t) continue;
    const k = t.modules.find((m) => i.code && m.courses.includes(i.code))?.name ?? t.name.replace(/트랙$/, "");
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  const g = (i: Item) => (i.grade?.startsWith("A") ? 0 : 1);
  return [...groups].filter(([, l]) => l.length >= 2).sort((a, b) => b[1].length - a[1].length)
    .map(([name, l]) => ({ name: name.slice(0, SKILL.name), proof: [...l].sort((a, b) => g(a) - g(b)).slice(0, 3).map((i) => i.title).join(", ").slice(0, SKILL.proof) }));
}
export const parseSkills = (v?: string): Skill[] => (v ?? "").split("\n").map((l) => { const [name = "", proof = ""] = l.split("\t"); return { name, proof }; }).filter((x) => x.name || x.proof).slice(0, MAX_SKILLS);
export const saveSkills = (l: Skill[]) => l.map((x) => `${x.name.replace(/[\t\n]/g, " ").slice(0, SKILL.name)}\t${x.proof.replace(/[\t\n]/g, " ").slice(0, SKILL.proof)}`).join("\n");

/** 대표 경험에 쓴 활동을 뺀, 마친 비교과·교외활동·학사제도 */
export function otherActs(items: Item[], used: Case[]): Item[] {
  const keys = new Set(used.map((c) => c.note.key));
  return items.filter((i) => i.done && i.kind !== "course" && !keys.has(noteKey(i))).sort((a, b) => SEMS.indexOf(b.sem) - SEMS.indexOf(a.sem));
}
