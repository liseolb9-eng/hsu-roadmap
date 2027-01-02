import { useMemo, useState } from "react";
import { SEMS, semName } from "../shared/types.ts";
import { activities, addItems, current, ix, trackName, useStore } from "./store.ts";

const CATS = ["전체", "MD", "전공확장", "진학"] as const;

interface ProgramsProps {
  compact?: boolean;
  track1?: string;
  track2?: string;
  career?: string;
  takenCodes?: string[];
}

export function Programs({ compact = false, track1, track2, career, takenCodes }: ProgramsProps) {
  const st = useStore();
  const active = current(st);
  const t1 = track1 ?? active?.track1 ?? "";
  const t2 = track2 ?? active?.track2 ?? "";
  const job = (career ?? active?.career ?? "").trim();
  const doneSet = useMemo(() => {
    const rec = st.record.map((i) => i.code).filter((c): c is string => !!c);
    return new Set([...rec, ...(takenCodes ?? [])]);
  }, [st.record, takenCodes]);

  const [cat, setCat] = useState<(typeof CATS)[number]>(compact ? "MD" : "전체");
  const all = activities.programs ?? [];
  const list = cat === "전체" ? all : all.filter((p) => p.category === cat);

  /** 아직 듣지 않은 과목 중 현재 트랙·진로와 가장 맞닿는 심화·실습·MD 연계 추천 과목 */
  const picks = useMemo(() => {
    if (!t1) return [];
    const words = job.split(/[\s,·/()]+/).map((w) => w.trim()).filter((w) => w.length >= 2);
    const tracks = [t1, t2].filter(Boolean);
    const seen = new Set<string>();
    const scored: { code: string; name: string; credits: number; track: string; reason: string; score: number }[] = [];
    for (const id of tracks) {
      const tr = ix.tracks.get(id);
      if (!tr) continue;
      for (const o of tr.courses) {
        if (doneSet.has(o.code) || seen.has(o.code)) continue;
        const c = ix.course(o.code);
        if (!c) continue;
        seen.add(o.code);
        const isCap = /캡스톤|인턴십|현장|프로젝트|연계/.test(c.name);
        const isAdv = o.slots.some((s) => s.startsWith("3-") || s.startsWith("4-"));
        const isJob = words.some((w) => c.name.includes(w));
        let score = 0;
        const reasons: string[] = [];
        if (isCap) { score += 4; reasons.push("실무·현장연계"); }
        if (isJob) { score += 3; reasons.push("희망 진로 관련"); }
        if (isAdv) { score += 2; reasons.push("3·4학년 심화"); }
        if (o.type === "전필") { score += 2; reasons.push("전공필수"); }
        if (score >= 2) {
          scored.push({ code: o.code, name: c.name, credits: c.credits, track: tr.name, reason: reasons.join(" · "), score });
        }
      }
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, 6);
  }, [t1, t2, job, doneSet]);

  /** 처음 만드는 중에는 아직 넣을 로드맵이 없다 */
  const sem = SEMS[SEMS.indexOf(st.now) + 1] ?? st.now, mine = (name?: string) => active?.items.find((i) => i.title === name);

  return (
    <section className={compact ? "programs compact" : "programs"}>
      <div className="programs-head">
        <div>
          <h2>한성대 MD·특별과정 둘러보기</h2>
          <p className="muted small">
            제2트랙(39학점) 외에도 9학점짜리 마이크로디그리(MD), 21학점짜리 부전공 같은 과정으로 전공을 넓힐 수 있어요.
          </p>
        </div>
        <div className="opts wrap" role="group" aria-label="특별과정 분류">
          {CATS.map((c) => (
            <button key={c} type="button" className="opt-chip small" aria-pressed={cat === c} onClick={() => setCat(c)}>
              {c === "MD" ? "마이크로디그리(MD)" : c}
            </button>
          ))}
        </div>
      </div>

      {picks.length > 0 && (
        <div className="rec-courses">
          <h3>{trackName(t1)}{t2 ? ` · ${trackName(t2)}` : ""} 기준 추천 심화·실무 과목</h3>
          <p className="muted small">아직 이수하지 않은 과목 중 현장연계·캡스톤·희망 진로와 가까운 수업을 골랐어요.</p>
          <ul className="rec-grid">
            {picks.map((c) => (
              <li key={c.code} className="rec-item">
                <b>{c.name}</b>
                <span className="muted small">{c.track} · {c.credits}학점</span>
                <span className="rec-reason">{c.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="program-grid">
        {list.map((p) => (
          <article key={p.id} className="program-card">
            <div className="program-top">
              <span className={"tag " + (p.category === "MD" ? "md" : "line")}>{p.category}</span>
              <small className="muted">{p.badge}</small>
            </div>
            <h3>{p.name}</h3>
            <p>{p.summary}</p>
            <div className="program-meta">
              <span className="muted small">{p.when}</span>
              {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="link small">공식 안내</a>}
            </div>
            {!compact && active && p.system && (mine(p.system)
              ? <p className="muted small">{semName(mine(p.system)!.sem)} 스펙 쌓기에 넣었어요.</p>
              : <div><button className="btn small" aria-label={`${p.name} ${semName(sem)}에 넣기`} onClick={() => addItems([{ kind: "system", title: p.system!, credits: 0, sem }])}>{semName(sem)}에 넣기</button></div>)}
          </article>
        ))}
      </div>
      <p className="muted small">
        개설 MD 목록과 신청 기간은 학년도마다 바뀔 수 있어요. 최신 내용은{" "}
        <a href="https://www.hansung.ac.kr/bbs/cncschool/1871/226489/artclView.do" target="_blank" rel="noreferrer">C&amp;C스쿨 현장심화형 MD 공지</a>{" "}
        및 종합정보시스템에서 확인해 주세요.
      </p>
    </section>
  );
}
