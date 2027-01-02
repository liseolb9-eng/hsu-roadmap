import { GRADES, trunc2, type Index } from "./plan.ts";
import type { Item, Track } from "./types.ts";
export interface Tags { note: string; types: [string, string, string][]; interests: { id: string; label: string; types: string }[]; tracks: Record<string, Record<string, number>> }
export interface Parts { pick: number; type: number; job: number; done: number; grade: number }
export interface Match { track: Track; score: number; reasons: string[]; parts: Parts }

export interface Graded { code: string; credits: number; grade: string }
/** 이수 기록에서 추천에 쓸 성적만 고른다. 다시 들은 과목은 뒤의 성적만 보고, P는 비교할 수 없어 뺀다 */
export function gradesOf(items: Pick<Item, "kind" | "code" | "credits" | "grade" | "sem" | "done">[]): Graded[] {
  const last = new Map<string, Graded>();
  for (const i of [...items].sort((a, b) => a.sem.localeCompare(b.sem))) if (i.kind === "course" && i.done && i.code && i.grade && i.grade in GRADES) last.set(i.code, { code: i.code, credits: i.credits, grade: i.grade });
  return [...last.values()];
}
/** 성적 근거가 적을 때 0으로 끌어당기는 정도(학점). 3학점 과목 두 개만큼은 모여야 절반이 반영된다. 팀이 정한 값 */
export const PRIOR = 6;
const NEED_WEIGHT: Record<string, number> = { 전기: 1, 전필: 1, 전선: 0.6 };
export interface GradeFit { value: number; mean: number; used: { name: string; grade: string; diff: number; weight: number }[] }
/**
 * 트랙 과목의 성적이 '내 평균'보다 얼마나 높은지 잰다(수축 추정).
 * 평점 자체가 아니라 평균과의 차이를 보므로 평점이 낮은 학생도 자기 강점을 찾을 수 있고,
 * 과목이 적으면 값이 0에 가까워져 한두 과목 성적에 휘둘리지 않는다.
 */
export function gradeFit(ix: Index, track: Track, grades: Graded[], prior = PRIOR): GradeFit {
  const all = grades.reduce((a, g) => a + g.credits, 0), mean = all ? grades.reduce((a, g) => a + GRADES[g.grade] * g.credits, 0) / all : 0;
  const used = grades.flatMap((g) => {
    const o = ix.offer(track.id, g.code);
    return o ? [{ name: ix.course(g.code).name, grade: g.grade, diff: GRADES[g.grade] - mean, weight: (NEED_WEIGHT[o.type] ?? 0.6) * g.credits }] : [];
  });
  const weight = used.reduce((a, u) => a + u.weight, 0);
  return { value: weight ? used.reduce((a, u) => a + u.weight * u.diff, 0) / (weight + prior) : 0, mean, used };
}
function gradeReason(f: GradeFit): string | null {
  if (Math.abs(f.value) < 0.05) return null;
  const up = f.value > 0, few = f.used.length < 3 ? ` (성적 근거가 ${f.used.length}과목뿐이라 조금만 반영했어요)` : "";
  const top = f.used.filter((u) => (up ? u.diff > 0 : u.diff < 0)).sort((a, b) => Math.abs(b.diff * b.weight) - Math.abs(a.diff * a.weight)).slice(0, 2);
  return `성적: ${top.map((u) => `${u.name} ${u.grade}`).join(", ")}, 내 평균 ${trunc2(f.mean).toFixed(2)}보다 ${up ? "높아요" : "낮아 점수를 줄였어요"}${few}`;
}

/** 어느 분야에나 붙는 말. '앱 개발자'에서 '개발자'만 겹친 트랙이 위로 오지 않게 낮게 본다 */
export const COMMON = new Set(["개발자", "디자이너", "전문가", "분석가", "관리자", "기획자", "엔지니어", "연구원", "담당자", "교사", "작가", "개발", "디자인", "기획", "분석", "관리"]);
/** 학생이 쓰는 말과 학교 자료의 말이 다른 경우 */
const ALIAS: Record<string, string[]> = { 앱: ["모바일", "스마트폰"], 어플: ["모바일", "스마트폰"], 코딩: ["프로그래밍", "소프트웨어"], AI: ["인공지능"], 인공지능: ["AI"] };

