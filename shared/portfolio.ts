import { summarize, type Index } from "./plan.ts";
import { noteKey, realTroubles, realWorks, type Note, type Part, type Piece, type Trouble, type Work } from "./note.ts";
import { SEMS, semName, type Item, type Roadmap } from "./types.ts";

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

export interface ExportMeta { name?: string; mail?: string; link?: string; gpa?: boolean; pairName: string }

/** 지금까지 작성한 과목·과제·프로젝트·활동 기록을 마크다운 CV(이력서) 텍스트로 추출한다 */
export function toCvMarkdown(
  ix: Index,
  map: Pick<Roadmap, "career" | "track1" | "track2" | "items" | "after" | "goals">,
  s: ReturnType<typeof summarize>,
  list: Case[],
  meta: ExportMeta,
): string {
  const lines: string[] = [];
  const title = meta.name?.trim() ? `${meta.name.trim()} — CV` : "진로 CV (이력서)";
  lines.push(`# ${title}`);
  if (map.career.trim()) lines.push(`- **희망 진로:** ${map.career.trim()}`);
  lines.push(`- **소속:** 한성대학교 ${meta.pairName}`);
  lines.push(`- **이수 현황:** ${s.total.done}/${s.total.need}학점 · 비교과 ${s.points.done}/${s.points.need}pt${meta.gpa && s.gpa !== null ? ` · 평점 ${s.gpa.toFixed(2)} / 4.5` : ""}`);
  if (meta.mail?.trim()) lines.push(`- **이메일:** ${meta.mail.trim()}`);
  if (meta.link?.trim()) lines.push(`- **링크:** ${meta.link.trim()}`);
  lines.push("");

  const skills = map.goals.skills ? parseSkills(map.goals.skills) : skillIdeas(ix, map).slice(0, MAX_SKILLS);
  if (skills.length) {
    lines.push("## 핵심 역량");
    for (const sk of skills) lines.push(`- **${sk.name}:** ${sk.proof}`);
    lines.push("");
  }

  lines.push("## 과제 · 프로젝트");
  if (list.length) {
    for (const c of list) {
      const w = c.work, t = c.trouble;
      lines.push(`### ${w.title.trim() || "이름 없음"} (${c.note.title} · ${semName(c.note.sem)})`);
      if (w.what.trim()) lines.push(`- **내용:** ${w.what.trim()}`);
      if (w.role.trim()) lines.push(`- **역할:** ${w.role.trim()}`);
      if (t?.fix.trim()) lines.push(`- **문제 해결:** ${t.fix.trim()}`);
      if (w.result?.trim()) lines.push(`- **결과:** ${w.result.trim()}`);
      if (w.link.trim()) lines.push(`- **링크:** ${w.link.trim()}`);
      lines.push("");
    }
  } else {
    lines.push("- 기록된 과제·프로젝트가 아직 없습니다. 로드맵이나 이번 학기 탭에서 과목 기록을 남겨 보세요.", "");
  }

  const courses = map.items.filter((i) => i.kind === "course" && i.done && !i.open && i.grade !== "F" && ["t1", "t2"].includes(s.zoneOf.get(i.id)?.zone ?? ""));
  if (courses.length) {
    lines.push("## 주요 이수 전공 과목");
    lines.push(courses.slice(0, 12).map((i) => `${i.title}${meta.gpa && i.grade ? `(${i.grade})` : ""}`).join(", "), "");
  }

  const acts = otherActs(map.items, list);
  if (acts.length) {
    lines.push("## 비교과 · 교외활동 · 학사제도");
    for (const a of acts) lines.push(`- ${semName(a.sem)} | ${a.title}${a.points ? ` (${a.points}pt)` : ""}`);
    lines.push("");
  }

  if (map.goals.why?.trim() || map.after.trim()) {
    lines.push("## 진로 방향 및 계획");
    if (map.goals.why?.trim()) lines.push(map.goals.why.trim(), "");
    if (map.after.trim()) lines.push(map.after.trim(), "");
  }

  return lines.join("\n").trim() + "\n";
}

/** 대표 과제·프로젝트를 문제-역할-해결-결과 형식의 마크다운 포트폴리오로 추출한다 */
export function toPortfolioMarkdown(
  map: Pick<Roadmap, "career" | "items" | "goals">,
  s: ReturnType<typeof summarize>,
  skills: Skill[],
  picked: Case[],
  meta: ExportMeta,
): string {
  const lines: string[] = [];
  lines.push(`# ${meta.name?.trim() ? `${meta.name.trim()} 포트폴리오` : "진로 포트폴리오"}`);
  if (map.career.trim()) lines.push(`> 희망 직무: **${map.career.trim()}**`);
  lines.push(`한성대학교 ${meta.pairName}${meta.gpa && s.gpa !== null ? ` · 평점 ${s.gpa.toFixed(2)} / 4.5` : ""}`);
  if (meta.mail?.trim() || meta.link?.trim()) lines.push([meta.mail?.trim(), meta.link?.trim()].filter(Boolean).join(" · "));
  lines.push("");
  if (map.goals.intro?.trim()) lines.push(map.goals.intro.trim(), "");
  if (skills.length) {
    lines.push("## 핵심 역량");
    for (const sk of skills) lines.push(`- **${sk.name}:** ${sk.proof}`);
    lines.push("");
  }
  lines.push("## 대표 프로젝트 · 과제");
  if (picked.length) {
    for (const c of picked) {
      const w = c.work, t = c.trouble;
      lines.push(`### ${w.title.trim() || "이름 없음"} — ${c.note.title} (${semName(c.note.sem)})`);
      if (w.what.trim()) lines.push(`- **문제 및 구현:** ${w.what.trim()}`);
      if (w.role.trim()) lines.push(`- **내 역할:** ${w.role.trim()}`);
      if (t?.problem.trim()) lines.push(`- **막힌 점:** ${t.problem.trim()}`);
      if (t?.fix.trim()) lines.push(`- **해결:** ${t.fix.trim()}`);
      if (w.result?.trim()) lines.push(`- **결과:** ${w.result.trim()}`);
      if (t?.learned.trim()) lines.push(`- **배운 점:** ${t.learned.trim()}`);
      if (w.link.trim()) lines.push(`- **링크:** ${w.link.trim()}`);
      lines.push("");
    }
  } else {
    lines.push("- 기록된 프로젝트·과제가 아직 없습니다.", "");
  }
  const acts = otherActs(map.items, picked);
  if (acts.length) {
    lines.push("## 그 밖의 활동");
    for (const a of acts) lines.push(`- ${semName(a.sem)} — ${a.title}`);
    lines.push("");
  }
  return lines.join("\n").trim() + "\n";
}
