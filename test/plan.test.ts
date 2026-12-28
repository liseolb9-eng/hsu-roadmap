import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index, check, summarize, step } from "../shared/plan.ts";
import { draft, whatIf } from "../shared/draft.ts";
import { parsePaste } from "../shared/paste.ts";
import { recommend } from "../shared/recommend.ts";
import { SEMS, type Item, type Roadmap } from "../shared/types.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const tags = JSON.parse(readFileSync(new URL("../data/interests.json", import.meta.url), "utf8"));
const id = (n: string) => ix.catalog.tracks.find((t) => t.name === n)!.id;
const BIG = id("빅데이터트랙"), WEB = id("웹공학트랙"), LAW = id("법&정책트랙"), PUB = id("공공행정트랙");
let n = 0;
const course = (code: string, sem: string, o: Partial<Item> = {}): Item => ({ id: `c${n++}`, kind: "course", sem, code, title: ix.course(code).name, credits: ix.course(code).credits, ...o });
const map = (items: Item[], track1 = BIG, track2 = WEB): Roadmap => ({ id: "r", title: "", career: "", track1, track2, items, after: "", goals: {} });

test("졸업요건 합계는 어떤 전공 구조에서도 130학점이다", () => {
  for (const t of ix.catalog.tracks) for (const t2 of [WEB, ""]) {
    const s = summarize(ix, map([], t.id, t2));
    assert.equal(Object.values(s.zones).reduce((a, z) => a + z.need, 0), 130, t.name);
  }
});

test("두 트랙에 모두 있는 과목은 한 번만 센다", () => {
  const s = summarize(ix, map([course("CTE0001", "1-1", { done: true })]));
  assert.equal(s.total.done, 3);
  assert.equal(s.zones.t1.done + s.zones.t2.done, 3);
});

test("F는 학점에서 빠지고 평점에는 들어가며, 재수강하면 나중 성적으로 바뀐다", () => {
  const f = course("V020002", "2-1", { done: true, grade: "F" });
  const a = course("V020005", "2-1", { done: true, grade: "A+" });
  let s = summarize(ix, map([f, a]));
  assert.equal(s.total.done, 3);
  assert.equal(s.gpa, 2.25);
  s = summarize(ix, map([f, a, course("V020002", "3-1", { done: true, grade: "A0" })]));
  assert.equal(s.total.done, 6);
  assert.equal(s.gpa, 4.25);
});

test("평점은 소수 둘째 자리까지 버린다", () => {
  const g = ["V020001", "V020002", "V020003"].map((c, i) => course(c, "2-1", { done: true, grade: ["A+", "A+", "A0"][i] }));
  assert.equal(summarize(ix, map(g)).gpa, 4.33);
});

test("39학점을 넘긴 전공은 자유선택으로 넘어간다", () => {
  const t = ix.tracks.get(BIG)!;
  const items = t.courses.slice(0, 16).map((o) => course(o.code, o.slots[0], { zone: "t1" }));
  const s = summarize(ix, map(items));
  assert.equal(s.zones.t1.plan, 39);
  assert.equal(s.zones.free.plan, 9);
});

test("비교과는 한 학기 200pt까지만 인정한다", () => {
  const e = (sem: string, points: number, done = true): Item => ({ id: `e${n++}`, kind: "extra", sem, title: "x", credits: 0, points, done });
  const s = summarize(ix, map([e("1-1", 300), e("1-2", 100), e("1-2", 150, false)]));
  assert.deepEqual([s.points.done, s.points.plan], [300, 100]);
});

test("모든 트랙 조합의 초안: 130학점, 학기 18학점 이하, 개설 학기·순서·필수 학점 충족", () => {
  const bad: string[] = [];
  const list = ix.catalog.tracks.filter((t) => t.source !== "none");
  let count = 0;
  for (const a of list) for (const b of [...list, null]) {
    if (a === b) continue;
    if (!b && a.name.endsWith("트랙")) continue;
    const r = map([], a.id, b?.id ?? "");
    r.items = draft(ix, { track1: a.id, track2: r.track2, career: "", now: "1-1", path1: a.paths[0]?.career, path2: b?.paths[0]?.career });
    const s = summarize(ix, r);
    count++;
    const errs = check(ix, r, "1-1", s).filter((c) => c.level !== "info" || c.id === "total").map((c) => c.text);
    if (s.total.plan < 130 || errs.length) bad.push(`${a.name}+${b?.name ?? "심화"} ${s.total.plan} ${errs.join(" / ")}`);
  }
  console.log(`조합 ${count}개 중 문제 ${bad.length}개`);
  assert.equal(bad.length, 0, bad.slice(0, 25).join("\n"));
});

