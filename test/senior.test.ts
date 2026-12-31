import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index } from "../shared/plan.ts";
import { GRADE, WHENS, exampleFor, fits, ideasFor, nearSeniors, openSlot, semOf, type Example, type Senior } from "../shared/senior.ts";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), "utf8"));
const ix = new Index(read("catalog")), jobs = read("jobs").jobs, acts = read("activities"), list: Senior[] = read("seniors").list;
const names = new Set([...acts.extras.map((a: { name: string }) => a.name), ...acts.external, ...acts.systems.map((a: { name: string }) => a.name)]), name = (id: string) => ix.tracks.get(id)!.name;

test("선배 자료의 트랙, 직업, 활동은 모두 앱에 있는 것과 이어진다", () => {
  assert.equal(new Set(list.map((s) => s.id)).size, list.length);
  for (const s of list) {
    assert.ok(s.tracks.every((t) => ix.tracks.has(t)), `${s.id} 트랙`);
    for (const j of s.jobs) assert.ok(jobs.some((x: { name: string }) => x.name === j), `${s.id} ${j}`);
    assert.ok(s.steps.length >= 2 && s.tip.endsWith("요."), String(s.id));
    for (const p of s.steps) {
      assert.ok(WHENS.includes(p.when) || GRADE.test(p.when), `${s.id} ${p.when}`);
      if (p.add) assert.ok(names.has(p.add), `${s.id} ${p.add}`);
    }
  }
});

test("학점, 시험 점수, 나이처럼 개인을 알아볼 수 있는 내용은 넣지 않는다", () => {
  for (const s of list) for (const x of [s.tip, s.work, s.major, ...s.steps.map((p) => p.text)]) assert.doesNotMatch(x, /\d\.\d|\d{3}점|\d+살|\d+세|만 \d|학번|\d+(?:~\d+)?곳(?:쯤|에)? ?지원|\d+곳쯤|학점 \d|010|@|IM\d|IH/, `${s.id}: ${x}`);
});

test("희망 진로가 같은 선배가 먼저, 그다음 같은 트랙의 선배가 온다", () => {
  const got = nearSeniors(list, jobs, { track1: "T01", track2: "T02", career: "AI 엔지니어" }, name);
  assert.ok(got[0].s.jobs.includes("AI 엔지니어"));
  assert.ok(got[1].s.tracks.some((t) => t === "T01" || t === "T02"));
  assert.ok(got.filter((x) => x.score).every((x) => x.why.length));
  assert.equal(got.length, list.length);
});

test("‘개발자’처럼 흔한 말만 겹치면 가까운 선배로 보지 않고, 정보가 없으면 학년이 적힌 글을 먼저 보여 준다", () => {
  assert.ok(nearSeniors(list, jobs, { career: "한국어 교사" }, name).every((x) => !x.why.some((w) => w.includes("겹치는"))));
  const n = nearSeniors(list, jobs, {}, name).map((x) => x.s.steps.filter((p) => GRADE.test(p.when)).length);
  assert.ok(n[0] >= 3 && n.every((v, i) => !i || v <= n[i - 1]));
});

test("담을 학기는 글에 적힌 학년을 따르되 지난 학기에는 담지 않는다", () => {
  assert.equal(semOf("3학년 2학기", "1-2"), "3-2");
  assert.equal(semOf("3학년", "1-2"), "3-1");
  assert.equal(semOf("3학년", "3-2"), "3-2");
  assert.equal(semOf("1·2학년", "4-1"), "4-1");
  assert.equal(semOf("재학 중", "2-1"), "2-1");
  assert.equal(semOf("시기 미상", "2-1", "3-2"), "3-2");
  assert.equal(semOf("졸업 무렵", "1-1"), "4-1");
  assert.equal(semOf("졸업 후", "4-2"), "4-2");
});

