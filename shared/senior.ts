import { COMMON } from "./recommend.ts";
import type { Job } from "./guess.ts";
import { SEMS, type Item, type Kind } from "./types.ts";

/** when: 글에 학년이 적혀 있으면 학년(학기), 아니면 재학 중·휴학 중·졸업 무렵·졸업 후·시기 미상. add: 내 로드맵에 담을 수 있는 활동 이름 */
export interface Step { when: string; text: string; add?: string }
export interface Senior { id: number; field: string; place: string; work: string; major: string; tracks: string[]; jobs: string[]; steps: Step[]; tip: string; /** 경험을 그때그때 적어 두라고 한 글 */ log?: boolean }
export interface Near { s: Senior; score: number; why: string[] }

export const WHENS = ["재학 중", "휴학 중", "졸업 무렵", "졸업 후", "시기 미상"];
export const GRADE = /^(\d)(?:·\d)?학년(?: (\d)학기)?$/;

/** 이 활동을 담을 학기. 글에 학년이 있으면 그 학기, 졸업 무렵이나 졸업 후에 했으면 4학년, 이미 지났으면 지금 학기, 알 수 없으면 학생이 고른 학기(open) */
export function semOf(when: string, now: string, open = now): string {
  const m = GRADE.exec(when), sem = m ? `${m[1]}-${m[2] ?? "1"}` : when.startsWith("졸업") ? "4-1" : open;
  // 학기 없이 학년만 적혀 있고 그 학년을 다니는 중이면 지금 학기에 담는다
  return SEMS.includes(sem) && sem > now ? sem : now;
}

const graded = (s: Senior) => s.steps.filter((p) => GRADE.test(p.when)).length;
const rank = (x: Near) => x.score && x.score + (graded(x.s) ? 2 : 0);
/** 희망 진로와 트랙이 가까운 선배를 앞에 둔다. 가까운 까닭이 없는 선배는 score가 0이다. 몇 학년에 했는지 적힌 글이 더 쓸모 있어 조금 앞당기고, 나머지는 최근 글을 앞에 둔다 */
export function nearSeniors(list: Senior[], jobs: Job[], me: { track1?: string; track2?: string; career?: string }, trackName: (id: string) => string): Near[] {
  const career = (me.career ?? "").trim(), words = career.split(/[\s,·/()]+/).filter((w) => w.length >= 2 && !COMMON.has(w));
  const mine = [me.track1, me.track2].filter((t): t is string => !!t), likes = new Set(jobs.find((j) => j.name === career)?.likes.slice(0, 1));
  return list.map((s) => {
    const why: string[] = []; let score = 0;
    const text = [s.place, s.work, ...s.jobs].join(" ");
    if (career && s.jobs.includes(career)) { score += 5; why.push(`희망 진로 ‘${career}’와 가까운 일`); }
    else if (words.some((w) => text.includes(w))) { score += 4; why.push(`희망 진로와 겹치는 말: ${words.filter((w) => text.includes(w)).join(", ")}`); }
    // 앞에 적은 트랙일수록 그 선배의 전공에 가깝다
    const same = mine.filter((t) => s.tracks.includes(t));
    if (same.length) { score += same.length * 2 + (s.tracks[0] === mine[0] ? 1 : 0); why.push(`내 트랙: ${same.map(trackName).join(", ")}`); }
    // 이름은 달라도 같은 관심사에서 출발하는 일은 조금만 가깝게 본다
    if (!why.length && likes.size && jobs.some((j) => s.jobs.includes(j.name) && likes.has(j.likes[0]))) { score += 1; why.push("관심사가 비슷한 일"); }
    return { s, score, why };
  }).sort((a, b) => rank(b) - rank(a) || graded(b.s) - graded(a.s));
}

/** 저학년이 하기에는 이른 활동. 학년이 적히지 않았으면 3학년부터 보여 준다 */
const LATE = /현장실습|인턴|자기소개서|포트폴리오|취업/;
/** 글에 적힌 시기가 이 학기와 얼마나 맞는지. 3 학기까지 맞음, 2 학년(졸업 무렵은 4학년)이 맞음, 1 재학 중(학년 모름), 0 쓰지 않음 */
export function fits(p: Step, sem: string): number {
  const m = /^(\d)(?:·(\d))?학년(?: (\d)학기)?$/.exec(p.when);
  if (m) return ![m[1], m[2]].includes(sem[0]) || (m[3] && m[3] !== sem[2]) || (/^\d학년을 마치고/.test(p.text) && sem[2] === "1") ? 0 : m[3] ? 3 : 2;
  if (p.when === "졸업 무렵") return sem[0] === "4" ? 2 : 0;
  return p.when === "재학 중" && (sem >= "3-1" || !LATE.test(p.add ?? "")) ? 1 : 0;
}

/** 개발팀이 만든 예시 로드맵. 실제 선배의 기록과 섞이지 않게 따로 두고 화면에도 ‘예시’라고 적는다 */
export interface Example { id: string; field: string; tracks: string[]; items: { sem: string; kind: Kind; title?: string; code?: string }[] }
/** 항목을 담을 때 권하는 것 하나. by가 비어 있으면 예시에서 온 것 */
export interface Idea { title?: string; code?: string; by: { near: Near; p: Step }[] }

export const exampleFor = (list: Example[], track1?: string, track2?: string) => [track1, track2].map((t) => t && list.find((e) => e.tracks.includes(t))).find((e): e is Example => !!e);

/**
 * 이 학기, 이 종류에 담을 만한 것. 가까운 선배가 그때 한 일을 시기가 잘 맞는 순서로 세 개까지 놓고,
 * 같은 활동을 한 선배는 두 명까지 한데 묶는다. 예시는 그 뒤에, 선배가 한 일과 겹치지 않을 때만 놓는다.
 */
export function ideasFor(near: Near[], example: Example | undefined, sem: string, kind: Kind, kindOf: (title: string) => Kind): Idea[] {
  const hits = near.filter((x) => x.score > 0).flatMap((x) => x.s.steps.filter((p) => p.add && kindOf(p.add) === kind).map((p) => ({ near: x, p, fit: fits(p, sem) }))).filter((h) => h.fit).sort((a, b) => b.fit - a.fit);
  const by = new Map<string, Idea>();
  for (const { near: n, p } of hits) {
    const g = by.get(p.add!) ?? { title: p.add, by: [] };
    if (g.by.length < 2 && !g.by.some((x) => x.near.s === n.s)) g.by.push({ near: n, p });
    by.set(p.add!, g);
  }
  const real = [...by.values()].slice(0, 3);
  return [...real, ...(example?.items ?? []).filter((x) => x.sem === sem && x.kind === kind && !real.some((r) => r.title && r.title === x.title)).map(({ title, code }) => ({ title, code, by: [] }))];
}

/** 교양 과목을 담을 때 대신 채울 빈자리. 교양 자리를 먼저, 없으면 자유선택 자리 */
export const openSlot = (items: Item[], sem: string) => (["gen", "free"] as const).map((z) => items.find((i) => i.open && i.sem === sem && i.zone === z)).find(Boolean);
