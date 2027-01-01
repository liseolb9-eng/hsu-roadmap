export type CourseType = "전기" | "전필" | "전선" | "교필" | "선필교" | "일교";
export type Zone = "t1" | "t2" | "gen" | "free";
export type Kind = "course" | "extra" | "system" | "external";

export interface Offer { code: string; type: CourseType; slots: string[]; /** 선택필수교양 영역 */ area?: string }
export interface Module { id: string; name: string; kind: string; topics: string[]; courses: string[] }
export interface Path { career: string; core: string[]; plus: string[] }
export interface Track {
  id: string; name: string; college: string; source: "table" | "image" | "timetable" | "none"; url: string;
  jobs: string[]; certs: string[]; courses: Offer[]; modules: Module[]; paths: Path[];
}
export interface Catalog {
  updated: string; colleges: Record<string, string>;
  /** open: 최근 2년 시간표에서 실제로 열린 학기 */
  courses: Record<string, { name: string; credits: number; open?: string[] }>;
  timetable?: { collected: string; url: string; terms: string[] }; general: Offer[]; tracks: Track[];
}

export interface Item {
  id: string; kind: Kind; sem: string; title: string; credits: number;
  code?: string; points?: number; done?: boolean; grade?: string;
  /** 학교 목록에 없는 과목이거나 학생이 직접 이수구분을 고른 경우 */
  zone?: Zone;
  /** 학교 과목표에 없는 옛 전공 과목의 이수구분(성적표에 적힌 것). zone이 t1이나 t2일 때만 쓴다 */
  major?: "전기" | "전필" | "전선";
  /** 선택필수교양 영역. 학교 공개 자료에 과목별 영역이 없어 학생이 고른다 */
  area?: string;
  /** 아직 과목을 정하지 않은 자리 */
  open?: boolean;
}
export interface Roadmap {
  id: string; title: string; career: string; track1: string; track2: string;
  items: Item[]; after: string; goals: Record<string, string>;
}
/** 학점으로 세는 항목. 현장실습이나 교환학생처럼 학점을 정해 담은 학사제도도 함께 센다 */
export const credited = (i: Pick<Item, "kind" | "credits">) => i.kind === "course" || (i.kind === "system" && i.credits > 0);
export const SEMS = ["1-1", "1-2", "2-1", "2-2", "3-1", "3-2", "4-1", "4-2"];
export const semName = (s: string) => `${s[0]}학년 ${s[2]}학기`;
