import rules from "../data/rules.json" with { type: "json" };
import { SEMS, type Item } from "./types.ts";

/** 비교과 활동 하나. 값의 출처와 팀이 정한 값의 구분은 data/activities.json의 portal.note에 있다 */
export interface Activity {
  name: string; area: string; points?: number;
  /** 포인트가 잡히는 학기(1 또는 2). 여름방학은 1학기, 겨울방학은 2학기로 인정된다 */
  terms?: number[];
  /** 핵심역량 점수. 순서는 competencies와 같다 */
  comp?: number[];
  ref?: number; big?: boolean; english?: boolean; again?: boolean; years?: number[]; about?: string[];
}
export interface ActivityInput {
  items: Item[]; now: string; career?: string;
  /** 키우고 싶은 역량의 번호. 비우면 여섯 역량을 고르게 채운다 */
  focus?: number[];
  /** 선발·대회·장기 활동도 넣을지, 영어로 하는 활동도 넣을지 */
  big?: boolean; english?: boolean;
  /** 한 학기에 새로 넣을 활동 수 */
  perSem?: number;
  /** 이번 학기에는 새로 넣지 않는다 */
  skipNow?: boolean;
}
export interface Pick { sem: string; a: Activity; why: string[] }
export interface ActivityPlan { picks: Pick[]; items: Omit<Item, "id">[]; before: Record<string, number>; after: Record<string, number>; total: { before: number; after: number }; short: number; comp: { before: number[]; after: number[] }; tried: number }

const CAP = rules.pointsPerSem, GOAL = rules.points;
export const actKey = (s: string) => s.replace(/\s*\(.*?\)/g, "").replace(/\s/g, "");
const byArea: Record<string, string> = { 창의: "창의 영역 활동이에요", 포용: "포용 영역 활동이에요", 글로벌: "글로벌 영역 활동이에요", 전공: "전공과 이어지는 활동이에요" };

