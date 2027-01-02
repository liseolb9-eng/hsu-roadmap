import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index, check, summarize } from "../shared/plan.ts";
import { draft } from "../shared/draft.ts";
import { optimize, type Goal } from "../shared/optimize.ts";
import { guard, verify } from "../shared/verify.ts";
import { safeDraft } from "../shared/safe.ts";
import { recommend, recommendSecondTrack, stability } from "../shared/recommend.ts";
import { SEMS, type Item } from "../shared/types.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const tags = JSON.parse(readFileSync(new URL("../data/interests.json", import.meta.url), "utf8"));
const cat = ix.catalog, list = cat.tracks.filter((t) => t.source !== "none");
const pairs = list.flatMap((a) => list.filter((b) => b !== a).map((b) => [a, b] as const));
const make = (a: (typeof list)[0], b: (typeof list)[0]) => ({ track1: a.id, track2: b.id, items: draft(ix, { track1: a.id, track2: b.id, career: "", now: "1-1", path1: a.paths[0]?.career, path2: b.paths[0]?.career }) });
const failed = (r: Parameters<typeof verify>[1]) => verify(cat, r).filter((x) => x.status === "fail").map((x) => x.id);

test("독립 검증기가 모든 트랙 조합의 초안을 통과시킨다", () => {
  const bad = pairs.map(([a, b]) => [a.name, b.name, ...failed(make(a, b))]).filter((x) => x.length > 2);
  assert.equal(bad.length, 0, JSON.stringify(bad.slice(0, 8)));
});

test("일부러 넣은 오류를 모두 잡아낸다", () => {
  let n = 0;
  const kinds: Record<string, [string, (l: Item[]) => Item[] | null]> = {
    "닫힌 학기": ["term", (l) => { const i = l.find((x) => x.code && ix.terms(x.code).length === 1)!; return l.map((x) => (x === i ? { ...x, sem: x.sem[0] + (x.sem[2] === "1" ? "-2" : "-1") } : x)); }],
    "학점 초과": ["cap", (l) => { const o = l.filter((x) => x.open); return o.length < 6 ? null : l.map((x) => (o.includes(x) ? { ...x, sem: "2-1" } : x)); }],
    "없는 과목": ["exist", (l) => l.map((x, k) => (k === 0 ? { ...x, code: "ZZZ9999" } : x))],
    "학점 조작": ["exist", (l) => { const i = l.findIndex((x) => x.code); return l.map((x, k) => (k === i ? { ...x, credits: x.credits + 1 } : x)); }],
    "중복 과목": ["dup", (l) => [...l, { ...l.find((x) => x.code)!, id: "again" }]],
    "학점 부족": ["total", (l) => l.slice(0, -1)],
    "교양필수 누락": ["general", (l) => l.filter((x) => x.code !== "GEN0925")],
    "전공필수 누락": ["major전필", (l) => l.filter((x) => !(x.code && list.some((t) => t.courses.some((o) => o.code === x.code && o.type === "전필"))))],
    "순서 뒤집힘": ["order", (l) => { for (const a of l) { const m = /^(.+?)(1|Ⅰ)$/.exec(a.title), b = m && l.find((x) => x.title === m[1] + (m[2] === "1" ? "2" : "Ⅱ")); if (b) return l.map((x) => (x === a ? { ...x, sem: "4-2" } : x === b ? { ...x, sem: "1-1" } : x)); } return null; }],
  };
  const seen: Record<string, number> = {};
  for (const [a, b] of pairs.filter((_, k) => k % 11 === 0)) {
    const r = make(a, b);
    for (const [name, [id, fn]] of Object.entries(kinds)) {
      const items = fn(r.items);
      if (!items) continue;
      n++; seen[name] = (seen[name] ?? 0) + 1;
      assert.ok(failed({ ...r, items }).includes(id) || (id === "major전필" && failed({ ...r, items }).includes("major")), `${name}: ${a.name}+${b.name}`);
    }
  }
  assert.equal(Object.keys(seen).length, Object.keys(kinds).length);
  console.log(`오류 주입 ${n}건 모두 검출`, seen);
});

