import { rules, step, type Index } from "./plan.ts";
import { SEMS, credited, type Item, type Roadmap } from "./types.ts";

/**
 * 남은 과목을 어느 학기에 들을지 정하는 최적화.
 *
 *   최소화  Σ 과목별 배치 비용(권장 학년과의 거리, 지금 계획에서 옮긴 정도, 목표) + Σ 학기별 부담(학점²)
 *   조건    개설 학기 · 권장 학년보다 이르지 않게 · 학기별 학점 상한 · 선후 과목 순서 · 이수한 과목은 고정
 *
 * 1) 담금질 탐색으로 좋은 배치를 빨리 찾는다. 난수 씨앗이 고정되어 같은 입력에는 늘 같은 답이 나온다.
 * 2) 분기한정법으로 더 나은 배치가 있는지 확인한다. 3학점 과목은 크기가 같아서 최소비용흐름으로 정확히 풀리고,
 *    2학점 같은 나머지 과목의 자리와 선후 과목 순서만 가지를 나누어 본다.
 * 모든 가지를 확인하면 proven이 true다. 가지가 너무 많아 중간에 멈추면 bound와의 차이가 최적과의 최대 거리다.
 */
export type Goal = "balance" | "early" | "keep";
export interface OptInput { goal: Goal; caps?: Record<string, number>; pins?: string[] }
export interface Moved { id: string; title: string; from: string; to: string }
export interface OptResult {
  ok: boolean; reason?: string; items: Item[]; moved: Moved[];
  before: Record<string, number>; after: Record<string, number>;
  cost: number; bound: number; proven: boolean;
  /** 조건을 모두 지키는 배치가 없다는 것을 확인했는지. ok가 false이고 이것도 false면 찾다가 멈춘 것이다 */
  impossible: boolean;
}
const W = { balance: { load: 4, year: 6, move: 1, senior: 0 }, early: { load: 1, year: 3, move: 1, senior: 40 }, keep: { load: 1, year: 6, move: 30, senior: 0 } };
const BROKEN = 5000, INF = 1e9;

