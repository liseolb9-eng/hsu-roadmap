import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { draft } from "../shared/draft.ts";
import { optimize } from "../shared/optimize.ts";
import { Index, rules, spareSlots, summarize } from "../shared/plan.ts";
import { guard, verify } from "../shared/verify.ts";
import { ROWS, rowOf, schoolActs } from "../shared/more.ts";
import { SEMS, type Item } from "../shared/types.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const cat = read("../data/catalog.json"), ix = new Index(cat), act = read("../data/activities.json");
const plan = (items: Item[]) => ({ track1: "T19", track2: "T21", items });
const base = draft(ix, { track1: "T19", track2: "T21", career: "", now: "1-1" } as Parameters<typeof draft>[1]);
const sys = (credits: number, sem = "3-2", more: Partial<Item> = {}): Item => ({ id: "sys", kind: "system", sem, title: "IPP 장기현장실습", credits, ...more });
const total = (items: Item[]) => { const t = summarize(ix, plan(items)).total; return t.done + t.plan; };

test("학사제도마다 이로운 점과 묶음이 있고, 학점 범위는 한 학기 상한 안이다", () => {
  const groups = new Set(["act", "major", "time"]);
  for (const x of act.systems) {
    assert.ok(groups.has(x.group) && x.good && x.note, x.name);
    if (x.credits) assert.ok(x.group === "act" && x.credits[0] > 0 && x.credits[0] <= x.credits[1] && x.credits[1] <= rules.creditsPerSem, x.name);
  }
});

test("스펙 쌓기에는 해 보는 활동만 나오고, 학년마다 먼저 볼 것이 두세 개다", () => {
  const acts = act.systems.filter((x: { group: string }) => x.group === "act").map((x: { name: string }) => x.name).sort();
  for (const sem of SEMS) {
    const { first, rest } = schoolActs(act.systems, sem);
    assert.ok(first.length >= 2 && first.length <= 3, `${sem} ${first.length}`);
    assert.deepEqual([...first, ...rest].map((x) => x.name).sort(), acts, "빠지거나 겹치는 활동이 없다");
    if (sem < "3-1") assert.ok(!first.some((x) => x.note.includes("3~4학년 권장")), sem);
  }
});

test("학사제도와 교외활동은 한 칸에 보이고, 모든 종류가 보일 칸이 있다", () => {
  assert.equal(rowOf("system"), rowOf("external"));
  for (const k of ["course", "extra", "system", "external"] as const) assert.ok(ROWS.some(([r]) => r === rowOf(k)), k);
});

test("내 트랙에서 넣는 전공 제도는 모두 실제 목록에 있는 이름이다", () => {
  const major = new Set(act.systems.filter((x: { group: string }) => x.group === "major").map((x: { name: string }) => x.name));
  const used = new Set(act.programs.map((p: { system?: string }) => p.system).filter(Boolean));
  assert.deepEqual([...used].sort(), [...major].sort());
});

test("학점을 정한 학사제도만 그 학기와 졸업 학점에 더한다", () => {
  const s0 = summarize(ix, plan(base)), none = summarize(ix, plan([...base, sys(0)])), some = summarize(ix, plan([...base, sys(6)]));
  assert.equal(total([...base, sys(0)]), total(base));
  assert.equal(none.sems["3-2"].credits, s0.sems["3-2"].credits);
  assert.equal(total([...base, sys(6)]), total(base) + 6);
  assert.equal(some.sems["3-2"].credits, s0.sems["3-2"].credits + 6);
  assert.equal(some.zoneOf.get("sys")?.zone, "free");
  assert.ok(verify(cat, plan([...base, sys(6)])).some((r) => r.id === "cap" && r.status === "fail") === some.sems["3-2"].credits > rules.creditsPerSem, "검증기도 같은 학점으로 센다");
});

test("자유선택 빈자리를 학점만큼만 대신 채우고, 지난 학기와 고른 과목은 건드리지 않는다", () => {
  for (const c of [0, 2, 3, 6, 15]) {
    const out = spareSlots(base, "3-2", c);
    assert.ok(out.reduce((a, i) => a + i.credits, 0) <= c);
    assert.ok(out.every((i) => i.open && i.zone === "free" && i.sem >= "3-2"));
  }
  const slot = (id: string, sem: string) => ({ id, kind: "course" as const, sem, title: "자유롭게 고르기", credits: 3, zone: "free" as const, open: true });
  assert.deepEqual(spareSlots([slot("a", "2-1"), slot("b", "4-2"), slot("c", "3-2")], "3-2", 3).map((i) => i.id), ["c"], "같은 학기를 먼저");
});

test("최적화는 학점을 받는 학사제도를 옮기지 않고, 다른 과목을 옮겨 학기 상한을 지킨다", () => {
  const out = new Set(spareSlots(base, "3-2", 9)), items = [...base.filter((i) => !out.has(i)), sys(9)];
  const r = optimize(ix, { items }, "1-1", { goal: "keep" });
  assert.ok(r.ok, r.reason);
  assert.equal(r.items.find((i) => i.id === "sys")!.sem, "3-2");
  assert.ok(Object.values(r.after).every((n) => n <= rules.creditsPerSem));
  assert.ok(guard(cat, plan(items), plan(r.items), { sameCourses: true }).ok);
});

test("초안을 다시 만들 때도 학사제도 학점을 세고 자리를 비워 둔다", () => {
  const again = draft(ix, { track1: "T19", track2: "T21", career: "", now: "1-1", keep: [sys(15)] } as Parameters<typeof draft>[1]), s = summarize(ix, plan(again));
  assert.equal(s.total.done + s.total.plan, rules.total);
  assert.ok(Object.values(s.sems).every((x) => x.credits <= rules.creditsPerSem));
});