test("두 검사기(plan.ts와 verify.ts)의 판정이 같다", () => {
  const map: Record<string, string> = { over: "cap", term: "term", step: "order" };
  let a = 7; const rnd = () => ((a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  for (const [x, y] of pairs.filter((_, k) => k % 13 === 0)) {
    const r = make(x, y);
    const items = r.items.map((i) => (rnd() < 0.15 ? { ...i, sem: SEMS[Math.floor(rnd() * 8)] } : i));
    const one = new Set(check(ix, { id: "", title: "", career: "", after: "", goals: {}, ...r, items }, "1-1").flatMap((c) => { const k = Object.keys(map).find((p) => c.id.startsWith(p)); return k ? [map[k]] : []; }));
    const two = new Set(failed({ ...r, items }));
    assert.deepEqual([...two].filter((v) => Object.values(map).includes(v)).sort(), [...one].sort(), `${x.name}+${y.name}`);
    assert.equal(two.has("total"), summarize(ix, { ...r, items }).total.plan < 130);
  }
});

test("이수 기록을 바꾼 결과는 막는다", () => {
  const r = make(list[0], list[1]);
  const before = { ...r, items: r.items.map((i, k) => (k < 4 ? { ...i, done: true, grade: "B0" } : i)) };
  assert.equal(guard(cat, before, before, { sameCourses: true }).ok, true);
  assert.equal(guard(cat, before, { ...before, items: before.items.map((i, k) => (k === 0 ? { ...i, grade: "A+" } : i)) }).ok, false);
  assert.equal(guard(cat, before, { ...before, items: before.items.slice(0, -1) }, { sameCourses: true }).ok, false);
  assert.equal(guard(cat, before, before, { caps: { "3-2": 3 } }).ok, false, "학생이 정한 학점 상한도 지켜야 한다");
});

test("최적화 결과는 늘 검증을 통과하고, 상한과 고정한 과목을 지킨다", () => {
  let proven = 0, n = 0;
  for (const [k, [a, b]] of pairs.entries()) {
    if (k % 17) continue;
    const r = make(a, b), goal = (["balance", "keep"] as Goal[])[(k / 17) % 2], pin = r.items[5].id;
    const caps = k % 2 ? { "3-2": 9 } : undefined;
    const o = optimize(ix, r, "1-1", { goal, caps, pins: [pin] });
    if (!o.ok) { assert.ok(o.reason); continue; }
    n++; if (o.proven) proven++;
    const g = guard(cat, r, { ...r, items: o.items }, { caps, sameCourses: true });
    assert.ok(g.ok, `${a.name}+${b.name} ${g.blocked}`);
    assert.ok(o.cost >= o.bound - 1e-6);
    assert.equal(o.items.find((i) => i.id === pin)!.sem, r.items[5].sem);
    assert.deepEqual(optimize(ix, r, "1-1", { goal, caps, pins: [pin] }).items, o.items, "같은 입력에는 같은 답");
  }
  assert.ok(proven / n > 0.95, `${proven}/${n}`);
});

test("작은 문제에서는 모든 경우를 다 세어 본 답과 최적화의 답이 같다", () => {
  // 비용 함수를 여기서 따로 계산해 풀이와 대조한다
  const w = { balance: [4, 6, 1], keep: [1, 6, 30] } as const;
  let a = 99, tried = 0; const rnd = () => ((a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let run = 0; run < 90; run++) {
    const t = list[Math.floor(rnd() * list.length)], from = "3-1", goal = (["balance", "keep"] as Goal[])[run % 2], [wl, wy, wm] = w[goal];
    const pool = [...t.courses].sort(() => rnd() - 0.5).slice(0, 5 + (run % 2));
    // 선후 과목이 자주 걸리도록 이어지는 과목을 일부러 넣는다
    const chain = t.courses.filter((o) => /(1|2|Ⅰ|Ⅱ)$/.test(ix.course(o.code).name)).slice(0, 2);
    const items: Item[] = [...new Set([...chain, ...pool])].slice(0, 7).map((o, k) => ({ id: "x" + k, kind: "course", code: o.code, title: ix.course(o.code).name, credits: ix.course(o.code).credits, sem: SEMS[4 + Math.floor(rnd() * 4)] }));
    const caps = { "3-1": 6, "3-2": 6, "4-1": 9, "4-2": 6 };
    const opts = items.map((i) => { const sl = ix.slots(i.code), first = Math.min(...sl.map((s) => +s[0])); return SEMS.slice(4).filter((s) => ix.isOpen(i.code, s) && (+s[0] >= first || s === i.sem)).map((s) => ({ s, c: i.credits * (wy * Math.min(...sl.map((x) => Math.abs(+x[0] - +s[0]))) + (s === i.sem ? 0 : wm)) })); });
    let best = Infinity;
    const go = (k: number, at: Item[], cost: number) => {
      if (k === items.length) {
        const load = SEMS.slice(4).map((s) => [s, at.reduce((x, i) => x + (i.sem === s ? i.credits : 0), 0)] as const);
        if (load.some(([s, l]) => l > caps[s as keyof typeof caps])) return;
        if (verify(cat, { track1: t.id, track2: "", items: at }).find((r) => r.id === "order")!.status === "fail") return;
        best = Math.min(best, cost + load.reduce((x, [, l]) => x + wl * l * l, 0));
        return;
      }
      for (const o of opts[k]) if (cost + o.c < best) go(k + 1, [...at, { ...items[k], sem: o.s }], cost + o.c);
    };
    go(0, [], 0);
    const o = optimize(ix, { items }, from, { goal, caps });
    assert.equal(o.ok, best < Infinity, `${run} ${o.reason}`);
    if (o.ok) { tried++; assert.ok(o.proven); assert.equal(o.cost, best, `run ${run} ${t.name} ${goal}`); }
  }
  assert.ok(tried > 30, String(tried));
  console.log(`전수 탐색과 대조한 문제 90개(배치 가능 ${tried}개) 모두 일치`);
});

test("추천 안정성: 근거가 뚜렷하면 높고, 같은 입력에는 같은 값이 나온다", () => {
  const top = recommend(ix, tags, ["data", "code"], "데이터 분석", [])[0].track.id;
  const s = stability(ix, tags, ["data", "code"], "데이터 분석", [], []);
  assert.ok(s.get(top)! >= 80, String(s.get(top)));
  assert.deepEqual(stability(ix, tags, ["data", "code"], "데이터 분석", [], []), s);
  assert.ok([...s.values()].every((v) => v <= 100));
});

test("화면에 보여 주는 초안(다듬기까지)은 검증을 통과하고, 성적이 있는 학생의 기록을 지킨다", () => {
  for (const [a, b] of pairs.filter((_, k) => k % 19 === 0)) {
    const d = { track1: a.id, track2: b.id, career: "" };
    const first = safeDraft(ix, { ...d, now: "1-1" });
    assert.ok(first.ok, `${a.name}+${b.name} ${first.blocked}`);
    assert.deepEqual(failed({ ...d, items: first.items }), [], `${a.name}+${b.name}`);
    const keep = first.items.map((i, k) => (i.sem < "3-1" && !i.open ? { ...i, done: true, grade: k % 9 === 0 ? "F" : "B+" } : i));
    const next = safeDraft(ix, { ...d, now: "3-1", keep });
    assert.ok(next.ok, `${a.name}+${b.name} 3-1 ${next.blocked}`);
    for (const i of keep.filter((x) => x.done)) assert.deepEqual(next.items.find((x) => x.id === i.id), i);
  }
});

test("흔들림 횟수는 화면에 나오는 추천과 같은 방법으로 센다", () => {
  let cards = 0, zero = 0;
  for (const first of ix.catalog.tracks.slice(0, 20)) for (const like of ["code", "data", "biz"]) {
    const list = recommendSecondTrack(ix, tags, first.id, [like], "", []).slice(0, 4), s = stability(ix, tags, [like], "", [], [], [], { first: first.id, top: 4 });
    assert.ok(!s.has(first.id));
    for (const m of list) { cards++; if (!s.get(m.track.id)) zero++; }
  }
  assert.ok(cards > 100); assert.equal(zero, 0);
  const only = new Set(ix.catalog.tracks.slice(0, 10).map((t) => t.id)), s = stability(ix, tags, ["code"], "", [], [], [], { ok: (id) => only.has(id), top: 4 });
  assert.ok([...s.keys()].every((id) => only.has(id)));
});
