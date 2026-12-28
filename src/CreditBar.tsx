import type { Summary } from "../shared/plan.ts";
import type { Zone } from "../shared/types.ts";
import { ZONE_LABEL } from "./ui.tsx";

const pct = (n: number, of: number) => `${of ? Math.min(100, (n / of) * 100) : 0}%`;
/** 졸업 130학점을 영역 크기대로 나눈 막대. 진한 색은 이수, 옅은 색은 계획, 빈 곳은 아직 비어 있는 학점 */
export function CreditBar({ s, names }: { s: Summary; names?: Partial<Record<Zone, string>> }) {
  const zones = (["t1", "t2", "gen", "free"] as Zone[]).filter((z) => s.zones[z].need > 0);
  const label = (z: Zone) => names?.[z] || (z === "t1" && s.deep ? "전공" : ZONE_LABEL[z]);
  return (
    <section className="credit" aria-label="졸업요건 현황">
      <div className="credit-head">
        <p className="hero"><b>{s.total.done}</b><span>/ {s.total.need}학점 이수</span></p>
        <p className="muted">계획까지 더하면 {Math.min(s.total.done + s.total.plan, 999)}학점{s.gpa !== null && <> · 평점 {s.gpa.toFixed(2)}</>}</p>
        <ul className="legend"><li><i className="k done" />이수</li><li><i className="k plan" />계획</li><li><i className="k none" />남음</li></ul>
      </div>
      <div className="bar">
        {zones.map((z) => {
          const b = s.zones[z], left = Math.max(0, b.need - b.done - b.plan);
          const parts = Object.entries(b.parts).map(([k, v]) => `${k} ${v!.done + v!.plan}/${v!.need}`).join(" · ");
          return (
            <div key={z} className={"seg z-" + z} style={{ flexGrow: b.need }} tabIndex={0}>
              <div className="track"><i className="done" style={{ width: pct(b.done, b.need) }} /><i className="plan" style={{ width: pct(Math.min(b.plan, b.need - b.done), b.need) }} /></div>
              <div className="seg-label"><span className="dot" /><span className="seg-name">{label(z)}</span><b>{b.done}<small>/{b.need}</small></b></div>
              <div className="tip" role="tooltip"><b>{label(z)}</b><span>이수 {b.done} · 계획 {b.plan} · 남음 {left}</span>{parts && <span>{parts}</span>}</div>
            </div>
          );
        })}
      </div>
      <div className="points">
        <span className="points-name">비교과</span>
        <div className="track"><i className="done" style={{ width: pct(s.points.done, s.points.need) }} /><i className="plan" style={{ width: pct(Math.min(s.points.plan, s.points.need - s.points.done), s.points.need) }} /></div>
        <b>{s.points.done}<small>/{s.points.need}pt</small></b>
      </div>
    </section>
  );
}