/** 관심사 점수 + 희망 진로 글자 일치 + 이미 들은 과목 + 성적. 모든 근거를 문장으로 돌려준다 */
export function recommend(ix: Index, tags: Tags, picks: string[], career: string, doneCodes: string[], codes: string[] = [], k: { pick: number; type: number; job: number; done: number; grade?: number; prior?: number } = { pick: 1, type: 1, job: 1, done: 1 }, grades: Graded[] = []): Match[] {
  const words = career.split(/[\s,·/()]+/).map((w) => w.trim()).filter((w) => w.length >= 2 || w === "앱" || w === "웹");
  const key = words.filter((w) => !COMMON.has(w)).flatMap((w) => [w, ...(ALIAS[w] ?? [])]), common = words.filter((w) => COMMON.has(w)), has = (list: string[], ws: string[]) => list.filter((j) => ws.some((w) => j.toLowerCase().includes(w.toLowerCase())));
  const label = new Map(tags.interests.map((i) => [i.id, i.label]));
  return ix.catalog.tracks.map((track) => {
    const t = tags.tracks[track.id] ?? {};
    const reasons: string[] = [];
    const parts: Parts = { pick: 0, type: 0, job: 0, done: 0, grade: 0 };
    const max = Object.values(t).reduce((a, b) => a + b, 0) || 1;
    const hit = picks.filter((p) => t[p]).sort((a, b) => t[b] - t[a]);
    // 고른 관심사가 트랙 성격에서 차지하는 비중도 함께 본다
    const raw = hit.reduce((a, p) => a + t[p], 0);
    parts.pick = k.pick * (raw + (raw / max) * 2);
    if (hit.length) reasons.push(`관심사: ${hit.map((p) => label.get(p)).join(", ")}`);
    // 고용24 직업선호도검사 흥미 유형. 트랙의 관심사 가운데 그 유형에 드는 비중을 본다
    const fit = codes.map((c) => ({ c, v: tags.interests.reduce((a, i) => a + (t[i.id] ?? 0) * (i.types[0] === c ? 1 : i.types.includes(c) ? 0.5 : 0), 0) / max })).filter((f) => f.v >= 0.3);
    if (fit.length) { parts.type = k.type * fit.reduce((a, f) => a + f.v * 3, 0); reasons.push(`흥미 유형: ${fit.map((f) => tags.types.find((x) => x[0] === f.c)![1]).join(", ")}`); }
    const all = [...track.jobs, ...track.paths.map((p) => p.career)], sure = has(all, key), jobs = sure.length ? sure : has(all, words);
    const named = has([track.name], key).length > 0;
    if (jobs.length || named) parts.job = k.job * (sure.length || named ? 4 + Math.min(2, sure.length + (named ? 1 : 0) - 1) : key.length ? 1 : 4);
    // '모바일 소프트웨어 개발자'처럼 분야와 하는 일이 한 직업에 함께 있으면 더 가깝다
    if (has(sure, common).length) parts.job += k.job;
    if (named && !jobs.length) reasons.push(`트랙 이름에 '${key.find((w) => has([track.name], [w]).length)}' 포함`);
    if (jobs.length) reasons.push(`졸업 후 진로에 '${[...new Set([...has(sure, common), ...jobs])].slice(0, 2).join("', '")}' 포함`);
    const done = track.courses.filter((c) => doneCodes.includes(c.code));
    if (done.length) { parts.done = k.done * Math.min(4, done.length * 0.8); reasons.push(`이미 들은 과목 ${done.length}개가 이 트랙 과목이에요`); }
    const base = parts.pick + parts.type + parts.job + parts.done;
    if (grades.length && base > 0) {
      const f = gradeFit(ix, track, grades, PRIOR * (k.prior ?? 1)), why = gradeReason(f);
      // 희망 진로와 비슷한 크기까지만 움직인다
      parts.grade = (k.grade ?? 1) * Math.max(-4, Math.min(4, f.value * 4));
      if (why) reasons.push(why);
    }
    return { track, base, score: base + parts.grade, reasons, parts };
    // 성적이 낮아도 목록에서 빼지 않고 순서만 낮춘다
  }).filter((m) => m.base > 0).map(({ base: _, ...m }) => m).sort((a, b) => b.score - a.score);
}

export const TRIALS = 100, TOP = 6;

