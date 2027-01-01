import { summarize, type Index } from "./plan.ts";
import { noteKey, realTroubles, realWorks, type Note, type Trouble, type Work } from "./note.ts";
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
/** 면접관이 보고 싶어 하는 칸 가운데 비어 있는 것 */
export function missing(c: Case): ("what" | "role" | "fix" | "result")[] {
  const no = (v?: string) => !v?.trim();
  return [no(c.work.what) && "what", no(c.work.role) && "role", no(c.trouble?.fix) && "fix", no(c.work.result) && "result"].filter((x): x is "what" | "role" | "fix" | "result" => !!x);
}
/** 빈칸이 적은 기록을 앞에, 같으면 과제보다 프로젝트와 활동을, 그다음은 최근 것을 앞에 둔다 */
export const ranked = (list: Case[]) => [...list].sort((a, b) => missing(a).length - missing(b).length || Number(a.work.kind === "과제") - Number(b.work.kind === "과제") || SEMS.indexOf(b.note.sem) - SEMS.indexOf(a.note.sem));
/** 고른 적이 없으면 채워진 기록 둘을 먼저 놓는다 */
export function pickedCases(all: Case[], saved?: string): Case[] {
  if (saved === undefined || saved === "") return ranked(all).filter((c) => missing(c).length < 4).slice(0, 2);
  return saved.split(",").map((id) => all.find((c) => c.id === id)).filter((c): c is Case => !!c).slice(0, MAX_CASES);
}
export const saveCases = (ids: string[]) => ids.slice(0, MAX_CASES).join(",") || NONE;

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