/** 같은 입력이면 늘 같은 결과가 나오도록 씨앗을 고정한 난수 */
function random(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 이미 담은 활동은 그대로 두고, 졸업 기준까지 모자란 포인트를 남은 학기에 나눠 채운다 */
export function planActivities(list: Activity[], names: string[], d: ActivityInput): ActivityPlan {
  const from = Math.max(0, SEMS.indexOf(d.now)) + (d.skipNow ? 1 : 0), sems = SEMS.slice(from), perSem = d.perSem ?? 3, focus = d.focus ?? [];
  const mine = d.items.filter((i) => i.kind === "extra");
  const before = Object.fromEntries(SEMS.map((s) => [s, d.items.reduce((n, i) => n + (i.sem === s ? i.points ?? 0 : 0), 0)]));
  const base = SEMS.reduce((n, s) => n + Math.min(CAP, before[s]), 0);
  const known = new Map(list.map((a) => [actKey(a.name), a]));
  const comp0 = names.map((_, k) => mine.reduce((n, i) => n + (known.get(actKey(i.title))?.comp?.[k] ?? 0), 0));
  const used = new Set(mine.map((i) => actKey(i.title)));

  // 고를 수 있는 자리: 상담처럼 여러 번 인정되는 활동만 두 번까지
  const pool: Activity[] = [], keys = new Set<string>();
  for (const a of list) {
    const k = actKey(a.name);
    if (!a.points || !a.terms?.length || (a.big && !d.big) || (a.english && !d.english) || keys.has(k) || (used.has(k) && !a.again)) continue;
    keys.add(k); pool.push(a); if (a.again && !used.has(k)) pool.push(a);
  }
  const career = (d.career ?? "").toLowerCase();
  const fits = (a: Activity) => !!career && !!a.about?.some((w) => career.includes(w.toLowerCase()));
  const share = (a: Activity) => { const all = a.comp?.reduce((x, y) => x + y, 0) ?? 0; return all ? focus.reduce((n, k) => n + a.comp![k], 0) / all : 0; };
  const own = pool.map((a) => 4 - (fits(a) ? 5 : 0) + (focus.length ? 0.12 * a.points! * (1 - share(a)) : 0));
  const slots = pool.map((a) => sems.map((s, i) => (a.terms!.includes(Number(s[2])) ? i : -1)).filter((i) => i >= 0));

  const past = SEMS.slice(0, from).reduce((x, s) => x + Math.min(CAP, before[s]), 0);
  const cost = (at: number[]) => {
    const pt = sems.map((s) => before[s]), n = sems.map(() => 0), comp = [...comp0];
    let c = 0;
    for (let i = 0; i < pool.length; i++) {
      const s = at[i];
      if (s < 0) continue;
      pt[s] += pool[i].points!; n[s]++;
      c += own[i] + (pool[i].years && !pool[i].years!.includes(Number(sems[s][0])) ? 5 : 0);
      const v = pool[i].comp;
      if (v) for (let k = 0; k < v.length; k++) comp[k] += v[k];
      if (pool[i].again) for (let j = 0; j < i; j++) if (pool[j] === pool[i] && at[j] === s) return Infinity;
    }
    let total = past;
    for (let s = 0; s < sems.length; s++) {
      if (n[s] && (n[s] > perSem || pt[s] > CAP)) return Infinity;
      total += Math.min(CAP, pt[s]);
    }
    const avg = pt.reduce((x, y) => x + y, 0) / (pt.length || 1);
    c += pt.reduce((x, y) => x + (y - avg) ** 2, 0) * 0.002;
    const sum = comp.reduce((x, y) => x + y, 0);
    if (!focus.length && sum) c += comp.reduce((x, y) => x + (y / sum - 1 / comp.length) ** 2, 0) * 120;
    return c + (total < GOAL ? 40 + (GOAL - total) * 3 : (total - GOAL) * 0.1);
  };

  let best = pool.map(() => -1), low = cost(best), tried = 1;
  if (base < GOAL && sems.length && pool.length) {
    for (let run = 0; run < 4; run++) {
      const rnd = random(run + 1), N = 16000;
      const at = pool.map(() => -1);
      let now = cost(at);
      for (let t = 0; t < N; t++) {
        const heat = 30 * (0.004 ** (t / N)), i = Math.floor(rnd() * pool.length), next = at;
        const roll = rnd(), j = Math.floor(rnd() * pool.length);
        const wasI = at[i], wasJ = at[j];
        const any = () => (slots[i].length ? slots[i][Math.floor(rnd() * slots[i].length)] : -1);
        // 새로 넣기, 다른 활동과 바꾸기, 두 활동의 학기 맞바꾸기, 빼기, 옮기기
        if (at[i] < 0) { next[i] = roll < 0.6 && at[j] >= 0 && slots[i].includes(at[j]) ? at[j] : any(); if (roll < 0.75 && j !== i) next[j] = -1; }
        else if (roll < 0.35 && at[j] >= 0 && slots[i].includes(at[j]) && slots[j].includes(at[i])) { next[i] = wasJ; next[j] = wasI; }
        else next[i] = roll < 0.6 ? -1 : any();
        const c = cost(next); tried++;
        if (c <= now || rnd() < Math.exp((now - c) / heat)) { now = c; if (c < low - 1e-9) { low = c; best = [...at]; } } else { at[j] = wasJ; at[i] = wasI; }
      }
    }
  }
  const comp = [...comp0], after = { ...before }, picks: Pick[] = [];
  best.forEach((s, i) => {
    if (s < 0) return;
    const a = pool[i], sem = sems[s], why: string[] = [];
    after[sem] += a.points!; a.comp?.forEach((v, k) => { comp[k] += v; });
    if (fits(a)) why.push("희망 진로와 이어져요");
    const top = a.comp?.map((v, k) => ({ v, k })).filter((x) => x.v > 0).sort((x, y) => Number(focus.includes(y.k)) - Number(focus.includes(x.k)) || y.v - x.v).slice(0, 2);
    if (top?.length) why.push(top.map((x) => `${names[x.k]} +${x.v}`).join(", "));
    else if (!why.length) why.push(byArea[a.area] ?? "부족한 포인트를 채워요");
    if (a.years?.includes(Number(sem[0]))) why.push(`${sem[0]}학년에 맞는 활동이에요`);
    picks.push({ sem, a, why });
  });
  picks.sort((x, y) => x.sem.localeCompare(y.sem) || y.a.points! - x.a.points!);
  const end = SEMS.reduce((n, s) => n + Math.min(CAP, after[s]), 0);
  return { picks, items: picks.map((p) => ({ kind: "extra", sem: p.sem, title: p.a.name, credits: 0, points: p.a.points })), before, after, total: { before: base, after: end }, short: Math.max(0, GOAL - end), comp: { before: comp0, after: comp }, tried };
}
