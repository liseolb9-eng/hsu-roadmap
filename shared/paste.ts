import type { Index } from "./plan.ts";
import { GRADES } from "./plan.ts";
import { SEMS, type Item, type Zone } from "./types.ts";

export interface PasteRow { code?: string; title: string; credits: number; grade?: string; sem: string; line: string; category?: string; zone?: Zone; major?: Item["major"]; area?: string }
const norm = (s: string) => s.normalize("NFKC").replace(/[\s·・\-_/()（）&,.:]/g, "").toLowerCase();

const CAT_RE = /^(교필|선필교|일교|전기|전필|전선|일선|교선|융선)$/;
const CODE_RE = /\b((?:[A-Z][A-Z0-9]{1,3}\d{4}|[A-Z]\d{2}[A-Z]\d{3}))\b/;
// 과목 코드(예: V020001) 속의 숫자를 "2000년 1학기"로 읽지 않게, 앞에 글자나 숫자가 붙은 것은 뺀다
const HEADER_RE = /(?<![A-Za-z\d])(20\d\d)\s*(?:학년도|년도|년|[-./])?\s*[-./]?\s*(?:제\s*)?([12])\s*(?:학기|$|\s)/;
const SUMMARY_RE = /^(구분|교과명|신청학점|취득학점|평점총계|평균평점|백분위|학기별|누계)\b/;

/** 이름이 바뀐 교양필수. 종합정보시스템 '성적조회(누적)'의 이수 현황표가 같은 자리로 묶어 보여 주는 것만 둔다 */
const RENAMED: Record<string, string> = { "사고와 표현(읽기와 쓰기)": "GEN0925", "사고와 표현(발표와 토론)": "GEN0925", "문제해결을 위한 코딩 첫 걸음": "GEN0926" };
const AREA: [RegExp, string][] = [[/예술/, "예술·스포츠"], [/인문/, "인문"], [/사회/, "사회"], [/자연|과학/, "과학기술"], [/융합/, "융합"]];
/** 성적 화면 맨 오른쪽 칸의 '선필교(인문학 분야)', '현재 : 제1트랙'을 읽는다 */
const areaOf = (note: string) => AREA.find(([re]) => re.test(note))?.[1];
const trackOf = (note: string): Zone | undefined => { const m = /제\s*([12])\s*트랙/.exec(note); return m ? (m[1] === "1" ? "t1" : "t2") : undefined; };

/** 숫자 0 대신 알파벳 O로 적힌 성적(AO)도 받는다 */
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

/**
 * 종합정보시스템 성적 화면의 한 줄(탭이나 공백으로 나뉜 것)에서 구조화된 정보를 읽는다.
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
  // 공백 구분: [구분] 과목명 교과코드 학점 성적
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

/** 과목 코드가 없는 '성적조회(누적)' 화면의 한 줄. 구분, 과목명, 학점, 성적이 모두 있을 때만 읽는다 */
function parsePlainLine(line: string): { category: string; title: string; credits: number; grade?: string; note: string } | null {
  const m = /^(교필|선필교|일교|전기|전필|전선|일선|교선|융선)\s+(\S.*?)\s+(\d{1,2})\s+(A\+|A[0O]|B\+|B[0O]|C\+|C[0O]|D\+|D[0O]|F|P)(?:\s+(.*))?$/i.exec(line);
  if (!m || CODE_RE.test(m[2].toUpperCase()) || !(Number(m[3]) > 0) || Number(m[3]) > 12) return null;
  return { category: m[1], title: m[2].replace(/\s+/g, " "), credits: Number(m[3]), grade: fixGrade(m[4]), note: m[5] ?? "" };
}

