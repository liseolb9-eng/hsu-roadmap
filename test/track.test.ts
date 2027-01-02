import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index, isDept } from "../shared/plan.ts";
import { allocate, leftOf, type Side } from "../shared/allocate.ts";
import { openDoors } from "../shared/doors.ts";
import { bridge, pitch } from "../shared/bridge.ts";
import { canFirst, changeNotices, sameBasic, trackNotices, trackRules, trackStage, units } from "../shared/trackrules.ts";
import { guardAllocation, verify } from "../shared/verify.ts";
import type { Item } from "../shared/types.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const cat = ix.catalog, id = (n: string) => cat.tracks.find((t) => t.name === n)!.id, tr = (i: string) => ix.tracks.get(i)!;
const [MO, BI, DI, WE, PU, LA, AI, BA] = ["모바일소프트웨어트랙", "빅데이터트랙", "디지털콘텐츠·가상현실트랙", "웹공학트랙", "공공행정트랙", "법&정책트랙", "AI응용학과", "발레전공"].map(id);
const it = (code: string, k: number, grade = "A0", sem = "2-1"): Item => ({ id: "i" + k, kind: "course", sem, title: ix.course(code).name, credits: ix.course(code).credits, code, done: true, grade });
const pairs = cat.tracks.flatMap((a, i) => cat.tracks.slice(i + 1).map((b) => [a, b] as const)).filter(([a, b]) => a.name.endsWith("트랙") && b.name.endsWith("트랙"));

test("트랙 규칙 자료가 교육과정과 맞는다", () => {
  assert.equal(new Set(units.map((u) => u.id)).size, units.length);
  for (const u of units) for (const t of u.first) assert.ok(ix.tracks.has(t), u.name + t);
  for (const t of cat.tracks) assert.ok(units.some((u) => u.first.includes(t.id)), t.name);
  for (const [t, code] of Object.entries(trackRules.entry.tracks)) assert.equal(ix.offer(t, code)?.type, "전기");
  for (const [a, b] of trackRules.sameBasic) assert.deepEqual(tr(a).courses.filter((o) => o.type === "전기").map((o) => o.code), tr(b).courses.filter((o) => o.type === "전기").map((o) => o.code));
  assert.ok(sameBasic(WE, DI) && !sameBasic(MO, WE) && !sameBasic(MO, MO));
});

test("제1트랙 제한, B0 조건, 선발, 전부(과)를 알린다", () => {
  const ids = (d: Parameters<typeof trackNotices>[1]) => trackNotices(ix, d).map((n) => n.id + ":" + n.level);
  assert.ok(ids({ unit: "soc", track1: WE, track2: PU }).includes("first:bad"));
  assert.ok(!ids({ unit: "soc", track1: PU, track2: WE }).some((x) => x.startsWith("first")));
  assert.ok(canFirst("", WE) && canFirst("free", WE) && !canFirst("free", BA));
  assert.ok(ids({ track1: MO, track2: WE }).filter((x) => x.startsWith("entry")).length === 2);
  assert.deepEqual(ids({ track1: MO, track2: PU, items: [it("CTE0001", 1, "B0")] }), []);
  assert.ok(ids({ track1: MO, track2: PU, items: [it("CTE0001", 1, "C+")] }).includes("entryCTE0001:do"));
  assert.ok(ids({ track1: PU, track2: AI }).includes("limited:do"));
  // 예술학부 학생도 다른 트랙을 제2트랙으로 고를 수 있는 것으로 본다
  assert.ok(!ids({ unit: BA, track1: BA, track2: PU }).some((x) => x.endsWith(":bad")));
  const ch = (now: string, to: [string, string], unit = "soc") => changeNotices(ix, { unit, now, from: [PU, LA], to }).map((n) => n.id);
  assert.deepEqual(ch("2-2", [LA, PU]), []); assert.deepEqual(ch("2-2", [WE, PU]), ["transfer"]); assert.deepEqual(ch("4-2", [LA, PU]), ["when"]); assert.deepEqual(ch("2-2", [PU, WE]), []);
  const v = (unit?: string) => verify(cat, { track1: WE, track2: PU, items: [], goals: unit ? { unit } : {} }).find((r) => r.id === "unit")!.status;
  assert.deepEqual([v(), v("cse"), v("soc")], ["ask", "pass", "fail"]);
});

/** 2의 n제곱 가지를 모두 따지는 기준 풀이 */
function brute(a: string, b: string, items: Item[]) {
  const s = items.filter((i) => ix.offer(a, i.code) && ix.offer(b, i.code)), same = sameBasic(a, b);
  let low = 1e9;
  for (let m = 0; m < 1 << s.length; m++) low = Math.min(low, guardAllocation(cat, { track1: a, track2: b, items }, {}, Object.fromEntries(s.map((i, k) => [i.id, m & (1 << k) ? "t2" : "t1"]))).left.after);
  return { low, n: s.length, same };
}
test("학점 배분이 모든 경우를 따진 답과 같고 독립 검증을 통과한다", () => {
  let checked = 0, helped = 0, seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  for (const [a, b] of pairs) {
    const both = a.courses.filter((o) => ix.offer(b.id, o.code)).map((o) => o.code);
    if (!both.length) continue;
    const pick = (l: string[], n: number) => [...l].sort(() => rnd() - 0.5).slice(0, n);
    const codes = [...new Set([...pick(both, 8), ...pick(a.courses.map((o) => o.code), 5), ...pick(b.courses.map((o) => o.code), 5)])];
    const items = codes.map((c, k) => it(c, k)), al = allocate(ix, { track1: a.id, track2: b.id, items }, {}, sameBasic(a.id, b.id))!;
    if (al.shared.length > 11) continue;
    const at = (k: "now" | "best") => Object.fromEntries(al.shared.map((s) => [s.id, s[k]])) as Record<string, Side>;
    const g = guardAllocation(cat, { track1: a.id, track2: b.id, items }, at("now"), at("best"));
    assert.ok(g.ok, g.blocked.join());
    assert.equal(al.after.t1.left + al.after.t2.left, brute(a.id, b.id, items).low, `${a.name}+${b.name}`);
    assert.equal(g.left.after, al.after.t1.left + al.after.t2.left); assert.equal(g.left.before - g.left.after, al.saved);
    if (!al.saved) assert.equal(al.moves.length, 0);
    checked++; if (al.saved) helped++;
  }
  console.log(`겹치는 과목이 있는 트랙 조합 ${checked}개에서 모든 경우와 대조해 일치, ${helped}개는 남은 학점이 줄어듦`);
  assert.ok(checked > 60);
});

