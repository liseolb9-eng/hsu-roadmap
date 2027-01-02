import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index } from "../shared/plan.ts";
import { recommend } from "../shared/recommend.ts";
import { guessJobs, type Job } from "../shared/guess.ts";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), "utf8"));
const ix = new Index(read("catalog")), tags = read("interests"), jobs: Job[] = read("jobs").jobs, ids: string[] = tags.interests.map((i: { id: string }) => i.id);

test("제안하는 일은 모두 학교 트랙의 진로와 이어지고, 고르면 그 관심사의 트랙이 앞에 온다", () => {
  assert.equal(new Set(jobs.map((j) => j.name)).size, jobs.length);
  for (const j of jobs) {
    assert.ok(j.likes.length && j.likes.every((l) => ids.includes(l)), j.name);
    const top = recommend(ix, tags, j.likes, j.name, []).slice(0, 4);
    assert.ok(top.some((m) => m.parts.job >= 4), `${j.name}: ${top.map((m) => m.track.name + m.parts.job)}`);
  }
});

test("관심사를 1개에서 4개까지 어떻게 골라도 어울리는 일이 나오고, 고른 관심사가 골고루 담긴다", () => {
  const n = ids.length;
  const comb = (k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - i + 1)) / i; return Math.round(r); };
  const sets: string[][] = [];
  const add = (from: number, now: string[]) => { if (now.length) sets.push(now); if (now.length < 4) for (let i = from; i < ids.length; i++) add(i + 1, [...now, ids[i]]); };
  add(0, []);
  assert.equal(sets.length, comb(1) + comb(2) + comb(3) + comb(4));
  for (const likes of sets) {
    const six = guessJobs(jobs, tags, likes).slice(0, 6);
    assert.ok(six.length >= 3, `${likes}: ${six.length}개`);
    assert.ok(six.every((g) => g.why.length), String(likes));
    for (const l of likes) assert.ok(six.some((g) => g.job.likes.includes(l)), `${likes}에서 ${l}이 빠졌어요`);
  }
});

test("여러 관심사가 함께 만나는 일을 먼저 보여 준다", () => {
  assert.ok(guessJobs(jobs, tags, ["code", "security"])[0].why.length === 2);
  const mix = guessJobs(jobs, tags, ["story", "space", "visual", "people"]).slice(0, 6);
  assert.ok(mix.slice(0, 3).every((g) => g.why.length >= 2));
  assert.ok(mix.some((g) => g.job.name === "전시기획자" || g.job.name === "큐레이터"));
});

test("관심사를 건너뛰면 여러 분야의 일을 고르게 보여 준다", () => {
  const all = guessJobs(jobs, tags, []);
  assert.deepEqual(all.slice(0, ids.length).map((g) => g.job.likes[0]), ids);
  assert.equal(new Set(all.map((g) => g.job.name)).size, jobs.length);
});
