import type { Tags } from "./recommend.ts";

export interface Job { name: string; line: string; /** 이어지는 관심사. 앞에 적은 것일수록 가깝다 */ likes: string[] }
export interface Guess { job: Job; /** 고른 관심사 가운데 이 일과 이어지는 것 */ why: string[] }
const WEIGHT = [3, 2, 1];

/**
 * 하고 싶은 일을 아직 모르는 학생에게, 고른 관심사로 어울리는 일을 먼저 제안한다.
 * 관심사 여러 개가 한 번에 만나는 일을 앞에 두고, 한 관심사가 목록을 차지하지 않도록 이미 많이 나온 관심사의 일은 뒤로 미룬다.
 * 고른 관심사가 없으면 분야마다 대표하는 일(목록에서 먼저 적은 것)을 하나씩 앞에 둔다.
 */
export function guessJobs(jobs: Job[], tags: Pick<Tags, "interests">, likes: string[]): Guess[] {
  if (!likes.length) {
    const lead = tags.interests.map((i) => jobs.find((j) => j.likes[0] === i.id)).filter((j): j is Job => !!j);
    return [...lead, ...jobs.filter((j) => !lead.includes(j))].map((job) => ({ job, why: [] }));
  }
  const label = new Map(tags.interests.map((i) => [i.id, i.label]));
  const score = (j: Job) => { const hit = j.likes.map((l, i) => (likes.includes(l) ? WEIGHT[i] ?? 1 : 0)), n = hit.filter(Boolean).length; return n ? hit.reduce((a, b) => a + b, 0) + (n - 1) * 2 - (j.likes.length - n) * 0.5 : 0; };
  const left = jobs.map((job) => ({ job, base: score(job) })).filter((x) => x.base > 0), out: Guess[] = [], seen = new Map<string, number>();
  while (left.length) {
    const now = (x: (typeof left)[number]) => { const hit = x.job.likes.filter((l) => likes.includes(l)); return x.base - (1.5 * hit.reduce((a, l) => a + (seen.get(l) ?? 0), 0)) / hit.length; };
    let best = 0;
    for (let i = 1; i < left.length; i++) if (now(left[i]) > now(left[best])) best = i;
    const [{ job }] = left.splice(best, 1), hit = job.likes.filter((l) => likes.includes(l));
    hit.forEach((l) => seen.set(l, (seen.get(l) ?? 0) + 1));
    out.push({ job, why: hit.map((l) => label.get(l) ?? l) });
  }
  return out;
}
