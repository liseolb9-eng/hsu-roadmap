import type { Item } from "./types.ts";
import { units } from "./trackrules.ts";

/**
 * 지도교수는 학부·학과별로 고른다.
 * 규정상 1학년은 희망 트랙에 소속된 교수가 팀상담을 하고, 2학년부터는 학생이 지망한 교수 가운데 한 명이 평생지도교수로 배정된다.
 */
export const homes = [...units.filter((u) => u.id !== "free" && !u.id.startsWith("c-")).map(({ id, name, first }) => ({ id, name, first })), { id: "T49", name: "창의융합대학", first: ["T49"] }];
export const homeName = (id: string) => homes.find((h) => h.id === id)?.name ?? "";
/** 내 트랙이 속한 학부·학과. 제1트랙 쪽이 먼저 온다 */
export const ownHomes = (r: { track1: string; track2: string }) => homes.filter((h) => [r.track1, r.track2].some((t) => h.first.includes(t))).sort((a, b) => Number(b.first.includes(r.track1)) - Number(a.first.includes(r.track1)));

export const LETTER = { name: 20, ask: 500, reply: 2000, max: 30 };
export interface Advisor { id: string; name: string; unit: string; demo: boolean }
/** 보낸 때의 모습을 그대로 남긴다. 나중에 로드맵을 고쳐도 교수가 본 내용은 바뀌지 않는다 */
export interface LetterDoc { now: string; career: string; track1: string; track2: string; items: Item[]; after: string; why: string; ask: string; gpa: boolean }
/** 학생이 보는 보낸 기록 */
export interface Letter { id: string; advisorId: string; advisor: string; unit: string; title: string; sent: number; opened: boolean; reply: string; replied: number; seen: boolean }
/** 교수가 보는 받은 목록 */
export interface Inbox { id: string; name: string; now: string; career: string; track1: string; track2: string; sent: number; opened: boolean; replied: number }

/** 성적을 빼고 보낼 때는 F도 드러나지 않게, 학점을 얻지 못한 과목을 함께 뺀다 */
export const hideGrades = (items: Item[]): Item[] => items.filter((i) => i.grade !== "F").map(({ grade: _g, ...i }) => i);

/** 관리자가 붙여넣은 ‘이름, 학부·학과’ 목록을 읽는다 */
export function parseAdvisors(text: string): { list: { name: string; unit: string }[]; bad: string[] } {
  const list: { name: string; unit: string }[] = [], bad: string[] = [], flat = (s: string) => s.replace(/\s/g, "");
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const [name = "", unit = ""] = line.split(/[,\t]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    const h = homes.find((x) => flat(x.name) === flat(unit));
    if (name && name.length <= LETTER.name && h) list.push({ name, unit: h.id }); else bad.push(line);
  }
  return { list, bad };
}
