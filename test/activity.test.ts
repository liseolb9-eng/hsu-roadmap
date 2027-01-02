import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actKey, pace, planActivities, suggestActivities, type Activity, type ActivityInput } from "../shared/activity.ts";
import { guardActivities } from "../shared/verify.ts";
import { SEMS, type Item } from "../shared/types.ts";

const data = JSON.parse(readFileSync(new URL("../data/activities.json", import.meta.url), "utf8")) as { source: string; portal: { url: string; checked: string }; competencies: string[]; extras: Activity[] };
let n = 0;
const run = (d: Partial<ActivityInput> = {}) => {
  const items = d.items ?? [], now = d.now ?? "1-1";
  const p = planActivities(data.extras, data.competencies, { items, now, ...d });
  const after = [...items, ...p.items.map((i) => ({ ...i, id: `n${n++}` }))];
  return { p, after, g: guardActivities(data, items, after, now) };
};
const extra = (title: string, sem: string, points: number, done = false): Item => ({ id: `e${n++}`, kind: "extra", sem, title, credits: 0, points, ...(done ? { done } : {}) });

test("비교과 자료의 값이 규칙에 맞는다", () => {
  assert.equal(new Set(data.extras.map((e) => e.name)).size, data.extras.length);
  for (const e of data.extras) {
    if (e.terms) assert.ok(e.points && e.terms.every((t) => t === 1 || t === 2), e.name);
    if (e.comp) { assert.equal(e.comp.length, 6, e.name); assert.ok(e.comp.every((v) => v >= 0), e.name); }
  }
});

test("모든 시작 학기와 선택에서 자동 검사를 통과하고 모자라면 숨기지 않는다", () => {
  for (const now of ["1-1", "2-2", "3-1", "4-2"]) for (const big of [false, true]) for (const english of [false, true]) for (const focus of [[], [0], [3, 4]]) {
    const { p, g } = run({ now, big, english, focus });
    assert.deepEqual(g.blocked, [], `${now} ${big} ${english} ${focus}`);
    assert.equal(p.short, Math.max(0, 800 - p.total.after));
    assert.equal(g.rules.find((r) => r.id === "actTotal")!.status, p.short ? "fail" : "pass");
  }
  assert.equal(run({ english: true }).p.short, 0);
});

test("이미 담은 활동은 그대로 두고 모자란 만큼만 채운다", () => {
  const items = [extra("독서클럽", "1-1", 50, true), extra("내가 직접 쓴 활동", "2-1", 180)];
  const { p, after, g } = run({ items, now: "1-2" });
  assert.ok(g.ok); assert.deepEqual(after.slice(0, 2), items);
  assert.ok(!p.picks.some((x) => actKey(x.a.name) === "독서클럽"));
  assert.ok(p.after["2-1"] <= 200);
  assert.equal(run({ items: SEMS.slice(0, 4).map((s) => extra("x" + s, s, 200, true)), now: "3-1" }).p.picks.length, 0);
});

test("같은 입력이면 같은 결과가 나오고 고른 역량이 늘어난다", () => {
  assert.deepEqual(run({ focus: [3] }).p.picks, run({ focus: [3] }).p.picks);
  for (let k = 0; k < 6; k++) { const rate = (c: number[]) => c[k] / c.reduce((a, b) => a + b, 0); assert.ok(rate(run({ focus: [k], big: true, english: true }).p.comp.after) > rate(run({ big: true, english: true }).p.comp.after), data.competencies[k]); }
});

test("작은 문제에서는 모든 경우를 따져 본 최소 활동 수와 같다", () => {
  const list: Activity[] = [100, 90, 60, 40, 30, 20].map((points, i) => ({ name: "활동" + i, area: "공통", points, terms: [1, 2] }));
  const items = SEMS.slice(0, 6).map((s) => extra("x" + s, s, 110, true)); // 660pt
  const p = planActivities(list, data.competencies, { items, now: "4-1" });
  let min = 99;
  for (let m = 0; m < 1 << list.length; m++) { const l = list.filter((_, i) => m & (1 << i)); if (l.reduce((a, x) => a + x.points!, 0) >= 140) min = Math.min(min, l.length); }
  assert.equal(p.short, 0); assert.equal(p.picks.length, min);
});

test("일부러 넣은 비교과 오류를 모두 잡아낸다", () => {
  const { after } = run(), k = after[0], one = data.extras.find((e) => e.terms?.join() === "1" && e.points)!;
  const hit = (l: Item[], id: string, now = "1-1") => assert.ok(guardActivities(data, [k], l, now).rules.some((r) => r.id === id && r.status === "fail"), id);
  hit(after.map((i, x) => (x === 1 ? { ...i, points: 999 } : i)), "actExist");
  hit([...after, extra("없는 활동", "1-1", 10)], "actExist");
  hit([...after, extra(one.name, "1-2", one.points!)], "actTerm");
  hit(after, "actTerm", "4-2");
  hit([...after, extra("Group Speak", "1-1", 60), extra("Group Speak", "2-1", 60)], "actDup");
  hit(after.map((i) => ({ ...i, sem: "1-1" })), "actCap");
  hit(after.slice(1), "record");
  hit(after.slice(0, 2), "actTotal");
});

test("한 학기 추천은 그 학기에 열리는 활동만, 이유 하나씩 붙여 내놓는다", () => {
  const items = [extra("독서클럽", "1-1", 50, true), extra("집단상담", "2-1", 65)];
  for (const sem of SEMS) {
    const all = suggestActivities(data.extras, data.competencies, { items, sem, career: "데이터 분석가" }).flatMap((g) => g.list);
    assert.equal(new Set(all.map((x) => x.a.name)).size, all.length);
    for (const { a, why } of all) { assert.ok(a.points && a.terms!.includes(Number(sem[2])) && why.text, a.name); assert.notEqual(a.name, "독서클럽"); assert.ok(!a.years || a.years.includes(Number(sem[0])), a.name); assert.ok(!(sem === "2-1" && a.name === "집단상담")); }
  }
});
test("진로와 이어진다는 말은 진로나 트랙에 그 낱말이 있을 때만 한다", () => {
  const get = (d: object) => suggestActivities(data.extras, data.competencies, { items: [], sem: "2-1", ...d }).find((g) => g.id === "career")?.list ?? [];
  assert.equal(get({ career: "데이터 분석가" })[0].a.name, "AI리터러시와 미래역량");
  assert.match(get({ tracks: ["빅데이터트랙"] })[0].why.text, /빅데이터트랙/);
  assert.ok(get({}).every((x) => x.why.by === "학교" && x.a.area === "전공"));
});
test("부족한 역량은 담은 활동이 있을 때만 말하고, 남은 속도를 정확히 센다", () => {
  const gap = (items: Item[]) => suggestActivities(data.extras, data.competencies, { items, sem: "2-1" }).find((g) => g.id === "gap");
  assert.equal(gap([]), undefined); assert.ok(gap([extra("학과전공튜터링", "1-1", 50)])!.list.length);
  assert.deepEqual(pace([], "2-1"), { total: 0, left: 800, sems: 6, per: 135 });
  assert.deepEqual(pace([extra("x", "1-1", 300)], "3-1"), { total: 200, left: 600, sems: 4, per: 150 });
});
