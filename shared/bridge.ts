import type { Index } from "./plan.ts";
import type { Item } from "./types.ts";

export interface Bridge { shared: string[]; only: [string[], string[]]; final: { track: string; name: string }[]; jobs: { word: string; a: string; b: string }[] }
const PLAIN = new Set(["분야", "관련", "전문가", "담당자", "관리자", "기획자", "연구원", "개발자", "디자이너", "업체", "기업", "회사", "산업", "및", "등의", "기획", "개발", "관리", "전문", "서비스"]);
const words = (s: string) => s.split(/[\s,·/()&~-]+/).map((w) => w.replace(/(에서|으로|의|을|를|과|와|등)$/, "")).filter((w) => w.length >= 2 && !PLAIN.has(w));

/** 두 트랙이 만나는 곳: 양쪽 과목표에 모두 있는 과목, 각 트랙의 마무리 과목, 진로에 함께 나오는 말 */
export function bridge(ix: Index, a: string, b: string): Bridge | null {
  const A = ix.tracks.get(a), B = ix.tracks.get(b);
  if (!A || !B || a === b) return null;
  const name = (c: string) => ix.course(c).name, both = A.courses.filter((o) => ix.offer(b, o.code));
  const must = (t: typeof A, o: string) => t.courses.filter((c) => c.type === "전필" && !ix.offer(o, c.code)).map((c) => name(c.code));
  const final = [A, B].flatMap((t) => t.courses.filter((o) => /캡스톤|종합설계|졸업작품/.test(name(o.code)) && o.slots.some((s) => s >= "3") && !(t === B && ix.offer(a, o.code))).slice(0, 2).map((o) => ({ track: t.name, name: name(o.code) })));
  const jobs: Bridge["jobs"] = [], seen = new Set<string>(), of = (t: typeof A) => [...new Set([...t.paths.map((p) => p.career), ...t.jobs])];
  for (const x of of(A)) for (const y of of(B)) for (const w of words(x)) if (!seen.has(w) && words(y).includes(w)) { seen.add(w); jobs.push({ word: w, a: x, b: y }); }
  return { shared: both.map((o) => name(o.code)), only: [must(A, b), must(B, a)], final, jobs: jobs.slice(0, 5) };
}

/** 학생이 고쳐 쓸 첫 문장. 로드맵에 실제로 담긴 과목과 희망 진로만 쓴다 */
export function pitch(ix: Index, d: { track1: string; track2: string; career: string; items: Item[] }): string {
  const A = ix.tracks.get(d.track1), B = ix.tracks.get(d.track2);
  if (!A || !B) return "";
  const mine = d.items.filter((i) => i.kind === "course" && i.code && i.grade !== "F");
  const rank = (t: string, o: string) => mine.filter((i) => ix.offer(t, i.code) && !ix.offer(o, i.code)).sort((x, y) => Number(ix.offer(t, y.code)!.type === "전필") - Number(ix.offer(t, x.code)!.type === "전필") || Number(!!y.done) - Number(!!x.done)).slice(0, 2).map((i) => i.title).join(", ");
  const x = rank(d.track1, d.track2), y = rank(d.track2, d.track1), join = mine.find((i) => ix.offer(d.track1, i.code) && ix.offer(d.track2, i.code))?.title;
  return [`${d.career ? `희망 진로: ${d.career}. ` : ""}${A.name}에서는 ${x || "(배울 과목)"}, ${B.name}에서는 ${y || "(배울 과목)"} 과목을 듣습니다.`, join ? `두 트랙에 모두 있는 ${join} 과목으로 둘을 잇습니다.` : "두 트랙에 겹치는 과목이 없어 서로 다른 관점을 배웁니다.", "이 조합을 고른 이유는 (직접 써 보세요)."].join(" ").slice(0, 500);
}
