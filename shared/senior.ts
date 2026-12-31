import { COMMON } from "./recommend.ts";
import type { Job } from "./guess.ts";
import { SEMS } from "./types.ts";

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

export interface Hint { s: Senior; p: Step }
/** 저학년이 하기에는 이른 활동. 학년이 적히지 않았으면 3학년부터 보여 준다 */
const LATE = /현장실습|인턴|자기소개서|포트폴리오|취업/;
const GRADE_ALL = /^(\d)(?:·(\d))?학년(?: (\d)학기)?$/;

/**
 * 로드맵의 남은 학기마다 가까운 선배가 그때 한 일을 고른다. 한 학기에 두 개까지.
 * 학기까지 적힌 일 → 학년만 적힌 일(그 학년 안에서 덜 찬 학기) → 졸업 무렵(4학년) 순서로 놓고,
 * 그래도 빈 학기에만 ‘재학 중’에 한 일을 하나씩 놓는다. 시기를 알 수 없거나 졸업 뒤에 한 일은 쓰지 않는다.
 */
export function hintsBySem(near: Near[], now: string): Record<string, Hint[]> {
  const out: Record<string, Hint[]> = Object.fromEntries(SEMS.map((x) => [x, []])), left = SEMS.filter((x) => x >= now);
  const all: Hint[] = near.filter((x) => x.score > 0).flatMap(({ s }) => s.steps.map((p) => ({ s, p })));
  const put = (h: Hint, sems: string[]) => {
    const to = sems.filter((x) => left.includes(x) && out[x].length < 2).sort((a, b) => out[a].length - out[b].length)[0];
    if (to) out[to].push(h);
  };
  const dated = all.flatMap((h) => { const m = GRADE_ALL.exec(h.p.when); return m ? [{ h, sems: m[3] ? [`${m[1]}-${m[3]}`] : /^\d학년을 마치고/.test(h.p.text) ? [`${m[1]}-2`] : [m[1], m[2] ?? m[1]].flatMap((y) => [`${y}-1`, `${y}-2`]) }] : []; });
  // 담을 수 있는 활동을 먼저 놓는다. sort는 같은 값의 순서(가까운 선배부터)를 지킨다
  const act = (a: { h: Hint }, b: { h: Hint }) => Number(!!b.h.p.add) - Number(!!a.h.p.add);
  for (const exact of [true, false]) for (const d of dated.filter((x) => (x.sems.length === 1) === exact).sort(act)) put(d.h, d.sems);
  for (const h of all) if (h.p.when === "졸업 무렵" && h.p.add) put(h, ["4-1", "4-2"]);
  const during = all.filter((h) => h.p.when === "재학 중" && h.p.add), seen = new Set<string>();
  for (const x of left) if (!out[x].length) {
    const ok = during.filter((h) => x >= "3-1" || !LATE.test(h.p.add!)), h = ok.find((k) => !seen.has(k.p.add!));
    if (h) { out[x].push(h); seen.add(h.p.add!); }
  }
  return out;
}
