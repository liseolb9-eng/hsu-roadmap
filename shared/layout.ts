/** 종이 위의 글자 조각. 왼쪽 위가 (0, 0) */
export interface Word { text: string; x: number; y: number; w: number; h: number }
export interface Page { width: number; words: Word[] }

const HEAD = /(?<![A-Za-z\d])20\d\d\s*학년도\s*(?:제\s*)?[12]\s*학기/g;
interface Line { y: number; h: number; words: Word[] }

/** 높이가 같은 조각끼리 한 줄로 묶는다 */
function linesOf(words: Word[]): Line[] {
  const out: Line[] = [];
  for (const w of words.filter((w) => w.text.trim()).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))) {
    const y = w.y + w.h / 2, last = out.at(-1);
    if (last && Math.abs(y - last.y) < Math.min(w.h, last.h) * 0.4) last.words.push(w); else out.push({ y, h: w.h, words: [w] });
  }
  for (const l of out) l.words.sort((a, b) => a.x - b.x);
  return out;
}
/** 조각을 이어 붙인다. 표의 칸처럼 멀리 떨어진 것은 탭으로 나눈다 */
function join(l: Line): { text: string; at: number[] } {
  let text = "", end = NaN;
  const at: number[] = [];
  for (const w of l.words) {
    const gap = w.x - end, sep = !(gap > l.h * 0.12) ? "" : gap > l.h * 1.2 ? "\t" : " ";
    for (const _ of sep) at.push(end);
    for (let i = 0; i < w.text.length; i++) at.push(w.x + (w.w * (i + 0.5)) / w.text.length);
    text += sep + w.text; end = w.x + w.w;
  }
  return { text, at };
}

const GRADE = /^(?:[A-D][+0O]|F|P)$/;
/** 과목 줄에 붙이면 안 되는 줄: 학기 제목, 표 제목, 합계 */
const EDGE = /20\d\d\s*학년도|구\s*분|교과목?명|신청|취득|평점|백분위/;
const overlap = (a: Word, b: Word) => a.x < b.x + b.w && b.x < a.x + a.w;

/** 칸이 좁아 여러 줄로 꺾인 과목명과 이수구분을 '학점, 성적'이 적힌 줄에 합친다. 표의 칸은 세로 가운데로 맞춰져 있다 */
function unwrap(lines: Line[]): string[] {
  const marks = lines.map((l) => { const k = l.words.findIndex((w, i) => /^\d{1,2}$/.test(w.text) && GRADE.test(l.words[i + 1]?.text ?? "")); return k < 0 ? null : [l.words[k], l.words[k + 1]]; });
  const edge = lines.map((l, i) => !marks[i] && EDGE.test(join(l).text)), extra = lines.map(() => [] as Line[]), used = new Set<number>();
  lines.forEach((l, i) => {
    if (marks[i] || edge[i]) return;
    const near = [-1, 1].flatMap((d) => { let j = i + d; while (lines[j] && !marks[j] && !edge[j]) j += d; return marks[j] ? [{ j, far: Math.abs(lines[j].y - l.y) }] : []; }).sort((a, b) => a.far - b.far)[0];
    if (!near || near.far > l.h * 3 || l.words.some((w) => marks[near.j]!.some((m) => overlap(w, m)))) return;
    extra[near.j].push(l); used.add(i);
  });
  return lines.flatMap((l, i) => {
    if (used.has(i)) return [];
    if (!extra[i].length) return [join(l).text];
    // 가로로 겹치거나 붙어 있는 조각끼리 한 칸으로 모으고, 칸 안에서는 위에서 아래로 잇는다
    const parts = [l, ...extra[i]].sort((a, b) => a.y - b.y), cells: { x: number; end: number; own?: boolean }[] = [];
    for (const w of parts.flatMap((p) => p.words).sort((a, b) => a.x - b.x)) { const c = cells.at(-1); if (marks[i]!.includes(w)) cells.push({ x: w.x, end: w.x + w.w, own: true }); else if (c && !c.own && w.x - c.end <= l.h * 0.6) c.end = Math.max(c.end, w.x + w.w); else cells.push({ x: w.x, end: w.x + w.w }); }
    return [cells.map((c) => parts.map((p) => join({ ...p, words: p.words.filter((w) => w.x >= c.x && w.x < c.end) }).text).join("")).join("\t")];
  });
}

/**
 * 학기 표가 좌우로 나란한 성적 화면을 한 줄씩 이어지는 글로 바꾼다.
 * 'OOOO학년도 O학기' 제목이 놓인 자리로 칸을 나누고, 쪽이 바뀌면 같은 칸의 학기를 이어서 적는다.
 */
export function pagesToText(raw: Page[]): string {
  // 글꼴에 따라 띄어쓰기가 보이지 않는 제어 문자로 저장된다
  const pages = raw.map((p) => ({ ...p, words: p.words.map((w) => ({ ...w, text: w.text.replace(/[\u0000-\u001f\u00a0]/g, " ").normalize("NFC") })) }));
  const width = Math.max(1, ...pages.map((p) => p.width)), heads: number[] = [];
  for (const p of pages) for (const l of linesOf(p.words)) { const { text, at } = join(l); for (const m of text.matchAll(HEAD)) heads.push((at[m.index] + at[m.index + m[0].length - 1]) / 2); }
  heads.sort((a, b) => a - b);
  // 제목 사이가 쪽 너비의 1/5 넘게 벌어졌으면 칸이 나뉜 것이다. 오른쪽 표의 '구분' 바로 왼쪽 빈 곳을 경계로 삼는다
  const all = pages.flatMap((p) => p.words), first = pages.flatMap(({ words }) => words.filter((w) => /^구\s*분$/.test(w.text.trim()) || (w.text.trim() === "구" && words.some((v) => v.text.trim() === "분" && overlap(v, w) && v.y > w.y && v.y - w.y < w.h * 3)))).map((w) => w.x);
  const cross = (x: number) => all.filter((w) => w.x < x && w.x + w.w > x).length;
  const cuts = heads.slice(1).flatMap((x, i) => {
    if (x - heads[i] <= width / 5) return [];
    const right = Math.max(...first.filter((f) => f > heads[i] && f < x));
    if (!Number.isFinite(right)) return [(x + heads[i]) / 2];
    const at = Array.from({ length: Math.ceil(width / 10) }, (_, k) => right - k), n = at.map(cross), min = Math.min(...n), a = n.indexOf(min);
    let b = a; while (n[b + 1] === min) b++;
    return [(at[a] + at[b]) / 2];
  });
  const out: string[] = [], last: string[] = [];
  // 첫 학기 제목 위의 합계와 이수 현황표는 칸을 나누지 않고 그대로 적는다
  const top = linesOf(pages[0]?.words ?? []), start = top.findIndex((l) => join(l).text.search(HEAD) >= 0), above = new Set(top.slice(0, Math.max(0, start)).flatMap((l) => l.words));
  for (const l of top.slice(0, Math.max(0, start))) out.push(join(l).text);
  for (const p of pages) for (let c = 0; c <= cuts.length; c++) {
    if (last[c]) out.push(last[c]);
    for (const text of unwrap(linesOf(p.words.filter((w) => { if (above.has(w)) return false; const m = w.x + w.w / 2; return m >= (cuts[c - 1] ?? -Infinity) && m < (cuts[c] ?? Infinity); })))) {
      const h = text.match(HEAD);
      if (h) last[c] = h[0];
      out.push(text);
    }
  }
  return out.join("\n");
}
