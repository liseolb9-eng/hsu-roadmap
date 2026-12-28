import type { Index } from "./plan.ts";
import { GRADES } from "./plan.ts";
import { SEMS } from "./types.ts";

export interface PasteRow { code?: string; title: string; credits: number; grade?: string; sem: string; line: string }
const norm = (s: string) => s.replace(/[\s·・\-_/()（）&,.:]/g, "").toLowerCase();

/** 종합정보시스템 성적 화면을 복사해 붙인 글에서 과목을 찾는다. 서버로 보내지 않고 브라우저 안에서만 처리한다 */
export function parsePaste(ix: Index, text: string, tracks: string[], startSem = "1-1"): { rows: PasteRow[]; missed: string[] } {
  const mine = new Set(tracks.flatMap((t) => ix.tracks.get(t)?.courses.map((c) => c.code) ?? []));
  const byName = new Map<string, string>();
  for (const [code, c] of Object.entries(ix.catalog.courses)) {
    const k = norm(c.name);
    const old = byName.get(k);
    if (!old || (mine.has(code) && !mine.has(old))) byName.set(k, code);
  }
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  const rows: PasteRow[] = [], missed: string[] = [];
  const terms: string[] = [];
  let term = "";
  const found: (PasteRow & { term: string })[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const h = /(20\d\d)\s*(?:학년도|년도|년|[-./])?\s*[-./]?\s*(?:제\s*)?([12])\s*(?:학기|$|\s)/.exec(line);
    if (h) { term = `${h[1]}-${h[2]}`; if (!terms.includes(term)) terms.push(term); }
    const code = (line.toUpperCase().match(/\b[A-Z][A-Z0-9]{1,3}\d{4}\b/g) ?? []).find((c) => ix.course(c));
    const flat = norm(line);
    const hit = code ?? byName.get(names.find((n) => n.length >= 3 && flat.includes(n)) ?? "");
    // 과목명 뒤쪽의 성적만 읽는다(과목명에 든 A, B를 성적으로 보지 않게)
    const g = /(?:^|[\s\t|,])(A\+|A0|B\+|B0|C\+|C0|D\+|D0|F|P)(?=$|[\s\t|,])/i.exec(line.toUpperCase());
    const grade = g ? g[1] : undefined;
    if (!hit) {
      if (!h && (grade || /[A-Z]{2,4}\d{4}/.test(line))) missed.push(line);
      continue;
    }
    const c = ix.course(hit);
    if (found.some((f) => f.code === hit && f.term === term)) continue;
    found.push({ code: hit, title: c.name, credits: c.credits, grade: grade && (grade in GRADES || grade === "P") ? grade : undefined, sem: startSem, line, term });
  }
  terms.sort();
  const base = Math.max(0, SEMS.indexOf(startSem));
  for (const { term: t, ...r } of found) rows.push({ ...r, sem: SEMS[Math.min(7, base + Math.max(0, terms.indexOf(t)))] });
  return { rows, missed };
}
