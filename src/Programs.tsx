import { useState } from "react";
import { activities } from "./store.ts";

const CATS = ["전체", "MD", "학사제도", "전공확장", "진학·실습"] as const;

export function Programs({ compact = false }: { compact?: boolean }) {
  const [cat, setCat] = useState<(typeof CATS)[number]>(compact ? "MD" : "전체");
  const all = activities.programs ?? [];
  const list = cat === "전체" ? all : all.filter((p) => p.category === cat);
  return (
    <section className={compact ? "programs compact" : "programs"}>
      <div className="programs-head">
        <div>
          <h2>한성대 MD·특별과정 둘러보기</h2>
          <p className="muted small">
            제2트랙(39학점) 외에도 9학점짜리 마이크로디그리(MD), 내가그린학기, 진로탐색학점제 같은 유연한 과정이 있어요.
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
          </article>
        ))}
      </div>
      <p className="muted small">
        개설 MD 목록과 신청 기간은 학년도마다 바뀔 수 있어요. 최신 내용은 학교 공지사항과 종합정보시스템에서 확인해 주세요.
      </p>
    </section>
  );
}