export function optimize(ix: Index, r: Pick<Roadmap, "items">, now: string, o: OptInput): OptResult {
  const w = W[o.goal], start = Math.max(0, SEMS.indexOf(now)), pins = new Set(o.pins);
  const at = (s: string) => SEMS.indexOf(s);
  const cap = SEMS.map((s) => Math.min(rules.creditsPerSem, o.caps?.[s] ?? rules.creditsPerSem));
  const courses = r.items.filter((i) => credited(i) && at(i.sem) >= 0);
  const loads = (list: Item[]) => Object.fromEntries(SEMS.map((s) => [s, list.reduce((a, i) => a + (credited(i) && i.sem === s ? i.credits : 0), 0)]));
  const before = loads(r.items);
  const stay = (reason: string, impossible = true): OptResult => ({ impossible, ok: false, reason, items: r.items, moved: [], before, after: before, cost: 0, bound: 0, proven: false });

  // 현장실습이나 교환학생은 학기가 정해진 일이라 옮기지 않는다
  const fixed = courses.filter((i) => i.done || i.kind === "system" || (pins.has(i.id) && at(i.sem) >= start)), free = courses.filter((i) => !fixed.includes(i) && i.credits > 0);
  const base = SEMS.map((s) => fixed.reduce((a, i) => a + (i.sem === s ? i.credits : 0), 0));
  // 과목마다 갈 수 있는 학기와 1학점당 비용
  const unit = free.map((i) => {
    const slots = ix.slots(i.code), first = Math.min(...slots.map((s) => Number(s[0])), 9);
    return SEMS.map((s, j) => {
      if (j < start || !ix.isOpen(i.code, s) || (slots.length && Number(s[0]) < first && s !== i.sem)) return INF;
      const year = slots.length ? Math.min(...slots.map((x) => Math.abs(Number(x[0]) - Number(s[0])))) : 0;
      return w.year * year + (s === i.sem ? 0 : w.move) + (s[0] === "4" ? w.senior : 0);
    });
  });
  const stuck = free.find((_, k) => unit[k].every((c) => c === INF));
  if (stuck) return stay(`${stuck.title}: 남은 학기에 열리지 않아 자리를 찾지 못했어요.`);

  const low = lowerBound(free.map((i) => i.credits), unit, base, cap, w.load);
  if (low.short > 0) return stay(`이 조건으로는 ${low.short}학점이 들어갈 자리가 없어요. 줄인 학기의 학점을 늘리거나 계절학기를 함께 생각해 보세요.`);

  // 선후 과목 쌍: a는 b보다 앞 학기여야 한다. 번호가 음수면 고정된 과목
  const known = [...free.map((i, k) => ({ i, k })), ...fixed.map((i) => ({ i, k: -1 }))].map((x) => ({ ...x, st: step(x.i.title) })).filter((x) => x.st);
  const pairs = known.flatMap((a) => known.filter((b) => a.st![0] === b.st![0] && a.st![1] + 1 === b.st![1] && (a.k >= 0 || b.k >= 0)).map((b) => ({ a, b })));
  const mine = free.map((_, k) => pairs.filter((p) => p.a.k === k || p.b.k === k));

  const n = free.length, can = unit.map((u) => u.flatMap((c, j) => (c < INF ? [j] : [])));
  let best: number[] | null = null, bestCost = Infinity;
  const sem = (x: { i: Item; k: number }, pos: number[]) => (x.k < 0 ? at(x.i.sem) : pos[x.k]);
  const semCost = (j: number, l: number) => w.load * (base[j] + l) ** 2 + (l > 0 ? BROKEN * Math.max(0, base[j] + l - cap[j]) : 0);
  for (let run = 0; run < 6 && bestCost > low.cost; run++) {
    const rnd = random(run + 1);
    // 첫 시도는 지금 계획에서, 나머지는 흩어 놓고 시작한다
    const pos = free.map((i, k) => (run === 0 && can[k].includes(at(i.sem)) ? at(i.sem) : can[k][Math.floor(rnd() * can[k].length)]));
    const load = SEMS.map((_, j) => free.reduce((a, i, k) => a + (pos[k] === j ? i.credits : 0), 0));
    const wrong = (k: number) => mine[k].reduce((a, p) => a + (sem(p.a, pos) >= sem(p.b, pos) ? BROKEN : 0), 0);
    let cost = free.reduce((a, i, k) => a + unit[k][pos[k]] * i.credits, 0) + load.reduce((a, l, j) => a + semCost(j, l), 0) + pairs.reduce((a, p) => a + (sem(p.a, pos) >= sem(p.b, pos) ? BROKEN : 0), 0);
    const keep = () => { if (cost < bestCost && cost < BROKEN + low.cost && feasible(pos, load)) { bestCost = cost; best = [...pos]; } };
    keep();
    const steps = 1500 + n * 160;
    for (let t = 0; t < steps && n && bestCost > low.cost; t++) {
      const heat = 120 * (1 - t / steps) ** 2 + 0.5;
      const a = Math.floor(rnd() * n), from = pos[a];
      let to: number, b = -1;
      if (rnd() < 0.5) { to = can[a][Math.floor(rnd() * can[a].length)]; } else { b = Math.floor(rnd() * n); to = pos[b]; if (unit[a][to] >= INF || unit[b][from] >= INF) continue; }
      if (to === from) continue;
      const ca = free[a].credits, cb = b < 0 ? 0 : free[b].credits;
      const old = semCost(from, load[from]) + semCost(to, load[to]) + unit[a][from] * ca + (b < 0 ? 0 : unit[b][to] * cb) + wrong(a) + (b < 0 ? 0 : wrong(b));
      pos[a] = to; if (b >= 0) pos[b] = from;
      const next = semCost(from, load[from] - ca + cb) + semCost(to, load[to] + ca - cb) + unit[a][to] * ca + (b < 0 ? 0 : unit[b][from] * cb) + wrong(a) + (b < 0 ? 0 : wrong(b));
      const d = next - old;
      if (d <= 0 || rnd() < Math.exp(-d / heat)) { load[from] += cb - ca; load[to] += ca - cb; cost += d; keep(); } else { pos[a] = from; if (b >= 0) pos[b] = to; }
    }
  }
  function feasible(pos: number[], load: number[]) { return load.every((l, j) => l === 0 || base[j] + l <= cap[j]) && pairs.every((p) => sem(p.a, pos) < sem(p.b, pos)); }
  const exact = prove(free.map((i) => i.credits), unit, base, cap, w.load, pairs.map((p) => ({ a: p.a.k, b: p.b.k, aSem: at(p.a.i.sem), bSem: at(p.b.i.sem) })), bestCost);
  if (exact.pos) { best = exact.pos; bestCost = exact.cost; }
  const bound = Math.min(bestCost, Math.max(low.cost, exact.bound));
  if (!best) return stay(exact.done ? "선후 과목과 학점 상한을 모두 지키는 배치가 없어요. 조건을 하나 풀어 보세요." : "선후 과목과 학점 상한을 함께 지키는 배치를 찾지 못했어요. 조건을 하나 풀어 보세요.", exact.done);
  const to = new Map(free.map((i, k) => [i.id, SEMS[best![k]]]));
  const items = r.items.map((i) => (to.has(i.id) && to.get(i.id) !== i.sem ? { ...i, sem: to.get(i.id)! } : i));
  const moved = free.filter((i) => to.get(i.id) !== i.sem).map((i) => ({ id: i.id, title: i.title, from: i.sem, to: to.get(i.id)! })).sort((a, b) => a.to.localeCompare(b.to));
  return { ok: true, impossible: false, items, moved, before, after: loads(items), cost: bestCost, bound, proven: bestCost <= bound };
}