/** 입학 모집단위(제1트랙 가능 목록)에 속한 트랙들과 연결된 관심사를 먼저 추린다 */
export function unitInterests(tags: Tags, allowedTrackIds?: string[]): { primary: Tags["interests"]; rest: Tags["interests"] } {
  if (!allowedTrackIds?.length) return { primary: tags.interests, rest: [] };
  const weights = new Map<string, number>();
  for (const tid of allowedTrackIds) {
    const t = tags.tracks[tid] ?? {};
    for (const [id, v] of Object.entries(t)) {
      weights.set(id, (weights.get(id) ?? 0) + v);
    }
  }
  const primary = tags.interests
    .filter((i) => (weights.get(i.id) ?? 0) > 0)
    .sort((a, b) => (weights.get(b.id) ?? 0) - (weights.get(a.id) ?? 0));
  if (!primary.length || primary.length === tags.interests.length) return { primary: tags.interests, rest: [] };
  const inPrimary = new Set(primary.map((i) => i.id));
  return { primary, rest: tags.interests.filter((i) => !inPrimary.has(i.id)) };
}

/**
 * 제1트랙을 고른 뒤, 함께 엮을 제2트랙을 더 정교하게 추천한다.
 * - 기본 추천 점수(관심사·직업·이수과목·성적)에 더해
 * - 1트랙이 충분히 채우지 못한 '남은 관심사'를 보완해 주는 트랙에 가산점을 주고
 * - 1트랙과 겹치는 과목 수(또는 무중복 융합) 근거를 함께 돌려준다.
 */