test("과목이 많아도 빠르고, 넣지 말아야 할 과목은 뺀다", () => {
  const both = tr(MO).courses.filter((o) => ix.offer(WE, o.code)).map((o) => o.code), t0 = performance.now();
  const al = allocate(ix, { track1: MO, track2: WE, items: both.map((c, k) => it(c, k)) })!;
  assert.ok(al.shared.length > 30); assert.ok(performance.now() - t0 < 500);
  const x = both[0], y = both[1], items = [it(x, 1, "F", "1-1"), it(x, 2, "B0", "2-1"), { ...it(y, 3), done: false, grade: undefined }, { ...it(both[2], 4), grade: undefined }];
  assert.deepEqual(allocate(ix, { track1: MO, track2: WE, items })!.shared.map((s) => s.id), ["i2"]);
  assert.equal(allocate(ix, { track1: MO, track2: "", items }), null);
  assert.equal(leftOf(3, 15, 39), 0); assert.equal(leftOf(0, 0, 39), 18); assert.equal(leftOf(3, 15, 18), 21);
});

test("배분 검증기가 규칙 위반을 잡아낸다", () => {
  const r = { track1: MO, track2: WE, items: [it("CTE0001", 1), { ...it("V020002", 2), done: false }, it("V020003", 3), it("V020003", 4)] };
  const bad = (to: Record<string, Side>) => guardAllocation(cat, r, {}, to).rules.filter((x) => x.status === "fail").map((x) => x.id);
  assert.ok(bad({ i1: "t2" }).includes("swapBoth")); assert.ok(bad({ i2: "t2" }).includes("swapGraded")); assert.ok(bad({ i3: "t1", i4: "t2" }).includes("swapOnce"));
});

test("문 열어두기: 정한 과목 수로 가장 많은 트랙을 연다", () => {
  const d = openDoors(ix, [PU, MO, BI, WE], 2);
  assert.equal(d.doors.length, 2); assert.deepEqual(new Set(d.open), new Set([PU, MO, BI])); assert.deepEqual(d.closed, [WE]); assert.equal(d.combos, 3);
  const all = openDoors(ix, [PU, MO, BI, WE], 3);
  assert.equal(all.open.length, 4); assert.equal(all.combos, 6); assert.deepEqual(all.spare, { min: 3, max: 6 }); assert.equal(all.limit, 21);
  for (const x of all.doors) if (x.grade) assert.equal(x.sem, "1-1", x.name);
  assert.ok(all.doors.find((x) => x.name === "웹프로그래밍기초")!.extra.includes(DI));
  assert.equal(openDoors(ix, [PU, MO], 2, { taken: ["CTE0001"] }).doors.length, 1);
  assert.ok(openDoors(ix, [PU, MO], 2, { now: "1-2" }).doors.every((x) => x.sem === "1-2"));
  assert.ok(openDoors(ix, [PU, MO, WE], 3, { load: { "1-1": 17, "1-2": 17 } }).doors.every((x) => x.sem === ""));
});

test("다리: 겹치는 과목과 문장은 실제 자료에서만 나온다", () => {
  const b = bridge(ix, MO, WE)!, names = new Set(tr(MO).courses.map((o) => ix.course(o.code).name));
  assert.ok(b.shared.length > 30 && b.shared.every((n) => names.has(n)));
  assert.equal(bridge(ix, MO, id("패션마케팅트랙"))!.shared.length, 0); assert.equal(bridge(ix, MO, MO), null);
  for (const [a, c] of pairs) for (const j of bridge(ix, a.id, c.id)!.jobs) assert.ok(j.a.includes(j.word) && j.b.includes(j.word));
  const s = pitch(ix, { track1: MO, track2: PU, career: "공공 앱 개발자", items: [it("CTE0001", 1), it("CTS0019", 2)] });
  assert.ok(s.includes("컴퓨터프로그래밍") && s.includes("AI시대의 공공행정") && s.includes("공공 앱 개발자") && s.length <= 500);
});

test("트랙 메뉴는 정하기 전에는 찾기, 정한 뒤에는 내 트랙, 변경 기간이 지나면 묻지 않는다", () => {
  const dept = ix.catalog.tracks.find((t) => isDept(t))!.id, pair = { track1: "T19", track2: "T21" };
  assert.equal(trackStage(ix, "3-1", null), "find");
  assert.deepEqual(["1-2", "2-1", "4-1", "4-2"].map((s) => trackStage(ix, s, pair)), ["find", "keep", "keep", "locked"]);
  assert.equal(trackStage(ix, "2-1", { track1: "T19", track2: "" }), "find", "제2트랙을 안 정했으면 아직 찾는 중");
  assert.equal(trackStage(ix, "2-1", { track1: dept, track2: "" }), "keep", "학과는 혼자서 심화전공이 된다");
});
