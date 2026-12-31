import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index } from "../shared/plan.ts";
import { GRADE, WHENS, hintsBySem, nearSeniors, semOf, type Senior } from "../shared/senior.ts";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), "utf8"));
const ix = new Index(read("catalog")), jobs = read("jobs").jobs, acts = read("activities"), list: Senior[] = read("seniors").list;
const names = new Set([...acts.extras.map((a: { name: string }) => a.name), ...acts.external]), name = (id: string) => ix.tracks.get(id)!.name;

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

test("학기별 선배 활동은 글에 적힌 학년을 벗어나지 않고, 지난 학기와 가깝지 않은 선배는 뺀다", () => {
  for (const [track1, track2, career, now] of [["T01", "T04", "앱 개발자", "1-1"], ["T19", "T21", "브랜드 마케터", "2-2"], ["T05", "T06", "반도체 엔지니어", "3-1"], ["T11", "", "", "4-2"]]) {
    const near = nearSeniors(list, jobs, { track1, track2, career }, name), ok = new Set(near.filter((x) => x.score > 0).map((x) => x.s.id)), by = hintsBySem(near, now);
    assert.ok(Object.values(by).flat().length > 0, track1);
    for (const [sem, hints] of Object.entries(by)) {
      assert.ok(hints.length <= 2 && (sem >= now || !hints.length), `${track1} ${sem}`);
      for (const { s, p } of hints) {
        assert.ok(ok.has(s.id));
        const m = /^(\d)(?:·(\d))?학년(?: (\d)학기)?$/.exec(p.when);
        if (m) assert.ok([m[1], m[2]].includes(sem[0]) && (!m[3] || m[3] === sem[2]), `${s.id} ${p.when} → ${sem}`);
        else assert.ok(p.when === "졸업 무렵" ? sem[0] === "4" : p.when === "재학 중" && hints.length === 1, `${s.id} ${p.when} → ${sem}`);
        if (sem < "3-1") assert.ok(!/현장실습|인턴|자기소개서|포트폴리오/.test(p.add ?? ""), `${s.id} ${p.add}`);
      }
    }
  }
  assert.equal(Object.values(hintsBySem(nearSeniors(list, jobs, { track1: "T40" }, name), "1-1")).flat().length, 0);
});
