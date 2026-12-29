import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index } from "../shared/plan.ts";
import { differences, scenario, similar } from "../shared/compare.ts";
import type { Item } from "../shared/types.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const id = (n: string) => ix.catalog.tracks.find((t) => t.name === n)!.id;
const W = id("웹공학트랙"), M = id("모바일소프트웨어트랙"), F = id("패션마케팅트랙"), B = id("부동산트랙");
const done = (track: string, n: number): Item[] => ix.tracks.get(track)!.courses.slice(0, n).map((o, i) => ({ id: "d" + i, kind: "course", sem: i < 3 ? "1-1" : "2-1", title: ix.course(o.code).name, credits: ix.course(o.code).credits, code: o.code, done: true, grade: "A0" }));
const run = (track1: string, track2: string, items: Item[] = [], now = "1-1", goals = {}) => scenario(ix, { track1, track2, career: "", items, now, goals });

test("조합을 바꿔도 이수 기록은 그대로이고 졸업요건 검사를 통과한다", () => {
  const items = done(W, 6);
  for (const [a, b] of [[W, M], [W, F], [B, F], [M, B]]) {
    const s = run(a, b, items, "2-2"), copy = JSON.stringify(items);
    assert.ok(s.ok, s.blocked.join());
    assert.deepEqual(s.items.filter((i) => i.done), items); assert.equal(JSON.stringify(items), copy);
    assert.deepEqual(s.rules.filter((r) => r.status === "fail" && r.hard).map((r) => r.name), []);
  }
});

test("인정 학점과 남은 학점을 맞게 센다", () => {
  const items = done(W, 5), kept = items.reduce((a, i) => a + i.credits, 0);
  const same = run(W, F, items, "2-2"), far = run(F, B, items, "2-2");
  assert.equal(same.kept, kept); assert.equal(far.kept, 0);
  assert.equal(same.left, 130 - kept); assert.ok(far.left >= same.left);
  assert.equal(same.average, same.left / 5);
  assert.equal(run(W, F, [], "4-1").extra, Math.ceil((130 - 36) / 18));
  assert.ok(run(W, F, [], "4-1").rules.some((r) => r.id === "total" && r.status === "fail"));
  // 예전 트랙에 맞춰 손으로 고른 인정 영역은 새 조합에 남지 않는다
  assert.equal(run(F, B, items.map((i) => ({ ...i, zone: "t1" as const })), "2-2").kept, 0);
});

test("비슷한 트랙은 겹치는 과목으로 찾고 서로 대칭이다", () => {
  const near = similar(ix, W);
  assert.deepEqual(new Set(near.map((n) => ix.tracks.get(n.id)!.name)), new Set(["모바일소프트웨어트랙", "빅데이터트랙", "디지털콘텐츠·가상현실트랙"]));
  for (const t of ix.catalog.tracks) for (const n of similar(ix, t.id, 99, 0.01)) { assert.ok(n.rate > 0 && n.rate <= 1); const back = similar(ix, n.id, 99, 0.01).find((x) => x.id === t.id)!; assert.ok(Math.abs(back.rate - n.rate) < 1e-9 && back.count === n.count, t.name); }
  assert.deepEqual(similar(ix, "없음"), []);
});

test("차이 문장은 계산한 값과 같다", () => {
  const items = done(W, 5), a = run(W, M, items, "2-2"), b = run(F, B, items, "2-2");
  const d = differences(ix, a, b, { track1: W, track2: M }, { track1: F, track2: B });
  assert.ok(d[0].includes("조합 1") && d[0].includes(`${a.kept - b.kept}학점`));
  assert.ok(d.some((x) => x.includes("하나도 겹치지 않아요")));
  assert.ok(differences(ix, a, a, { track1: W, track2: M }, { track1: W, track2: M }).some((x) => x.includes("같아요")));
});
