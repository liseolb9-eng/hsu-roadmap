import type { Index } from "./plan.ts";
import { GRADES } from "./plan.ts";
import { SEMS, type Zone } from "./types.ts";

export interface PasteRow { code?: string; title: string; credits: number; grade?: string; sem: string; line: string; category?: string; zone?: Zone }
const norm = (s: string) => s.replace(/[\s·・\-_/()（）&,.:]/g, "").toLowerCase();

const CAT_RE = /^(교필|선필교|일교|전기|전필|전선|일선|교선|융선)$/;
const CODE_RE = /\b((?:[A-Z][A-Z0-9]{1,3}\d{4}|[A-Z]\d{2}[A-Z]\d{3}))\b/;
// 과목 코드(예: V020001) 속의 숫자를 "2000년 1학기"로 읽지 않게, 앞에 글자나 숫자가 붙은 것은 뺀다
const HEADER_RE = /(?<![A-Za-z\d])(20\d\d)\s*(?:학년도|년도|년|[-./])?\s*[-./]?\s*(?:제\s*)?([12])\s*(?:학기|$|\s)/;
const SUMMARY_RE = /^(구분|교과명|신청학점|취득학점|평점총계|평균평점|백분위|학기별|누계)\b/;

/** OCR이 숫자 0을 알파벳 O로 잘못 읽은 성적을 보정한다 */
function fixGrade(raw?: string): string | undefined {
  if (!raw) return undefined;
  const g = raw.trim().toUpperCase().replace(/^([ABCD])O$/, "$10");
  return g in GRADES || g === "P" ? g : undefined;
}

function zoneOfCategory(cat?: string): Zone | undefined {
  if (!cat) return undefined;
  if (cat === "교필" || cat === "선필교" || cat === "일교" || cat === "교선") return "gen";
  if (cat === "일선") return "free";
  return undefined;
}

/** 두 글자씩 겹치는 비율(0~1). 이미지에서 잘못 읽은 과목 이름을 견줄 때 쓴다 */
function alike(a: string, b: string): number {
  const two = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2))), x = two(norm(a)), y = two(norm(b));
  return x.size + y.size ? (2 * [...x].filter((t) => y.has(t)).length) / (x.size + y.size) : 0;
}
/**
 * 이미지에서 읽은 글을 붙여넣기와 같은 모양으로 다듬는다. 모양이 비슷한 글자(0과 O, V와 \/, B와 8)를 바로잡되,
 * 코드는 학교 과목표에 실제로 있는 것과 맞을 때만 고친다. 확실하지 않으면 그대로 두어 '찾지 못한 줄'로 보여 준다.
 */