export function recommendSecondTrack(
  ix: Index,
  tags: Tags,
  t1Id: string,
  picks: string[],
  career: string,
  doneCodes: string[],
  grades: Graded[] = [],
  k?: Parameters<typeof recommend>[6],
): Match[] {
  const t1 = ix.tracks.get(t1Id);
  if (!t1) return recommend(ix, tags, picks, career, doneCodes, [], k, grades);
  const baseMap = new Map(recommend(ix, tags, picks, career, doneCodes, [], k, grades).map((m) => [m.track.id, m]));
  const label = new Map(tags.interests.map((i) => [i.id, i.label]));
  const t1Tags = tags.tracks[t1Id] ?? {};
  const uncovered = picks.filter((p) => (t1Tags[p] ?? 0) < 2);
  const t1Codes = new Set(t1.courses.map((c) => c.code));

  const norm = (m: Record<string, number>) => Math.sqrt(Object.values(m).reduce((a, v) => a + v * v, 0));
  const n1 = norm(t1Tags);
  const out: Match[] = [];
  for (const track of ix.catalog.tracks) {
    if (track.id === t1Id) continue;
    const base = baseMap.get(track.id);
    const t2Tags = tags.tracks[track.id] ?? {};
    const reasons = base ? [...base.reasons] : [];
    const parts: Parts = base ? { ...base.parts } : { pick: 0, type: 0, job: 0, done: 0, grade: 0 };
    let score = base ? base.score : 0;

    // 1트랙과 관심사 축이 얼마나 맞닿아 있는지 코사인 유사도로 계산한다
    const n2 = norm(t2Tags);
    const dot = Object.entries(t1Tags).reduce((a, [k, v]) => a + v * (t2Tags[k] ?? 0), 0);
    const cosine = n1 && n2 ? dot / (n1 * n2) : 0;

    // 1트랙이 약하게 다룬 사용자 관심사를 채워 주는 보완 트랙을 크게 우대한다
    const fill = uncovered.filter((p) => (t2Tags[p] ?? 0) >= 2);
    if (fill.length) {
      score += fill.length * 4.5;
      reasons.unshift(`1트랙에서 다루지 않은 '${fill.map((p) => label.get(p) ?? p).join(", ")}' 보완`);
    }

    if (score > 0) {
      // 사용자가 고른 관심사와 맞물린 후보들 사이에서 1트랙과 자연스럽게 이어지는 트랙을 살짝 우대한다
      score += cosine * 0.8;
    } else if (cosine >= 0.35) {
      // 관심사·직업 입력이 적더라도 1트랙과 결이 가까운 인접 트랙은 보조 후보로 살린다(단, 직접 일치 후보를 역전하지 않음)
      const sharedInterest = Object.keys(t1Tags).filter((k) => (t1Tags[k] ?? 0) >= 2 && (t2Tags[k] ?? 0) >= 2);
      score += cosine * 0.9;
      if (sharedInterest.length) {
        reasons.push(`1트랙과 같은 관심 축: ${sharedInterest.map((p) => label.get(p) ?? p).join(", ")}`);
      }
    }

    if (score <= 0) continue;
    // 예체능 실기 전공(동양화·서양화·무용·발레)은 타 계열 학생이 직접 공연·회화 진로를 고르지 않았다면 제2트랙 추천 상단에 올리지 않는다
    if (ARTS_IDS.has(track.id) && !ARTS_IDS.has(t1Id) && !picks.includes("stage") && (parts.job ?? 0) < 4) {
      continue;
    }

    const sharedCourses = track.courses.filter((c) => t1Codes.has(c.code)).length;
    if (sharedCourses > 0 && track.college === t1.college) {
      reasons.push(`1트랙과 겹치는 과목 ${sharedCourses}개 (같은 계열 심화)`);
    } else if (sharedCourses === 0 && track.college !== t1.college) {
      reasons.push("겹치는 과목 없이 폭넓게 융합");
    }

    out.push({ track, score, reasons, parts });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** 희망 진로 글자에 자주 쓰이는 키워드와 관심사 id의 보조 연결 */
const CAREER_HINTS: [RegExp, string[]][] = [
  [/ai|인공지능|머신러닝|딥러닝/i, ["ai", "code", "data"]],
  [/데이터|분석|bi|통계/i, ["data", "ai", "code"]],
  [/보안|해킹|프라이버시|사이버|정보보호/i, ["security", "code"]],
  [/앱|모바일|웹|개발|프로그래|소프트웨어|sw|프론트|백엔드|클라우드|서버|엔지니어/i, ["code", "ux", "security"]],
  [/반도체|전자|회로|통신|임베디드|하드웨어/i, ["chip", "machine"]],
  [/로봇|기계|모빌리티|자율주행|자동차|드론/i, ["machine", "ai", "chip"]],
  [/물류|생산|품질|공정|스마트팩토리|컨설팅/i, ["ops", "data", "biz"]],
  [/ux|ui|사용자 경험/i, ["ux", "visual"]],
  [/디자인|시각|브랜드|일러스트|그래픽|회화/i, ["visual", "ux"]],
  [/게임|vr|ar|3d|실감|캐릭터/i, ["vr", "video", "visual"]],
  [/영상|애니|영화|콘텐츠|pd|유튜브|미디어/i, ["video", "story", "visual"]],
  [/패션|스타일|의류|md/i, ["fashion", "biz"]],
  [/뷰티|헤어|메이크업|화장품|피부|네일/i, ["beauty", "fashion"]],
  [/공간|인테리어|건축|전시|vmd/i, ["space", "visual"]],
  [/도시|교통|부동산|입지|상권/i, ["urban", "money", "policy"]],
  [/무역|통상|해외|글로벌/i, ["global", "lang", "biz"]],
  [/창업|스타트업|플랫폼/i, ["startup", "biz"]],
  [/마케|경영|사업|기획|전략|영업|pm|po/i, ["biz", "data", "startup"]],
  [/회계|금융|경제|재무|투자|은행|세무|재경/i, ["money", "data"]],
  [/공무|행정|정책|법|공기업|공공/i, ["policy", "people"]],
  [/도서|사서|기록|문헌|아카이브/i, ["archive", "story", "data"]],
  [/큐레이|역사|문학|글|출판|작가|에디터|축제/i, ["story", "space", "archive"]],
  [/한국어|영어|번역|통역|외국어|언어/i, ["lang", "people"]],
  [/교사|교육|상담|복지|가르|코치/i, ["people", "lang"]],
  [/무용|발레|연기|공연|무대|예술/i, ["stage", "visual"]],
];

/**
 * 희망 진로(career)에 맞는 관심사만 추려서 돌려준다.
 * 1) 실제 카탈로그에서 해당 진로와 맞는 트랙들의 관심사 가중치를 합산하고
 * 2) 보조 키워드 힌트를 더해, 선택한 진로와 직접 관련된 선택지만 남긴다.
 */
export function relevantInterests(ix: Index, tags: Tags, career: string): { items: Tags["interests"]; narrowed: boolean } {
  const q = career.trim();
  if (!q) return { items: tags.interests, narrowed: false };
  const weights = new Map<string, number>();
  const matched = recommend(ix, tags, [], q, []).slice(0, 6);
  for (const m of matched) {
    const t = tags.tracks[m.track.id] ?? {};
    for (const [id, v] of Object.entries(t)) {
      weights.set(id, (weights.get(id) ?? 0) + v * Math.max(1, m.score));
    }
  }
  for (const [re, ids] of CAREER_HINTS) {
    if (re.test(q)) {
      ids.forEach((id, i) => weights.set(id, (weights.get(id) ?? 0) + (i === 0 ? 12 : 7)));
    }
  }
  const scored = tags.interests
    .map((item) => ({ item, w: weights.get(item.id) ?? 0 }))
    .filter((x) => x.w > 0)
    .sort((a, b) => b.w - a.w);
  if (!scored.length) return { items: tags.interests, narrowed: false };
  return { items: scored.slice(0, 6).map((x) => x.item), narrowed: true };
}

/** 한성대 1트랙 + 2트랙 조합이 심화인지 융합인지와 공개 자료 기반 조합 방향 설명 */
const ARTS_IDS = new Set(["T40", "T41", "T42", "T43", "T44"]);
export function comboSynergy(a?: Track, b?: Track): { kind: "심화 조합" | "융합 조합"; note: string } | null {
  if (!a || !b) return null;
  if (a.college === b.college) {
    // 크리에이티브인문예술대학(HUM) 안에서도 인문학부(T33~T39)와 예술학부(T40~T44)는 성격이 달라 융합 조합으로 안내한다
    if (a.college === "HUM" && ARTS_IDS.has(a.id) !== ARTS_IDS.has(b.id)) {
      return {
        kind: "융합 조합",
        note: "예술 실기·창작 감각에 인문·문화 콘텐츠·기획 역량을 더해 예술기획·큐레이션·교육으로 넓히는 조합이에요.",
      };
    }
    return {
      kind: "심화 조합",
      note: "같은 단과대 안에서 인접한 두 트랙을 묶어 한 분야의 전문성을 깊게 파는 조합이에요.",
    };
  }
  const pair = [a.college, b.college].sort().join("+");
  const NOTES: Record<string, string> = {
    "DES+ENG": "개발과 디자인 언어를 함께 익혀 UI/UX·프론트엔드·서비스 기획 직무에 강점이 생기는 융합 조합이에요.",
    "ENG+SOC": "경영·정책·경제 도메인에 데이터·SW 역량을 더해 분석가·전략기획·데이터 마케터로 확장하기 좋은 융합 조합이에요.",
    "DES+HUM": "인문학적 스토리텔링에 시각·공간·콘텐츠 제작 역량을 결합해 전시·브랜드·콘텐츠 기획으로 뻗기 좋은 조합이에요.",
    "DES+SOC": "시장·비즈니스 감각과 디자인 역량을 함께 쌓아 브랜드 매니저·패션MD·프로덕트 기획에 어울리는 조합이에요.",
    "ENG+HUM": "인문·언어·역사 이해에 디지털·AI 기술을 더해 디지털 인문학·언어 AI·에듀테크 분야로 넓히는 조합이에요.",
    "HUM+SOC": "사회·제도 이해와 글쓰기·언어 역량을 결합해 정책·공공·글로벌 커뮤니케이션에 강점을 만드는 조합이에요.",
    "CRE+ENG": "AI·보안·모빌리티 같은 창의융합 전공에 공학 핵심 트랙을 더해 기술 깊이를 끌어올리는 조합이에요.",
    "CRE+SOC": "AI·보안·창업 역량에 경영·법·정책 이해를 더해 기술 기반 사업·거버넌스 진로로 잇는 조합이에요.",
    "CRE+DES": "AI·모빌리티·콘텐츠 기술과 디자인 감각을 묶어 차세대 인터랙티브 서비스·제품을 다루는 조합이에요.",
    "CRE+HUM": "첨단 기술·보안·콘텐츠와 인문·언어·문화 감각을 연결해 기획·윤리·콘텐츠 직무로 확장하는 조합이에요.",
  };
  return {
    kind: "융합 조합",
    note: NOTES[pair] ?? "서로 다른 단과대의 두 트랙을 섞어 자신만의 융합 전공 강점을 만드는 조합이에요.",
  };
}

export interface CareerFeedback {
  tracks: { track: Track; matchedCourses: string[]; jobs: string[] }[];
  careerIdeas: string[];
  activityTips: string[];
}

const ACT_TIPS: Record<string, string> = {
  인턴십: "실무 경험이 있어 직무 중심 심화·현장연계 MD나 바로 포트폴리오 고도화로 잇기 좋아요.",
  공모전: "수상·출품 경험은 면접 노트와 직무 역량 증명에 바로 쓸 수 있어요.",
  "개인 프로젝트": "직접 만든 결과물이 있어 개발·기획·데이터·디자인 실무형 진로를 어필하기 유리해요.",
  "포트폴리오 정리": "지금까지 한 활동을 직무별로 묶어 두면 4학년 취업·대학원 컨택 준비가 빨라져요.",
  "자격증 준비": "전공·직무 자격은 공공·회계·IT·보안 분야 서류 경쟁력을 높여 줘요.",
  "어학 시험": "어학 역량이 있어 글로벌비즈니스·국제무역·해외진출 직무까지 시야를 넓힐 수 있어요.",
  대외활동: "협업·커뮤니케이션 경험이 있어 마케팅·기획·브랜드·PM 직무와 잘 맞아요.",
  봉사활동: "사회 문제·교육·공공·상담 분야 진로에서 강점이 되는 경험이에요.",
  스터디: "기초를 꾸준히 다진 경험이 있어 전공 심화·학석사 연계과정 준비에도 도움이 돼요.",
};

/** 이미 들은 과목 코드와 해본 대외활동을 바탕으로 고민해 볼 수 있는 트랙·진로 피드백을 만든다 */
export function suggestCareersFromHistory(ix: Index, tags: Tags, doneCodes: string[], doneActs: string[] = []): CareerFeedback {
  const codeSet = new Set(doneCodes);
  const tracks = codeSet.size
    ? ix.catalog.tracks
        .map((track) => {
          const matchedCourses = track.courses
            .filter((o) => codeSet.has(o.code))
            .map((o) => ix.course(o.code)?.name ?? o.code);
          const jobs = [...new Set([...track.paths.map((p) => p.career), ...track.jobs])].slice(0, 4);
          return { track, matchedCourses, jobs };
        })
        .filter((x) => x.matchedCourses.length > 0)
        .sort((a, b) => b.matchedCourses.length - a.matchedCourses.length)
        .slice(0, 3)
    : [];
  const careerIdeas = [...new Set(tracks.flatMap((t) => t.jobs))].slice(0, 6);
  // 들은 과목이 있을 때 관련 관심사 축으로도 보조 설명을 덧붙일 수 있게 tags 파라미터를 유지
  void tags;
  const activityTips = doneActs.map((act) => ACT_TIPS[act]).filter(Boolean).slice(0, 4);
  return { tracks, careerIdeas, activityTips };
}

/**
 * 추천이 얼마나 믿을 만한지 재는 민감도 분석.
 * 관심사 점수는 팀이 정한 값이라 틀릴 수 있으므로, 점수를 1점씩, 근거별 비중을 30%까지 무작위로 바꿔
 * 100번 다시 계산하고 그래도 화면에 보여 주는 6위 안에 남는 횟수를 센다. 난수 씨앗이 고정되어 늘 같은 값이 나온다.
 */
export function stability(ix: Index, tags: Tags, picks: string[], career: string, doneCodes: string[], codes: string[], grades: Graded[] = [], shown: { /** 제2트랙 추천이면 제1트랙 */ first?: string; /** 화면에 보일 수 있는 트랙 */ ok?: (id: string) => boolean; top?: number } = {}): Map<string, number> {
  let a = 2027;
  const rnd = () => ((a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const hits = new Map<string, number>(), w = () => 0.7 + rnd() * 0.6;
  for (let n = 0; n < TRIALS; n++) {
    const tracks = Object.fromEntries(Object.entries(tags.tracks).map(([id, t]) => [id, Object.fromEntries(Object.entries(t).map(([i, v]) => [i, Math.max(0.5, v + Math.floor(rnd() * 3) - 1)]))]));
    const k = { pick: w(), type: w(), job: w(), done: w(), ...(grades.length ? { grade: w(), prior: w() } : {}) }, jitter = { ...tags, tracks };
    // 화면과 같은 방법으로 순위를 매기고, 화면에 보일 수 있는 트랙만 센다
    const list = shown.first ? recommendSecondTrack(ix, jitter, shown.first, picks, career, doneCodes, grades, k) : recommend(ix, jitter, picks, career, doneCodes, codes, k, grades);
    for (const m of list.filter((x) => !shown.ok || shown.ok(x.track.id)).slice(0, shown.top ?? TOP)) hits.set(m.track.id, (hits.get(m.track.id) ?? 0) + 1);
  }
  return hits;
}
