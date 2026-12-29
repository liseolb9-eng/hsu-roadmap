import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index } from "../shared/plan.ts";
import { gradeFit, gradesOf, recommend, stability, type Graded } from "../shared/recommend.ts";
import type { Item } from "../shared/types.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const tags = JSON.parse(readFileSync(new URL("../data/interests.json", import.meta.url), "utf8"));
const tracks = ix.catalog.tracks.filter((t) => t.courses.length > 6);
const need = (t: (typeof tracks)[0]) => t.courses.filter((o) => o.type !== "전선" && ix.course(o.code).credits === 3).map((o) => o.code);
const g = (code: string, grade: string, credits = 3): Graded => ({ code, credits, grade });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const A = tracks.find((t) => t.name === "웹공학트랙")!, B = tracks.find((t) => t.name === "패션마케팅트랙") ?? tracks.find((t) => t.college === "DES")!;
const only = (t: typeof A, o: typeof A) => need(t).filter((c) => !ix.offer(o.id, c));

test("성적 점수가 손으로 계산한 값과 같다", () => {
  const a = only(A, B), b = only(B, A);
  // 평균 3.5: 웹공학 전공필수 A+(+1.0) 한 과목, 상대 트랙 C+(-1.0) 한 과목
  const one = [g(a[0], "A+"), g(b[0], "C+")];
  near(gradeFit(ix, A, one).value, 3 / 9); near(gradeFit(ix, B, one).value, -3 / 9);
  const four = [...a.slice(0, 4).map((c) => g(c, "A+")), ...b.slice(0, 4).map((c) => g(c, "C+"))];
  assert.equal(new Set(four.map((x) => x.code)).size, 8);
  near(gradeFit(ix, A, four).value, 12 / 18);
});

test("평점 수준이 아니라 상대적인 강점만 본다", () => {
  const a = only(A, B), b = only(B, A);
  const high = [g(a[0], "A+"), g(b[0], "B+")], low = [g(a[0], "C+"), g(b[0], "D+")];
  near(gradeFit(ix, A, high).value, gradeFit(ix, A, low).value);
  for (const t of tracks) near(gradeFit(ix, t, need(t).slice(0, 4).map((c) => g(c, "A0"))).value, 0);
});

test("성적이 없으면 지금까지의 추천과 똑같다", () => {
  const plain = recommend(ix, tags, ["code"], "웹 개발자", []);
  assert.deepEqual(recommend(ix, tags, ["code"], "웹 개발자", [], [], undefined, []), plain);
  assert.deepEqual(stability(ix, tags, ["code"], "웹 개발자", [], [], []), stability(ix, tags, ["code"], "웹 개발자", [], []));
});

test("성적은 순서만 바꾸고 트랙을 지우지 않으며 이유와 점수가 맞는다", () => {
  for (const t of tracks) {
    const o = tracks.find((x) => x.college !== t.college && only(x, t).length > 1)!, mine = only(t, o).slice(0, 2), other = only(o, t).slice(0, 2);
    if (mine.length < 2) continue;
    const codes = [...mine, ...other], up = [...mine.map((c) => g(c, "A+")), ...other.map((c) => g(c, "C0"))], down = [...mine.map((c) => g(c, "C0")), ...other.map((c) => g(c, "A+"))];
    const base = recommend(ix, tags, ["data"], "", codes), hi = recommend(ix, tags, ["data"], "", codes, [], undefined, up), lo = recommend(ix, tags, ["data"], "", codes, [], undefined, down);
    assert.deepEqual(new Set(hi.map((m) => m.track.id)), new Set(base.map((m) => m.track.id)));
    const at = (l: typeof hi) => l.find((m) => m.track.id === t.id)!;
    assert.ok(at(hi).score > at(base).score && at(lo).score < at(base).score, t.name);
    assert.ok(at(hi).reasons.some((r) => r.startsWith("성적:") && r.includes("높아요") && r.includes("과목뿐")), t.name);
    assert.ok(at(lo).reasons.some((r) => r.startsWith("성적:") && r.includes("낮아")), t.name);
    for (const m of hi) { near(m.score, Object.values(m.parts).reduce((x, y) => x + y, 0)); assert.ok(Math.abs(m.parts.grade) <= 4); }
  }
});

test("재수강은 뒤의 성적만, P와 아직 안 들은 과목은 뺀다", () => {
  const i = (code: string, sem: string, grade?: string, done = true): Item => ({ id: code + sem, kind: "course", sem, title: code, credits: 3, code, done, grade });
  assert.deepEqual(gradesOf([i("X", "2-1", "A0"), i("X", "1-1", "F"), i("Y", "1-1", "P"), i("Z", "1-1"), i("W", "3-1", "A+", false)]), [{ code: "X", credits: 3, grade: "A0" }]);
});
