import type { Kind } from "./types.ts";

/** 화면의 칸. 학사제도(system)와 교외활동(external)은 따로 저장하고 ‘스펙 쌓기’ 한 칸에 보여 준다. 교수님이나 회사가 보는 문서에는 이 이름 대신 학교가 쓰는 이름을 적는다 */
export type Row = Exclude<Kind, "system">;
export const ROWS: [Row, string][] = [["course", "교과"], ["extra", "비교과"], ["external", "스펙 쌓기"]];
/** 칸 이름만으로 알기 어려운 것에 붙이는 설명. 스펙 쌓기에는 학교가 요청한 칸 이름을 남긴다 */
export const ABOUT: Partial<Record<Row, string>> = { extra: "포인트가 쌓이는 학교 프로그램", external: "학사제도 · 교외활동" };
export const rowOf = (k: Kind): Row => (k === "system" ? "external" : k);
export const rowName = (k: Kind) => ROWS.find(([r]) => r === rowOf(k))![1];

/** group: act 해 보는 활동(스펙 쌓기), major 전공을 넓히는 제도(내 트랙), time 쉬거나 방학에 듣기(다음 학기) */
export interface System {
  name: string; group: "act" | "major" | "time"; /** 학생에게 이로운 점 */ good: string; note: string;
  /** 한 학기에 받을 수 있는 학점의 범위 */ credits?: [number, number];
  /** 먼저 보여 줄 학년. 신청 자격이 아니라 개발팀이 정한 순서다 */ years?: number[]; url?: string;
}
/** 학교가 마련한 활동을 그 학년에 먼저 볼 것과 나머지로 나눈다 */
export function schoolActs(list: System[], sem: string): { first: System[]; rest: System[] } {
  const acts = list.filter((x) => x.group === "act"), now = (x: System) => !!x.years?.includes(Number(sem[0]));
  return { first: acts.filter(now), rest: acts.filter((x) => !now(x)) };
}