interface Pair { a: number; b: number; aSem: number; bSem: number }
const MAX_ROOTS = 4096, MAX_NODES = 3000;
/** 분기한정법. 지금까지 찾은 비용(limit)보다 나은 배치가 있으면 돌려주고, 없으면 없다는 것을 확인한다 */
function prove(credits: number[], unit: number[][], base: number[], cap: number[], weight: number, pairs: Pair[], limit: number) {
  const size = 3, same = credits.flatMap((c, k) => (c === size ? [k] : [])), odd = credits.flatMap((c, k) => (c === size ? [] : [k]));
  const can = (k: number) => unit[k].flatMap((u, j) => (u < INF ? [j] : []));
  if (odd.reduce((a, k) => a * can(k).length, 1) > MAX_ROOTS) return { done: false, bound: 0, cost: limit, pos: null };
  interface Node { cost: number; pos: number[]; odd: Map<number, number>; lo: number[]; hi: number[] }
  const solve = (fix: Map<number, number>, lo: number[], hi: number[]): Node | null => {
    const load = [...base];
    let cost = 0;
    for (const [k, j] of fix) { if (j < lo[k] || j > hi[k]) return null; load[j] += credits[k]; cost += unit[k][j] * credits[k]; }
    if (load.some((l, j) => l > cap[j] && l > base[j])) return null;
    const at = assign(same.map((k) => unit[k].map((u, j) => (j < lo[k] || j > hi[k] ? INF : u * size))), load, cap, weight, size);
    if (!at) return null;
    const pos = credits.map((_, k) => fix.get(k) ?? 0);
    same.forEach((k, x) => { pos[k] = at[x]; load[at[x]] += size; cost += unit[k][at[x]] * size; });
    return { cost: cost + load.reduce((a, l) => a + weight * l * l, 0), pos, odd: fix, lo, hi };
  };
  const open: Node[] = [];
  const push = (n: Node | null) => { if (n && n.cost < limit) open.push(n); };
  const lo = credits.map(() => 0), hi = credits.map(() => SEMS.length - 1);
  let fixes: Map<number, number>[] = [new Map()];
  for (const k of odd) fixes = fixes.flatMap((f) => can(k).map((j) => new Map(f).set(k, j)));
  for (const f of fixes) push(solve(f, lo, hi));
  for (let n = 0; open.length; n++) {
    let m = 0;
    for (let i = 1; i < open.length; i++) if (open[i].cost < open[m].cost) m = i;
    const x = open[m];
    if (n >= MAX_NODES) return { done: false, bound: x.cost, cost: limit, pos: null };
    open[m] = open[open.length - 1]; open.pop();
    const sem = (k: number, fixed: number) => (k < 0 ? fixed : x.pos[k]);
    const bad = pairs.find((p) => sem(p.a, p.aSem) >= sem(p.b, p.bSem));
    // 가장 싼 가지가 순서까지 지키면 그것이 최적이다
    if (!bad) return { done: true, bound: x.cost, cost: x.cost, pos: x.pos };
    // a가 b의 지금 학기보다 앞이거나, 아니면 b가 더 뒤로 가야 한다. 두 경우가 모든 가능성을 덮는다
    const t = sem(bad.b, bad.bSem);
    if (bad.a >= 0) { const h = [...x.hi]; h[bad.a] = Math.min(h[bad.a], t - 1); push(solve(x.odd, x.lo, h)); }
    if (bad.b >= 0) { const l = [...x.lo]; l[bad.b] = Math.max(l[bad.b], t + 1); push(solve(x.odd, l, x.hi)); }
  }
  return { done: true, bound: limit, cost: limit, pos: null };
}
/** 크기가 같은 과목을 학기에 나누는 최소비용흐름. 한 과목씩 넣으며, 필요하면 이미 넣은 과목을 다른 학기로 밀어낸다 */
function assign(cost: number[][], base: number[], cap: number[], weight: number, size: number): number[] | null {
  const m = SEMS.length, load = [...base], at: number[] = [];
  const grow = (j: number) => (load[j] + size > cap[j] ? INF : weight * ((load[j] + size) ** 2 - load[j] ** 2));
  for (let k = 0; k < cost.length; k++) {
    // push[j][l]: j학기의 과목 하나를 l학기로 옮길 때 드는 가장 작은 비용
    const shift = Array.from({ length: m }, () => Array(m).fill(INF)), who = Array.from({ length: m }, () => Array(m).fill(-1));
    for (let x = 0; x < k; x++) for (let l = 0; l < m; l++) { const j = at[x], d = cost[x][l] - cost[x][j]; if (l !== j && cost[x][l] < INF && d < shift[j][l]) { shift[j][l] = d; who[j][l] = x; } }
    const dist = cost[k].map((c) => (c < INF ? c : Infinity)), via = Array(m).fill(-1);
    for (let r = 0, more = true; r < m && more; r++) { more = false; for (let j = 0; j < m; j++) for (let l = 0; l < m; l++) if (shift[j][l] < INF && dist[j] + shift[j][l] < dist[l] - 1e-9) { dist[l] = dist[j] + shift[j][l]; via[l] = j; more = true; } }
    let end = -1, best = Infinity;
    for (let j = 0; j < m; j++) { const g = grow(j); if (g < INF && dist[j] + g < best) { best = dist[j] + g; end = j; } }
    if (end < 0) return null;
    load[end] += size;
    let j = end;
    while (via[j] >= 0) { at[who[via[j]][j]] = j; j = via[j]; }
    at[k] = j;
  }
  return at;
}

