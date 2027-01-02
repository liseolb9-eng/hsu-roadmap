import rules from "../data/track-rules.json" with { type: "json" };
import { GRADES, isDept, type Index } from "./plan.ts";
import { SEMS, type Item } from "./types.ts";

export const trackRules = rules;
export const units = rules.units;
export const unitOf = (id?: string) => units.find((u) => u.id === id);
/** 이 모집단위로 입학한 학생이 제1트랙으로 고를 수 있는지. 모집단위를 모르면 막지 않는다 */
export const canFirst = (unit: string | undefined, track: string) => { const u = unitOf(unit); return !u || u.first.includes(track); };
type Src = keyof typeof rules.sources;
export interface Notice { id: string; level: "bad" | "do" | "info"; text: string; source: [string, string] }
const entry = rules.entry.tracks as Record<string, string>;
export const sameBasic = (a: string, b: string) => rules.sameBasic.some((p) => p.includes(a) && p.includes(b) && a !== b);

/** 고른 조합이 트랙제 규칙에 맞는지, 신청 전에 무엇을 챙겨야 하는지 */
export function trackNotices(ix: Index, d: { unit?: string; track1: string; track2: string; items?: Pick<Item, "kind" | "code" | "grade" | "done">[] }): Notice[] {
  const out: Notice[] = [], name = (id: string) => ix.tracks.get(id)?.name ?? "";
  const add = (id: string, level: Notice["level"], text: string, src: Src) => out.push({ id, level, text, source: rules.sources[src] as [string, string] });
  if (!d.track1) return out;
  const u = unitOf(d.unit), both = [d.track1, d.track2].filter(Boolean);
  if (u && !u.first.includes(d.track1)) add("first", "bad", `${name(d.track1)}은 ${u.name} 입학생이 제1트랙으로 바로 고를 수 없어요. ${u.first.includes(d.track2) ? "제1트랙과 제2트랙을 서로 바꾸면 돼요." : "제2트랙으로 고르거나 전부(과) 선발을 거쳐야 해요."}`, "track");
  if (!d.track2) add("two", "info", isDept(ix.tracks.get(d.track1)) ? "심화전공으로 들으려면 신청할 때 제2트랙도 같은 전공으로 골라요." : "2학년이 될 때 트랙 두 개를 함께 신청해야 해요.", "track");
  for (const code of new Set(both.map((t) => entry[t]).filter(Boolean))) {
    const got = (d.items ?? []).filter((i) => i.done && i.code === code), best = Math.max(-1, ...got.map((i) => GRADES[i.grade ?? ""] ?? -1)), c = ix.course(code).name;
    if (best >= GRADES[rules.entry.grade]) continue;
    add("entry" + code, "do", `${c} ${best >= 0 ? `성적이 ${rules.entry.grade}보다 낮아요. 다시 들어 ${rules.entry.grade} 이상을 받아야` : `${rules.entry.grade} 이상이 있어야`} ${both.filter((t) => entry[t] === code).map(name).join(", ")}을 고를 수 있어요(${rules.entry.since}학번부터).`, "guide");
  }
  if (rules.limited.tracks.includes(d.track2) && d.track1 !== d.track2) add("limited", "do", `${name(d.track2)}은 제2트랙으로 고르는 인원을 모집인원의 ${rules.limited.rate}% 안에서 따로 뽑아요. 학사공지의 선발 일정을 확인하세요.`, "guide");
  if (both.some((t) => rules.night.includes(t))) add("night", "info", "게임그래픽디자인트랙은 야간에만 열려요. 주간 학생은 두 트랙 가운데 하나로만 고를 수 있어요.", "guide");
  if (sameBasic(d.track1, d.track2)) add("basic", "info", "두 트랙의 전공기초가 같은 과목이에요. 전공기초가 3학점과 0학점으로 나와도 정상이고, 전공 합계 78학점은 그대로 채워야 해요.", "cse");
  return out;
}
/**
 * 트랙 메뉴를 학생 상황에 맞춘다.
 * find: 1학년이거나 조합을 다 정하지 않음, keep: 정했고 아직 바꿀 수 있음(3~7학기), locked: 변경 신청 기간이 지남
 */
export function trackStage(ix: Index, now: string, r: { track1: string; track2: string } | null | undefined): "find" | "keep" | "locked" {
  const n = SEMS.indexOf(now) + 1;
  if (!r?.track1 || (!r.track2 && !isDept(ix.tracks.get(r.track1))) || n < 3) return "find";
  return n > 7 ? "locked" : "keep";
}
/** 이미 고른 트랙을 바꿀 때의 절차 */
export function changeNotices(ix: Index, d: { unit?: string; now: string; from: [string, string]; to: [string, string] }): Notice[] {
  const out: Notice[] = [], n = SEMS.indexOf(d.now) + 1;
  const add = (id: string, level: Notice["level"], text: string, src: Src) => out.push({ id, level, text, source: rules.sources[src] as [string, string] });
  if (d.from[0] === d.to[0] && d.from[1] === d.to[1]) return out;
  if (n < 3) add("when", "info", "아직 1학년이라 변경이 아니라 처음 고르는 단계예요. 2학년이 될 때 두 트랙을 신청하세요.", "track");
  else if (n > 7) add("when", "bad", "트랙 변경은 3~7학기에만 신청할 수 있어요. 학사운영팀에 먼저 물어보세요.", "track");
  const u = unitOf(d.unit), t = d.to[0];
  if (n >= 3 && d.from[0] !== t && (u ? !u.first.includes(t) : ix.tracks.get(d.from[0])?.college !== ix.tracks.get(t)?.college)) add("transfer", "bad", "제1트랙을 다른 모집단위로 옮기는 것은 트랙 변경이 아니라 전부(과)예요. 별도 선발을 거쳐야 해요.", "transfer");
  return out;
}
