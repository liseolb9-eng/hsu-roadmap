/** 기존 방식과 최적화의 비교. npm run bench
 *  트랙 조합마다 같은 초안에서 시작해 같은 조건을 주고 결과를 잰다. 두 결과 모두 독립 검증기로 판정한다. */
import { readFileSync } from "node:fs";
import { Index, step } from "../shared/plan.ts";
import { draft } from "../shared/draft.ts";
import { optimize, type Goal } from "../shared/optimize.ts";
import { guard } from "../shared/verify.ts";
import { SEMS, type Item } from "../shared/types.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const list = ix.catalog.tracks.filter((t) => t.source !== "none"), every = Number(process.argv[2] ?? 3);
const pairs = list.flatMap((a) => list.filter((b) => b !== a).map((b) => [a, b] as const)).filter((_, k) => k % every === 0);
const load = (l: Item[], s: string) => l.reduce((a, i) => a + (i.sem === s ? i.credits : 0), 0);
const spread = (l: Item[], from: number) => { const v = SEMS.slice(from).map((s) => load(l, s)); return Math.max(...v) - Math.min(...v); };
const offYear = (l: Item[]) => l.filter((i) => !i.done && i.code && !ix.slots(i.code).some((s) => s[0] === i.sem[0])).length;
const moved = (a: Item[], b: Item[]) => { const m = new Map(a.map((i) => [i.id, i.sem])); return b.filter((i) => m.get(i.id) !== i.sem).length; };

/** 비교 대상: 넘친 과목을 하나씩 가장 가까운 빈 학기로 옮긴다. 사람이 손으로 고칠 때의 방식이고, 옮기기 쉬운 빈자리부터 옮긴다 */
function byHand(items: Item[], from: number, caps: Record<string, number>): Item[] {
  const out = items.map((i) => ({ ...i })), cap = (s: string) => caps[s] ?? 18;
  for (const s of SEMS.slice(from)) {
    for (const i of out.filter((x) => x.sem === s && !x.done).sort((a, b) => Number(!!b.open) - Number(!!a.open))) {
      if (load(out, s) <= cap(s)) break;
      const st = step(i.title), near = SEMS.slice(from).filter((x) => x !== s).sort((a, b) => Math.abs(SEMS.indexOf(a) - SEMS.indexOf(s)) - Math.abs(SEMS.indexOf(b) - SEMS.indexOf(s)));
      const to = near.find((x) => ix.isOpen(i.code, x) && load(out, x) + i.credits <= cap(x) && !out.some((o) => { const q = step(o.title); return st && q && q[0] === st[0] && (q[1] < st[1] ? o.sem >= x : q[1] > st[1] ? o.sem <= x : false); }));
      if (to) i.sem = to;
    }
  }
  return out;
}

const cases: { name: string; now: string; goal: Goal; caps: Record<string, number>; base: "그대로" | "손으로" }[] = [
  { name: "새 초안을 학기마다 고르게", now: "1-1", goal: "balance", caps: {}, base: "그대로" },
  { name: "새 초안에서 4학년을 여유 있게", now: "1-1", goal: "early", caps: {}, base: "그대로" },
  { name: "3학년 2학기를 9학점으로 줄이기", now: "3-1", goal: "keep", caps: { "3-2": 9 }, base: "손으로" },
  { name: "2학년 때 3-2와 4-2를 12학점으로 줄이기", now: "2-1", goal: "keep", caps: { "3-2": 12, "4-2": 12 }, base: "손으로" },
];
for (const c of cases) {
  const from = SEMS.indexOf(c.now), ms: number[] = [];
  const sum = { base: { ok: 0, moved: 0, off: 0, spread: 0, y4: 0 }, opt: { ok: 0, moved: 0, off: 0, spread: 0, y4: 0 } };
  let proven = 0, both = 0, none = 0, impossible = 0;
  for (const [a, b] of pairs) {
    const items = draft(ix, { track1: a.id, track2: b.id, career: "", now: "1-1", path1: a.paths[0]?.career, path2: b.paths[0]?.career }).map((i) => (SEMS.indexOf(i.sem) < from ? { ...i, done: true } : i));
    const plan = { track1: a.id, track2: b.id, items };
    const base = c.base === "그대로" ? items : byHand(items, from, c.caps);
    const t = performance.now(), o = optimize(ix, plan, c.now, { goal: c.goal, caps: c.caps });
    ms.push(performance.now() - t);
    const okB = guard(ix.catalog, plan, { ...plan, items: base }, { caps: c.caps, sameCourses: true }).ok, okO = o.ok && guard(ix.catalog, plan, { ...plan, items: o.items }, { caps: c.caps, sameCourses: true }).ok;
    sum.base.ok += +okB; sum.opt.ok += +okO; if (o.ok && o.proven) proven++;
    if (!okO && !okB) none++;
    if (!okO && o.impossible) impossible++;
    if (!okB || !okO) continue;
    both++;
    for (const [k, l] of [["base", base], ["opt", o.items]] as const) { sum[k].moved += moved(items, l); sum[k].off += offYear(l); sum[k].spread += spread(l, from); sum[k].y4 += load(l, "4-1") + load(l, "4-2"); }
  }
  ms.sort((x, y) => x - y);
  const n = pairs.length, avg = (x: number) => +(x / both).toFixed(2);
  console.log(`\n${c.name} (조합 ${n}개, 비교 대상: ${c.base})`);
  console.table(Object.fromEntries((["base", "opt"] as const).map((k) => [k === "base" ? "기존" : "최적화", { "조건을 지킨 비율 %": +((sum[k].ok / n) * 100).toFixed(1), "옮긴 항목": avg(sum[k].moved), "권장 학년을 벗어난 과목": avg(sum[k].off), "학점 최대-최소": avg(sum[k].spread), "4학년 학점": avg(sum[k].y4) }])));
  console.log(`최적임을 확인한 비율 ${((proven / n) * 100).toFixed(1)}%, 계산 시간 중앙값 ${ms[n >> 1].toFixed(1)}ms · 95% ${ms[Math.floor(n * 0.95)].toFixed(1)}ms · 최대 ${ms[n - 1].toFixed(1)}ms, 둘 다 실패 ${none}개(그중 지킬 방법이 없음을 확인 ${impossible}개)`);
}