const examples: Example[] = read("examples").list;
const kindOf = (t: string) => (acts.extras.some((a: { name: string }) => a.name === t) ? "extra" : acts.systems.some((a: { name: string }) => a.name === t) ? "system" : "external");

test("예시 로드맵은 모든 트랙에 하나씩 있고, 실제 과목과 활동 이름만 쓰며, 교양은 그 학기에 열린 과목이다", () => {
  for (const t of ix.tracks.keys()) assert.equal(examples.filter((e) => e.tracks.includes(t)).length, 1, t);
  for (const e of examples) {
    assert.deepEqual([...new Set(e.items.map((x) => x.kind))].sort(), ["course", "external", "extra", "system"]);
    for (const x of e.items) {
      if (x.kind === "course") assert.ok(ix.general.has(x.code!) && ix.course(x.code!).open?.some((o: string) => o === `2026-${x.sem[2]}`), `${e.field} ${x.sem} ${x.code}`);
      else assert.ok(names.has(x.title!) && kindOf(x.title!) === x.kind, `${e.field} ${x.title}`);
    }
    const change = e.items.find((x) => x.title === "트랙 변경");
    if (change) assert.ok(change.sem >= "2-1" && change.sem <= "4-1", "트랙 변경은 3~7학기에만 신청할 수 있다");
  }
});

test("담을 때 권하는 것은 글에 적힌 시기와 종류가 맞고, 가까운 선배의 일이 예시보다 먼저 온다", () => {
  const KINDS = ["course", "extra", "system", "external"] as const, SEMS = ["1-1", "1-2", "2-1", "2-2", "3-1", "3-2", "4-1", "4-2"];
  for (const [track1, track2, career] of [["T01", "T04", "앱 개발자"], ["T19", "T21", "브랜드 마케터"], ["T05", "T06", "반도체 엔지니어"], ["T40", "", ""]]) {
    const near = nearSeniors(list, jobs, { track1, track2, career }, name), ex = exampleFor(examples, track1, track2);
    for (const sem of SEMS) for (const kind of KINDS) {
      const got = ideasFor(near, ex, sem, kind, kindOf), first = got.findIndex((x) => !x.by.length);
      assert.equal(new Set(got.map((x) => x.title ?? x.code)).size, got.length, "같은 것을 두 번 권하지 않는다");
      if (first >= 0) assert.ok(got.slice(first).every((x) => !x.by.length));
      for (const x of got) {
        if (x.title) assert.equal(kindOf(x.title), kind); else assert.equal(kind, "course");
        for (const { near: n, p } of x.by) {
          assert.ok(n.score > 0 && p.add === x.title && fits(p, sem) > 0);
          const m = /^(\d)(?:·(\d))?학년(?: (\d)학기)?$/.exec(p.when);
          if (m) assert.ok([m[1], m[2]].includes(sem[0]) && (!m[3] || m[3] === sem[2]), `${n.s.id} ${p.when} → ${sem}`);
          else assert.ok(p.when === "졸업 무렵" ? sem[0] === "4" : p.when === "재학 중");
        }
      }
    }
  }
  assert.equal(fits({ when: "재학 중", text: "", add: "인턴십" }, "1-1"), 0);
  assert.equal(fits({ when: "졸업 후", text: "", add: "인턴십" }, "4-2"), 0);
  assert.equal(exampleFor(examples, "", ""), undefined);
});

test("교양은 교양 빈자리를 먼저 채우고, 없으면 자유선택 자리를 채운다", () => {
  const slot = (id: string, sem: string, zone: "gen" | "free") => ({ id, kind: "course" as const, sem, title: id, credits: 3, zone, open: true });
  assert.equal(openSlot([slot("a", "2-1", "free"), slot("b", "2-1", "gen")], "2-1")?.id, "b");
  assert.equal(openSlot([slot("a", "2-1", "free"), slot("b", "2-2", "gen")], "2-1")?.id, "a");
  assert.equal(openSlot([], "2-1"), undefined);
});
