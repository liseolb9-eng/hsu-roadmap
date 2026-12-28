import type { Index } from "./plan.ts";
import type { Track } from "./types.ts";
export interface Tags { note: string; types: [string, string, string][]; interests: { id: string; label: string; types: string }[]; tracks: Record<string, Record<string, number>> }
export interface Match { track: Track; score: number; reasons: string[] }

/** 관심사 점수 + 희망 진로 글자 일치 + 이미 들은 과목. 모든 근거를 문장으로 돌려준다 */
export function recommend(ix: Index, tags: Tags, picks: string[], career: string, doneCodes: string[], codes: string[] = [], k = { pick: 1, type: 1, job: 1, done: 1 }): Match[] {
  const words = career.split(/[\s,·/()]+/).map((w) => w.trim()).filter((w) => w.length >= 2);
  const label = new Map(tags.interests.map((i) => [i.id, i.label]));
  return ix.catalog.tracks.map((track) => {
    const t = tags.tracks[track.id] ?? {};
    const reasons: string[] = [];
    let score = 0;
    const max = Object.values(t).reduce((a, b) => a + b, 0) || 1;
    const hit = picks.filter((p) => t[p]).sort((a, b) => t[b] - t[a]);
    // 고른 관심사가 트랙 성격에서 차지하는 비중도 함께 본다
    const raw = hit.reduce((a, p) => a + t[p], 0);
    score += k.pick * (raw + (raw / max) * 2);
    if (hit.length) reasons.push(`관심사: ${hit.map((p) => label.get(p)).join(", ")}`);
    // 고용24 직업선호도검사 흥미 유형. 트랙의 관심사 가운데 그 유형에 드는 비중을 본다
    const fit = codes.map((c) => ({ c, v: tags.interests.reduce((a, i) => a + (t[i.id] ?? 0) * (i.types[0] === c ? 1 : i.types.includes(c) ? 0.5 : 0), 0) / max })).filter((f) => f.v >= 0.3);
    if (fit.length) { score += k.type * fit.reduce((a, f) => a + f.v * 3, 0); reasons.push(`흥미 유형: ${fit.map((f) => tags.types.find((x) => x[0] === f.c)![1]).join(", ")}`); }
    const jobs = [...track.jobs, ...track.paths.map((p) => p.career)].filter((j) => words.some((w) => j.includes(w)));
    if (jobs.length) { score += k.job * (4 + Math.min(2, jobs.length - 1)); reasons.push(`졸업 후 진로에 '${jobs.slice(0, 2).join("', '")}' 포함`); }
    const done = track.courses.filter((c) => doneCodes.includes(c.code));
    if (done.length) { score += k.done * Math.min(4, done.length * 0.8); reasons.push(`이미 들은 과목 ${done.length}개가 이 트랙 과목이에요`); }
    return { track, score, reasons };
  }).filter((m) => m.score > 0).sort((a, b) => b.score - a.score);
}

export const TRIALS = 100, TOP = 6;
/**
 * 추천이 얼마나 믿을 만한지 재는 민감도 분석.
 * 관심사 점수는 팀이 정한 값이라 틀릴 수 있으므로, 점수를 1점씩, 근거별 비중을 30%까지 무작위로 바꿔
 * 100번 다시 계산하고 그래도 화면에 보여 주는 6위 안에 남는 횟수를 센다. 난수 씨앗이 고정되어 늘 같은 값이 나온다.
 */
export function stability(ix: Index, tags: Tags, picks: string[], career: string, doneCodes: string[], codes: string[]): Map<string, number> {
  let a = 2027;
  const rnd = () => ((a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const hits = new Map<string, number>(), w = () => 0.7 + rnd() * 0.6;
  for (let n = 0; n < TRIALS; n++) {
    const tracks = Object.fromEntries(Object.entries(tags.tracks).map(([id, t]) => [id, Object.fromEntries(Object.entries(t).map(([i, v]) => [i, Math.max(0.5, v + Math.floor(rnd() * 3) - 1)]))]));
    for (const m of recommend(ix, { ...tags, tracks }, picks, career, doneCodes, codes, { pick: w(), type: w(), job: w(), done: w() }).slice(0, TOP)) hits.set(m.track.id, (hits.get(m.track.id) ?? 0) + 1);
  }
  return hits;
}