export function tidyOcr(ix: Index, text: string): string {
  const codes = Object.keys(ix.catalog.courses);
  return text.split(/\r?\n/).map((raw) => {
    const m = /^(.*?)[\s_|]+([A-Z0-9]{6,9})[\s_|ㅣ。.,]+(\d)[\s_|ㅣ。.,]+(\S{1,2})\s*$/.exec(raw.replace(/\\\//g, "V").replace(/[“”"'`]/g, ""));
    if (!m) return raw;
    const [, title, read, credits] = m, tail = read.slice(-4).replace(/O/g, "0").replace(/[Il]/g, "1"), fixed = read.slice(0, -4) + tail;
    let code = [read, fixed, read.replace("O0", "0")].find((c) => ix.course(c));
    if (!code) {
      const near = codes.filter((c) => c.endsWith(tail)).map((c) => ({ c, s: alike(title, ix.course(c).name) })).sort((a, b) => b.s - a.s);
      if (near[0]?.s >= 0.4 && near[0].s - (near[1]?.s ?? 0) >= 0.2) code = near[0].c;
    }
    const grade = m[4].toUpperCase().replace(/^8/, "B").replace(/^\(/, "C").replace(/^([ABCD])[OQ]$/, "$10");
    return [title.replace(/[\s_|]+/g, " ").trim() || "?", code ?? read, credits, grade].join("\t");
  }).join("\n");
}

/**
 * 종합정보시스템 성적 화면의 한 줄(탭 구분 복사 또는 OCR 공백 구분)에서 구조화된 정보를 읽는다.
 * 예: `전필\t지능형 임베디드 시스템\tY030017\t3\tA0`
 */
function parseStructuredLine(line: string): { category?: string; title: string; code: string; credits: number; grade?: string } | null {
  const cols = line.split(/\t+/).map((x) => x.trim()).filter(Boolean);
  if (cols.length >= 4) {
    const codeIdx = cols.findIndex((c) => CODE_RE.test(c.toUpperCase()));
    if (codeIdx >= 1) {
      const code = CODE_RE.exec(cols[codeIdx].toUpperCase())![1];
      const cat = CAT_RE.test(cols[0]) ? cols[0] : undefined;
      const title = cols.slice(cat ? 1 : 0, codeIdx).join(" ").trim();
      const crNum = Number(cols[codeIdx + 1]);
      const grade = fixGrade(cols[codeIdx + 2]);
      if (title && Number.isFinite(crNum) && crNum > 0 && crNum <= 12) {
        return { category: cat, title, code, credits: crNum, grade };
      }
    }
  }
  // 공백 구분(OCR 결과 등): [구분] 과목명 교과코드 학점 성적
  const m = /^(?:(교필|선필교|일교|전기|전필|전선|일선|교선|융선)\s+)?(.+?)\s+((?:[A-Z][A-Z0-9]{1,3}\d{4}|[A-Z]\d{2}[A-Z]\d{3}))\s+(\d{1,2})\s+(A\+|A[0O]|B\+|B[0O]|C\+|C[0O]|D\+|D[0O]|F|P)\b/i.exec(line);
  if (m) {
    const credits = Number(m[4]);
    if (credits > 0 && credits <= 12) {
      return {
        category: m[1] || undefined,
        title: m[2].trim(),
        code: m[3].toUpperCase(),
        credits,
        grade: fixGrade(m[5]),
      };
    }
  }
  return null;
}

/** 종합정보시스템 성적 화면을 복사해 붙인 글(또는 OCR 텍스트)에서 과목을 찾는다. 서버로 보내지 않고 브라우저 안에서만 처리한다 */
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
    if (!line || SUMMARY_RE.test(line) || /^[\d.]+$/.test(line)) continue;
    const h = HEADER_RE.exec(line);
    if (h) {
      term = `${h[1]}-${h[2]}`;
      if (!terms.includes(term)) terms.push(term);
      continue;
    }

    const structured = parseStructuredLine(line);
    const rawCode = structured?.code ?? (line.toUpperCase().match(/\b(?:[A-Z][A-Z0-9]{1,3}\d{4}|[A-Z]\d{2}[A-Z]\d{3})\b/g) ?? [])[0];
    const catalogCode = rawCode && ix.course(rawCode) ? rawCode : undefined;
    const flat = norm(line);
    const nameMatch = byName.get(names.find((n) => n.length >= 3 && flat.includes(n)) ?? "");
    const hit = catalogCode ?? nameMatch;
    const gMatch = /(?:^|[\s\t|,])(A\+|A[0O]|B\+|B[0O]|C\+|C[0O]|D\+|D[0O]|F|P)(?=$|[\s\t|,])/i.exec(line.toUpperCase());
    const grade = structured?.grade ?? fixGrade(gMatch?.[1]);

    if (hit) {
      const c = ix.course(hit);
      const keyTerm = term || "__HEAD__";
      if (found.some((f) => f.code === hit && f.term === keyTerm)) continue;
      found.push({
        code: hit,
        title: c.name,
        credits: c.credits,
        grade,
        sem: startSem,
        line,
        term: keyTerm,
        category: structured?.category,
        zone: zoneOfCategory(structured?.category),
      });
      continue;
    }

    // 카탈로그에 없는 구 교육과정·교양 과목이라도 종정시 구조(과목명·코드·학점)가 명확하면 살린다
    if (structured) {
      const keyTerm = term || "__HEAD__";
      if (found.some((f) => f.code === structured.code && f.term === keyTerm)) continue;
      found.push({
        code: structured.code,
        title: structured.title,
        credits: structured.credits,
        grade: structured.grade,
        sem: startSem,
        line,
        term: keyTerm,
        category: structured.category,
        zone: zoneOfCategory(structured.category),
      });
      continue;
    }

    if (grade || /[A-Z]{2,4}\d{4}/.test(line)) missed.push(line);
  }

  // 맨 앞 학기 헤더가 잘려서 붙여넣어진 경우(예: 2025-2 헤더 누락), 가장 늦은 학기 뒤로 놓는다
  const hasHead = found.some((f) => f.term === "__HEAD__");
  terms.sort();
  if (hasHead) terms.push("__HEAD__");

  const base = Math.max(0, SEMS.indexOf(startSem));
  for (const { term: t, ...r } of found) {
    const idx = Math.max(0, terms.indexOf(t));
    rows.push({ ...r, sem: SEMS[Math.min(7, base + idx)] });
  }
  return { rows, missed };
}
