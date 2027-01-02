import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adjust, lighter } from "../shared/adjust.ts";
import { draft } from "../shared/draft.ts";
import { Index, rules, summarize } from "../shared/plan.ts";
import { SEMS, type Item } from "../shared/types.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const make = (track1: string, track2: string) => ({ track1, track2, items: draft(ix, { track1, track2, career: "", now: "1-1" } as Parameters<typeof draft>[1]) });
const PAIRS = [["T19", "T21"], ["T02", "T28"], ["T09", "T10"], ["T33", "T25"], ["T05", "T15"]];
const credits = (r: ReturnType<typeof make>, items: Item[]) => summarize(ix, { ...r, items }).sems;
const same = (a: Item[], b: Item[]) => assert.deepEqual(a.map((i) => i.id).sort(), b.map((i) => i.id).sort(), "빠지거나 늘어난 과목이 없다");

test("적게 듣는다고 하면 그 학기만 줄이고 앞 학기는 건드리지 않는다", () => {
  let moved = 0;
  for (const [a, b] of PAIRS) for (const from of ["1-2", "2-2", "3-1"]) for (const cap of [12, 15]) {
    const r = make(a, b), o = adjust(ix, r, { from, cap });
    same(r.items, o.items);
    if (!o.ok) { assert.ok(o.reason); assert.deepEqual(o.items, r.items, "못 하면 그대로 둔다"); continue; }
    moved += o.moved.length;
    const sems = credits(r, o.items);
    assert.ok(sems[from].credits <= cap);
    for (const s of SEMS) assert.ok(sems[s].credits <= rules.creditsPerSem, s);
    const before = (l: Item[]) => l.filter((i) => i.sem < from).map((i) => i.id + i.sem).sort();
    assert.deepEqual(before(o.items), before(r.items));
  }
  assert.ok(moved > 20, `옮긴 과목 ${moved}`);
});

test("못 듣게 된 과목은 그 학기에서 빠지고, 열리는 뒤 학기로 간다", () => {
  let ok = 0, no = 0;
  for (const [a, b] of PAIRS) for (const from of ["1-2", "2-1", "3-2"]) {
    const r = make(a, b);
    for (const i of r.items.filter((x) => x.sem === from && x.code)) {
      const o = adjust(ix, r, { from, missed: [i.id] });
      if (!o.ok) { no++; assert.ok(o.reason); continue; }
      ok++;
      const now = o.items.find((x) => x.id === i.id)!;
      assert.ok(now.sem > from && ix.isOpen(i.code, now.sem), `${i.title} ${now.sem}`);
      same(r.items, o.items);
    }
  }
  assert.ok(ok > no, `찾음 ${ok}, 못 찾음 ${no}`);
});

test("듣는 중인 학기에 이수 표시가 없어도 옮기지 않고, 마지막 학기에는 까닭을 말한다", () => {
  const r = make("T19", "T21"), o = adjust(ix, r, { from: "3-2", cap: 9 });
  assert.ok(o.moved.every((m) => m.from >= "3-2" && m.to >= "3-2"));
  const last = r.items.find((i) => i.sem === "4-2" && i.code)!, x = adjust(ix, r, { from: "4-2", missed: [last.id] });
  assert.ok(!x.ok && x.reason);
});

test("현장실습 학점보다 적게는 고를 수 없고, 실습은 옮기지 않는다", () => {
  const r = make("T19", "T21"), sys: Item = { id: "sys", kind: "system", sem: "3-2", title: "현장실습", credits: 12 };
  const items = [...r.items, sys];
  assert.deepEqual(lighter(items, "3-2"), [15, 12]);
  const o = adjust(ix, { ...r, items }, { from: "3-2", cap: 12 });
  if (o.ok) assert.equal(o.items.find((i) => i.id === "sys")!.sem, "3-2");
  else assert.ok(o.reason);
});

test("4학년을 줄일 때는 3학년으로 당겨 듣는 것까지 찾고, 지금 학기에는 넣지 않는다", () => {
  let pulled = 0, later = 0, only = 0;
  for (const [a, b] of PAIRS) for (const from of ["4-1", "4-2"]) for (const cap of [12, 15]) {
    const r = make(a, b), o = adjust(ix, r, { from, since: "3-1", cap }), late = adjust(ix, r, { from, cap });
    same(r.items, o.items);
    if (late.ok) { later++; assert.ok(o.ok, "뒤로 미뤄서 되던 것은 당길 수 있어도 된다"); }
    if (!o.ok) continue;
    if (!late.ok) only++;
    assert.ok(credits(r, o.items)[from].credits <= cap);
    for (const m of o.moved) { assert.ok(m.from >= "3-1" && m.to >= "3-1"); if (m.from[0] === "4" && m.to[0] === "3") pulled++; }
    for (const i of o.items.filter((x) => x.code)) assert.ok(ix.isOpen(i.code, i.sem) || r.items.find((x) => x.id === i.id)!.sem === i.sem);
  }
  assert.ok(pulled > 5 && only > 0, `당긴 과목 ${pulled}, 미루기만 될 때 ${later}, 당겨야만 되는 것 ${only}`);
});
