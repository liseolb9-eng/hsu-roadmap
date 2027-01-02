import { useMemo, useState } from "react";
import { check, rules, summarize } from "../shared/plan.ts";
import { comboSynergy } from "../shared/recommend.ts";
import { SEMS } from "../shared/types.ts";
import { ix, pairName, setCur, setRep, toast, useStore, view, type SavedMap } from "./store.ts";
import { Modal } from "./ui.tsx";

const MAX_COMPARE = 3;

/** 내가 만든 여러 로드맵을 나란히 비교하고 대표 로드맵(★)을 바로 선정하는 모달 */
export function CompareMapsModal({ onClose }: { onClose: () => void }) {
  const st = useStore();
  const ordered = useMemo(() => [...st.maps].sort((a, b) => Number(b.rep) - Number(a.rep)), [st.maps]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => ordered.slice(0, MAX_COMPARE).map((m) => m.id));

  const activeMaps = useMemo(() => {
    const valid = selectedIds.map((id) => ordered.find((m) => m.id === id)).filter((m): m is SavedMap => !!m);
    return valid.length >= 2 ? valid : ordered.slice(0, MAX_COMPARE);
  }, [ordered, selectedIds]);

  const toggle = (id: string) => {
    setSelectedIds((cur) => {
      if (cur.includes(id)) return cur.length > 2 ? cur.filter((x) => x !== id) : cur;
      return [...cur, id].slice(-MAX_COMPARE);
    });
  };

  const analyzed = useMemo(() => {
    const nowIdx = Math.max(0, SEMS.indexOf(st.now));
    const remSems = SEMS.slice(nowIdx);
    const list = activeMaps.map((raw) => {
      const full = view(st, raw);
      const s = summarize(ix, full);
      const issues = check(ix, full, st.now, s);
      const errors = issues.filter((c) => c.level === "error").length;
      const warns = issues.filter((c) => c.level === "warn").length;
      const syn = comboSynergy(ix.tracks.get(full.track1), ix.tracks.get(full.track2));
      const plannedCourses = full.items.filter((i) => i.kind === "course" && !i.done && !i.open);
      const courseKeys = new Set(plannedCourses.map((i) => i.code || i.title));
      const remCredits = remSems.map((sem) => s.sems[sem]?.credits ?? 0);
      const avgRem = remCredits.length ? (remCredits.reduce((a, b) => a + b, 0) / remCredits.length) : 0;
      const maxRem = remCredits.length ? Math.max(...remCredits) : 0;
      const extras = full.items.filter((i) => i.kind === "extra").length;
      const specs = full.items.filter((i) => i.kind === "system" || i.kind === "external").length;
      return { raw, full, s, errors, warns, syn, plannedCourses, courseKeys, avgRem, maxRem, extras, specs };
    });
    return list.map((entry) => {
      const otherKeys = new Set(list.filter((o) => o.raw.id !== entry.raw.id).flatMap((o) => [...o.courseKeys]));
      const common = [...entry.courseKeys].filter((k) => otherKeys.has(k)).length;
      const unique = entry.plannedCourses.filter((i) => !otherKeys.has(i.code || i.title));
      return { ...entry, common, unique };
    });
  }, [activeMaps, st]);

  const pickRep = (m: SavedMap) => {
    if (m.rep) return;
    void setRep(m.id).catch((e) => toast((e as Error).message));
  };

  return (
    <Modal title="내 로드맵 비교 · 대표 선정" onClose={onClose} wide>
      <p className="muted small">
        만들어 둔 여러 로드맵의 졸업요건, 남은 학기 부담, 차이 과목을 나란히 비교해 보고 마음에 드는 계획에 <b>★ 대표</b>를 표시해 두세요.
      </p>

      {ordered.length > 2 && (
        <div className="cmp-picker">
          <span className="muted small">비교할 로드맵 고르기 (2~{MAX_COMPARE}개)</span>
          <div className="chips" role="group" aria-label="비교할 로드맵 선택">
            {ordered.map((m) => {
              const on = activeMaps.some((x) => x.id === m.id);
              return (
                <button key={m.id} type="button" aria-pressed={on} onClick={() => toggle(m.id)}>
                  {m.rep ? "★ " : ""}{m.title}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="my-cmp-grid" style={{ "--cols": analyzed.length } as React.CSSProperties}>
        {analyzed.map(({ raw, full, s, errors, warns, syn, avgRem, maxRem, extras, specs, common, unique }) => {
          const totalCr = s.total.done + s.total.plan;
          const totalPt = s.points.done + s.points.plan;
          const majorCr = s.zones.t1.done + s.zones.t1.plan + s.zones.t2.done + s.zones.t2.plan;
          const genCr = s.zones.gen.done + s.zones.gen.plan;
          const freeCr = s.zones.free.done + s.zones.free.plan;
          return (
            <article key={raw.id} className={"my-cmp-card" + (raw.rep ? " is-rep" : "")}>
              <header className="my-cmp-head">
                <div>
                  <h3>{raw.title}</h3>
                  <p className="my-cmp-sub">{raw.career || "희망 진로 미지정"}</p>
                </div>
                <button
                  type="button"
                  className={"rep-star" + (raw.rep ? " on" : "")}
                  aria-pressed={raw.rep}
                  onClick={() => pickRep(raw)}
                  title={raw.rep ? "현재 대표 로드맵" : "이 로드맵을 대표로 선정"}
                >
                  {raw.rep ? "★ 대표" : "☆ 대표 선정"}
                </button>
              </header>

              <p className="my-cmp-tracks">
                <b>{pairName(raw)}</b>
                {syn && <span className={"tag combo-badge " + (syn.kind === "융합 조합" ? "fuse" : "line")}>{syn.kind}</span>}
              </p>

              <dl className="my-cmp-metrics">
                <div>
                  <dt>총 학점 (이수+계획)</dt>
                  <dd className={totalCr >= rules.total ? "good" : "bad"}>{totalCr} / {rules.total}학점</dd>
                </div>
                <div>
                  <dt>영역별 학점</dt>
                  <dd>전공 {majorCr} · 교양 {genCr} · 자유 {freeCr}</dd>
                </div>
                <div>
                  <dt>비교과 포인트</dt>
                  <dd className={totalPt >= rules.points ? "good" : ""}>{totalPt} / {rules.points}pt</dd>
                </div>
                <div>
                  <dt>졸업요건 검사</dt>
                  <dd className={errors > 0 ? "bad" : warns > 0 ? "warn" : "good"}>
                    {errors === 0 && warns === 0 ? "모든 요건 충족 ✓" : `고치기 ${errors}개 · 확인 ${warns}개`}
                  </dd>
                </div>
                <div>
                  <dt>남은 학기 부담</dt>
                  <dd className={maxRem > rules.creditsPerSem ? "bad" : ""}>
                    평균 {avgRem.toFixed(1)}학점 · 최대 {maxRem}학점
                  </dd>
                </div>
                <div>
                  <dt>비교과 · 스펙</dt>
                  <dd>비교과 {extras}건 · 스펙 쌓기 {specs}건</dd>
                </div>
              </dl>

              <div className="my-cmp-diff">
                <h4>이 로드맵만의 계획 과목 <small>{unique.length}과목 (공통 {common}과목)</small></h4>
                {unique.length > 0 ? (
                  <div className="my-cmp-tags">
                    {unique.slice(0, 8).map((c) => <span key={c.id} className="tag line">{c.title}</span>)}
                    {unique.length > 8 && <span className="muted small">외 {unique.length - 8}과목</span>}
                  </div>
                ) : (
                  <p className="muted small">비교 대상과 계획 과목이 같아요.</p>
                )}
              </div>

              {full.after.trim() && (
                <p className="my-cmp-after"><b>졸업 후 5년:</b> {full.after.trim().slice(0, 90)}{full.after.trim().length > 90 ? "…" : ""}</p>
              )}

              <footer className="my-cmp-foot">
                <button
                  type="button"
                  className={raw.rep ? "btn quiet" : "btn main"}
                  disabled={raw.rep}
                  onClick={() => pickRep(raw)}
                >
                  {raw.rep ? "★ 대표 로드맵" : "☆ 대표로 선정"}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => { setCur(raw.id); onClose(); }}
                >
                  이 로드맵 열기
                </button>
              </footer>
            </article>
          );
        })}
      </div>
    </Modal>
  );
}