/** 종합정보시스템 성적 화면의 글(PDF에서 꺼냈거나 복사해 붙인 것)에서 과목을 찾는다. 서버로 보내지 않고 브라우저 안에서만 처리한다 */
export function parsePaste(ix: Index, text: string, tracks: string[], startSem = "1-1"): { rows: PasteRow[]; missed: string[]; /** 이름이 바뀐 옛 교양필수가 들어 있다 */ oldGeneral: boolean } {
  const mine = new Set(tracks.flatMap((t) => ix.tracks.get(t)?.courses.map((c) => c.code) ?? []));
  const byName = new Map<string, string[]>();
  for (const [code, c] of Object.entries(ix.catalog.courses)) byName.set(norm(c.name), [...(byName.get(norm(c.name)) ?? []), code]);
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  // '선형대수'처럼 이름이 같은 과목이 여러 트랙에 있으면, 이 성적표의 전공 과목이 가장 많이 들어 있는 트랙의 것으로 본다
  const major = new Set(lines.flatMap((l) => { const p = parsePlainLine(l); return p && /^전/.test(p.category) ? byName.get(norm(p.title)) ?? [] : []; }));
  const weight = new Map<string, number>();
  for (const t of ix.catalog.tracks) { const n = t.courses.filter((c) => major.has(c.code)).length; for (const c of t.courses) weight.set(c.code, Math.max(weight.get(c.code) ?? 0, n)); }
  const choose = (name: string, category?: string) => {
    const gen = zoneOfCategory(category) === "gen", s = (c: string) => (gen === ix.general.has(c) ? 1000 : 0) + (mine.has(c) ? 500 : 0) + (weight.get(c) ?? 0);
    return [...(byName.get(norm(name)) ?? [])].sort((a, b) => s(b) - s(a))[0];
  };
  const renamed = new Map(Object.entries(RENAMED).map(([k, v]) => [norm(k), v]));
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  const rows: PasteRow[] = [], missed: string[] = [];
  const terms: string[] = [];
  let term = "";
  const found: (PasteRow & { term: string })[] = [];

  // 성적표에 적힌 취득학점 합계. 읽은 과목과 맞는지 검산하는 데 쓴다
  const sumAt = lines.findIndex((l) => /^신청학점\s+취득학점\s+평점총계/.test(l)), sumOf = /^\d+\s+(\d+)\s/.exec(lines[sumAt + 1] ?? "");
  const official = sumAt >= 0 && sumOf && !lines.slice(0, sumAt).some((l) => HEADER_RE.test(l)) ? Number(sumOf[1]) : undefined;

  let above = "", tables = 0;
  for (const line of lines) {
    const note = above; above = "";
    // 같은 학기 제목 아래에 표가 두 번 나오면 그 사이 제목을 놓친 것이다
    if (/^구분\s+교과목?명/.test(line) && ++tables === 2) missed.push(`${term ? term.replace("-", "학년도 ") + "학기 다음 표의 " : ""}학기 제목을 읽지 못했어요. 학기가 맞는지 확인해 주세요.`);
    if (!line || SUMMARY_RE.test(line) || /^[\d.]+$/.test(line)) continue;
    const h = HEADER_RE.exec(line);
    if (h) {
      term = `${h[1]}-${h[2]}`; tables = 0;
      if (!terms.includes(term)) terms.push(term);
      continue;
    }

    // 분야 이름이 길면 '선필교(자연과학 및' 부분이 과목보다 한 줄 위에 놓인다
    if (/^선필교\s*\(/.test(line)) { above = line; continue; }

    const plain = parsePlainLine(line);
    if (plain) {
      const exact = choose(plain.title, plain.category), old = renamed.get(norm(plain.title));
      // 예전에 두 과목이던 교양필수는 한 과목에만 새 코드를 붙인다. 둘 다 붙이면 재수강으로 보고 학점을 한 번만 센다
      const code = exact ?? (old && !found.some((f) => f.code === old) ? old : undefined);
      const keyTerm = term || "__HEAD__", title = exact ? ix.course(exact).name : plain.title;
      if (found.some((f) => f.title === title && f.term === keyTerm)) continue;
      const isMajor = /^전[기필선]$/.test(plain.category), zone = isMajor && !exact ? trackOf(plain.note) ?? "t1" : zoneOfCategory(plain.category);
      const area = plain.category === "선필교" ? areaOf(plain.note || note) : undefined;
      found.push({ ...(code ? { code } : {}), title, credits: plain.credits, grade: plain.grade, sem: startSem, line, term: keyTerm, category: plain.category, zone, ...(isMajor && !exact ? { major: plain.category as Item["major"] } : {}), ...(area ? { area } : {}) });
      continue;
    }

    const structured = parseStructuredLine(line);
    const rawCode = structured?.code ?? (line.toUpperCase().match(/\b(?:[A-Z][A-Z0-9]{1,3}\d{4}|[A-Z]\d{2}[A-Z]\d{3})\b/g) ?? [])[0];
    const catalogCode = rawCode && ix.course(rawCode) ? rawCode : undefined;
    // 낱말이 시작하는 자리에서만 견준다. '경영데이터의 이해'를 '데이터의 이해'로 읽지 않게 한다
    const flat = line.split(/\s+/).map((_, i, l) => norm(l.slice(i).join("")));
    const nameMatch = choose(names.find((n) => n.length >= 3 && flat.some((f) => f.startsWith(n))) ?? "");
    const hit = catalogCode ?? nameMatch;
    const gMatch = /(?:^|[\s\t|,])(A\+|A[0O]|B\+|B[0O]|C\+|C[0O]|D\+|D[0O]|F|P)(?=$|[\s\t|,])/i.exec(line.toUpperCase());
    const grade = structured?.grade ?? fixGrade(gMatch?.[1]);

    // 첫 학기 제목보다 위에 있고 성적이 없는 줄은 '이수 현황표'에 적힌 과목 이름일 뿐이다
    if (!term && !structured && !grade && lines.some((l) => HEADER_RE.test(l))) continue;
    if (hit) {
      if (!grade && CAT_RE.test(line.split(/\s+/)[0])) missed.push(`${ix.course(hit).name}: 과목은 찾았지만 성적을 읽지 못했어요.`);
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

    if (grade || /[A-Z]{2,4}\d{4}/.test(line) || /^(교필|선필교|일교|전기|전필|전선|일선)\s+\S+.*\s\d(\s|$)/.test(line)) missed.push(line);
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
  // F는 취득학점이 아니고, 재수강한 과목은 마지막 한 번만 센다
  const last = new Map([...rows].sort((a, b) => SEMS.indexOf(a.sem) - SEMS.indexOf(b.sem)).map((r) => [r.code ?? r.title, r]));
  const sum = [...last.values()].reduce((n, r) => n + (r.grade === "F" ? 0 : r.credits), 0);
  if (official !== undefined && rows.length && sum !== official) missed.push(`성적표의 취득학점은 ${official}학점인데 읽은 과목은 ${sum}학점이에요. 빠지거나 잘못 읽은 과목이 있는지 확인해 주세요.`);
  return { rows, missed, oldGeneral: rows.some((r) => renamed.has(norm(r.title)) && r.grade !== "F") };
}

/** 읽은 과목을 로드맵에 넣는다. 계획에 있던 과목이면 그 자리를 쓰되, 과목 이름과 학점은 성적표에 적힌 대로 바꾼다 */
export function mergePaste(items: Item[], rows: PasteRow[], newId: () => string): Item[] {
  let out = [...items];
  for (const r of rows) {
    const same = out.find((i) => (r.code ? i.code === r.code : !i.code && !i.open && i.title === r.title) && (!i.done || i.sem === r.sem));
    const next: Item = { ...(same ?? { id: newId(), kind: "course", ...(r.code ? { code: r.code } : {}), ...(r.zone ? { zone: r.zone } : {}), ...(r.major ? { major: r.major } : {}), ...(r.area ? { area: r.area } : {}) }), title: r.title, credits: r.credits, sem: r.sem, done: true, grade: r.grade as Item["grade"] };
    out = same ? out.map((i) => (i.id === same.id ? next : i)) : [...out, next];
  }
  return out;
}