/** 과목을 쪼갤 수 있다고 풀어 준 문제의 최소 비용. short는 끝내 들어가지 못한 학점 */
function lowerBound(credits: number[], unit: number[][], base: number[], cap: number[], weight: number) {
  const n = credits.length, S = n + SEMS.length, T = S + 1, to: number[] = [], room: number[] = [], price: number[] = [], out: number[][] = Array.from({ length: T + 1 }, () => []);
  const edge = (a: number, b: number, c: number, p: number) => { out[a].push(to.length); to.push(b); room.push(c); price.push(p); out[b].push(to.length); to.push(a); room.push(0); price.push(-p); };
  credits.forEach((c, k) => { edge(S, k, c, 0); unit[k].forEach((u, j) => { if (u < INF) edge(k, n + j, c, u); }); });
  // 학점²은 볼록해서 1학점 늘 때마다 비용이 커지는 선 여러 개로 나누어도 값이 같다
  SEMS.forEach((_, j) => { for (let l = base[j]; l < cap[j]; l++) edge(n + j, T, Math.min(1, cap[j] - l), weight * (2 * l + 1)); });
  let cost = weight * base.reduce((a, b) => a + b * b, 0), left = credits.reduce((a, b) => a + b, 0);
  while (left > 0) {
    const dist = Array(T + 1).fill(Infinity), via = Array(T + 1).fill(-1), queue = [S], on = Array(T + 1).fill(false);
    dist[S] = 0;
    for (let q = 0; q < queue.length; q++) {
      const a = queue[q]; on[a] = false;
      for (const e of out[a]) if (room[e] > 0 && dist[a] + price[e] < dist[to[e]] - 1e-9) { dist[to[e]] = dist[a] + price[e]; via[to[e]] = e; if (!on[to[e]]) { on[to[e]] = true; queue.push(to[e]); } }
    }
    if (dist[T] === Infinity) break;
    let f = left;
    for (let v = T; v !== S; v = to[via[v] ^ 1]) f = Math.min(f, room[via[v]]);
    for (let v = T; v !== S; v = to[via[v] ^ 1]) { room[via[v]] -= f; room[via[v] ^ 1] += f; }
    cost += f * dist[T]; left -= f;
  }
  return { cost, short: left };
}
function random(seed: number) { let a = seed * 0x9e3779b9; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
