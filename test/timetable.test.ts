import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index, check, rules, summarize } from "../shared/plan.ts";
import { safeDraft } from "../shared/safe.ts";
import { verify } from "../shared/verify.ts";
import { SEMS, type Item } from "../shared/types.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const cat = ix.catalog, id = (n: string) => cat.tracks.find((t) => t.name === n)!.id;

test("모든 트랙에 과목표가 있고 과목, 모듈, 영역의 값이 서로 맞는다", () => {
  for (const t of cat.tracks) {
    assert.notEqual(t.source, "none", t.name);
    for (const o of t.courses) { assert.ok(ix.course(o.code), o.code); assert.ok(o.slots.length && o.slots.every((s) => SEMS.includes(s)), o.code); }
    assert.equal(new Set(t.courses.map((o) => o.code)).size, t.courses.length, t.name);
    for (const m of t.modules) for (const c of m.courses) assert.ok(ix.offer(t.id, c), `${t.name} ${m.name} ${c}`);
  }
  assert.ok(cat.general.every((o) => !o.area || rules.areas.includes(o.area)));
  assert.ok(cat.general.filter((o) => o.area).length > 150);
});

test("새로 채운 트랙도 초안이 졸업요건을 채우고, 시간표로 만든 표임을 알린다", () => {
  for (const [a, b] of [["부동산트랙", "기업경영트랙"], ["인테리어디자인트랙", "VMD·전시디자인트랙"], ["부동산트랙", "인테리어디자인트랙"]]) {
    const r = { track1: id(a), track2: id(b) }, d = safeDraft(ix, { ...r, career: "", now: "1-1" });
    assert.ok(d.ok, d.blocked.join());
    const v = verify(cat, { ...r, items: d.items });
    assert.deepEqual(v.filter((x) => x.status === "fail").map((x) => x.name + x.detail), [], a + b);
    assert.ok(v.some((x) => x.id === "timetable" && x.status === "ask"));
  }
});

test("열린 기록이 없는 과목은 통과로 꾸미지 않고 알린다", () => {
  const t = cat.tracks.find((x) => x.source === "table" && x.courses.some((o) => ix.unseen(o.code)))!;
  const item = (code: string): Item => ({ id: code, kind: "course", sem: "3-1", title: ix.course(code).name, credits: ix.course(code).credits, code });
  const gone = t.courses.find((o) => ix.unseen(o.code))!.code, ok = t.courses.find((o) => !ix.unseen(o.code))!.code;
  const of = (l: Item[]) => verify(cat, { track1: t.id, track2: "", items: l }).find((x) => x.id === "opened")!;
  assert.equal(of([item(ok), item(gone)]).status, "ask"); assert.ok(of([item(gone)]).detail.includes(ix.course(gone).name));
  assert.equal(of([item(ok)]).status, "pass");
});

test("선택필수교양 영역을 과목 코드로 자동으로 센다", () => {
  const pick = (areas: string[]) => { const used = new Set<string>(); return areas.map((a, n): Item => { const o = cat.general.find((x) => x.type === "선필교" && x.area === a && !used.has(x.code) && ix.course(x.code).credits === 3)!; used.add(o.code); return { id: "g" + n, kind: "course", sem: "2-1", title: ix.course(o.code).name, credits: 3, code: o.code }; }); };
  const [A, B, C, D] = rules.areas, base = { id: "r", title: "", career: "", track1: id("웹공학트랙"), track2: "", after: "", goals: {} };
  const area = (l: Item[]) => ({ v: verify(cat, { ...base, items: l }).find((x) => x.id === "areas"), c: check(ix, { ...base, items: l }, "1-1").some((x) => x.id === "area") });
  const good = area(pick([A, B, C, D, A])), bad = area(pick([A, A, A, B, B]));
  assert.equal(good.v?.status, "pass"); assert.equal(good.c, false);
  assert.equal(bad.v?.status, "ask"); assert.equal(bad.c, true);
  assert.equal(area(pick([A])).v, undefined);
  assert.ok(summarize(ix, { ...base, items: pick([A]) }).zones.gen.plan === 3);
});