test("중간 학기부터 초안을 만들면 이수한 과목을 그대로 두고 지난 학기에는 넣지 않는다", () => {
  const done = [course("CTE0001", "1-1", { done: true, grade: "B0" }), course("GEN0925", "1-1", { done: true, grade: "A0" })];
  const items = draft(ix, { track1: BIG, track2: WEB, career: "", now: "2-1", keep: done });
  assert.ok(done.every((d) => items.some((i) => i.id === d.id && i.done)));
  assert.ok(items.filter((i) => !i.done).every((i) => SEMS.indexOf(i.sem) >= 2));
  assert.equal(items.filter((i) => i.code === "CTE0001").length, 1);
});

test("열리지 않는 학기에 두면 알려 주고, 고치기는 열리는 학기로 옮긴다", () => {
  const code = ix.tracks.get(BIG)!.courses.find((o) => ix.terms(o.code).join() === "1" && o.slots[0] === "3-1")!.code;
  const c = check(ix, map([course(code, "3-2")]), "1-1").find((x) => x.id.startsWith("term"))!;
  assert.ok(c.fix?.move?.[0].sem.endsWith("-1"));
});

test("이름 끝 숫자로 선후 과목을 알아본다", () => {
  assert.deepEqual(step("객체지향언어2"), ["객체지향언어", 2]);
  assert.equal(step("영어커뮤니케이션 독해/작문 Ⅱ"), null);
  const r = map([course("V020007", "2-2"), course("V020001", "3-1")]);
  assert.ok(check(ix, r, "1-1").some((c) => c.id.startsWith("step")));
});

test("트랙을 바꾸면 겹치지 않는 전공학점이 일반선택으로 바뀐다", () => {
  const only = ix.tracks.get(LAW)!.courses.filter((o) => !ix.offer(PUB, o.code) && !ix.offer(WEB, o.code)).slice(0, 2);
  const shared = ix.tracks.get(LAW)!.courses.find((o) => ix.offer(PUB, o.code))!;
  const r = map([...only, shared].map((o) => course(o.code, o.slots[0], { done: true })), LAW, WEB);
  const w = whatIf(ix, r, PUB, WEB);
  assert.equal(w.moved.filter((m) => m.to === "일반선택").length, 2);
  assert.equal(w.after.total.done, w.before.total.done);
  assert.equal(w.after.zones.t1.done, 3);
});

test("붙여넣은 성적표에서 과목·성적·학기를 읽는다", () => {
  const { rows, missed } = parsePaste(ix, "2025학년도 1학기\nCTE0001\t컴퓨터프로그래밍\t전기\t3\tA+\nGEN0925 사고와 표현 교필 3 B0\n2025학년도 2학기\nV020004 프로그래밍랩 전선 3 F\nABC1234 없는과목 3 A0", [BIG, WEB]);
  assert.deepEqual(rows.map((r) => [r.code, r.grade, r.sem]), [["CTE0001", "A+", "1-1"], ["GEN0925", "B0", "1-1"], ["V020004", "F", "1-2"]]);
  assert.equal(missed.length, 1);
});

test("트랙 추천은 근거를 함께 준다", () => {
  const m = recommend(ix, tags, ["data"], "데이터", ["CTE0001"]);
  assert.ok(m.length && m[0].reasons.length);
  assert.ok(["빅데이터트랙", "응용산업데이터공학트랙"].includes(m[0].track.name), m[0].track.name);
  assert.equal(recommend(ix, tags, [], "", []).length, 0);
});

test("고용24 흥미 유형만 골라도 근거와 함께 추천한다", () => {
  for (const [c] of tags.types) { const r = recommend(ix, tags, [], "", [], [c]); assert.ok(r.length >= 3, c); assert.match(r[0].reasons[0], /흥미 유형/); }
  assert.equal(recommend(ix, tags, [], "", [], []).length, 0);
});

test("희망 진로는 '개발자' 같은 흔한 말보다 분야를 먼저 본다", () => {
  const top = (career: string) => recommend(ix, tags, [], career, []).map((m) => m.track.name);
  assert.equal(top("앱 개발자")[0], "모바일소프트웨어트랙");
  assert.equal(top("게임 디자이너")[0], "게임그래픽디자인트랙");
  assert.equal(top("UX 디자이너")[0], "UX/UI디자인트랙");
  assert.equal(top("한국어 교사")[0], "한국어교육트랙");
  assert.ok(top("데이터 분석가").slice(0, 4).includes("빅데이터트랙"));
});
