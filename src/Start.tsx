import { useMemo, useState } from "react";
import { isDept, summarize } from "../shared/plan.ts";
import type { Item } from "../shared/types.ts";
import { createMap, ensureSession, ix, setNow, toast, track, trackName, useStore } from "./store.ts";
import { CreditBar } from "./CreditBar.tsx";
import { RulesBox } from "./Guard.tsx";
import { safeDraft } from "../shared/safe.ts";
import { SemSelect, TrackSelect, go, useRoute } from "./ui.tsx";

export function PathPick({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const t = ix.tracks.get(id);
  if (!t?.paths.length) return null;
  return (
    <fieldset className="paths"><legend>{t.name}에서 목표로 하는 진로</legend>
      {t.paths.map((p) => <label key={p.career} className="pick"><input type="radio" name={"p" + id} checked={value === p.career} onChange={() => onChange(p.career)} />{p.career}</label>)}
    </fieldset>
  );
}

export function Start() {
  const s = useStore();
  const first = !s.maps.length;
  const [career, setCareer] = useState(""), [now, setNowSem] = useState(s.now);
  const [, q] = useRoute();
  const [t1, setT1] = useState(q.get("a") ?? ""), [t2, setT2] = useState(q.get("b") ?? "");
  const [p1, setP1] = useState(""), [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const input = { track1: t1, track2: t2, career, now, path1: p1, path2: p2 };
  // 지난 학기 기록이 없으면 1학년부터 권장 과목으로 채워 두고, 성적을 넣은 뒤 다시 맞춘다
  const guess = now !== "1-1" && !s.record.some((i) => i.kind === "course");
  const made = useMemo(() => (t1 ? safeDraft(ix, { ...input, now: guess ? "1-1" : now, keep: s.record }) : null), [t1, t2, career, now, p1, p2, s.record]);
  const items: Item[] = made?.items ?? [];
  const sum = useMemo(() => summarize(ix, { track1: t1, track2: t2, items }), [items]);
  const make = async (blank: boolean) => {
    setBusy(true);
    try {
      await ensureSession(now);
      if (now !== s.now) setNow(now);
      await createMap({ title: career || trackName(t1) || "내 로드맵", career, track1: t1, track2: t2, items: blank ? [] : items });
      if (!blank) track("초안 만들기");
      go("");
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="page start">
      <div className="start-form">
        <h1>{first ? "진로와 트랙을 고르면 4년 계획 초안이 나와요" : "새 로드맵 만들기"}</h1>
        <p className="lead">한성대 교육과정에서 실제로 열리는 학기에 맞춰 졸업 130학점을 채워 둡니다. 만든 뒤에는 끌어서 옮기고 바꾸면 돼요.</p>
        <label className="field">희망 진로<input value={career} maxLength={60} onChange={(e) => setCareer(e.target.value)} placeholder="예: 데이터 분석가 (아직 없으면 비워 두세요)" /></label>
        <label className="field">지금 학기<SemSelect label="지금 학기" value={now} onChange={setNowSem} /></label>
        <div className="two">
          <label className="field">제1트랙<TrackSelect label="제1트랙" value={t1} onChange={(v) => { setT1(v); setP1(""); if (v === t2) setT2(""); }} /></label>
          <label className="field">제2트랙<TrackSelect label="제2트랙" value={t2} not={t1} empty={isDept(ix.tracks.get(t1)) ? "없음 (심화전공 78학점)" : "아직 못 정했어요"} onChange={(v) => { setT2(v); setP2(""); }} /></label>
        </div>
        {!t1 && <p className="muted">트랙을 못 정했다면 <a href="#/tracks">트랙 찾기</a>에서 관심사로 먼저 골라 보세요.</p>}
        <PathPick id={t1} value={p1} onChange={setP1} />
        <PathPick id={t2} value={p2} onChange={setP2} />
        <div className="row">
          <button className="btn main big" disabled={!made?.ok || busy} onClick={() => void make(false)}>이 초안으로 시작하기</button>
          <button className="btn big" disabled={busy} onClick={() => void make(true)}>빈 로드맵으로 시작하기</button>
        </div>
        {first && <p className="muted small">이름과 학번을 받지 않아요. 로그인 없이 바로 시작하고, 나중에 이어하기 코드로 다시 열 수 있어요.</p>}
      </div>
      <div className="start-view" aria-live="polite">
        {t1 ? <>
          <CreditBar s={sum} names={{ t1: trackName(t1), t2: trackName(t2) || "2트랙 미정" }} />
          {guess && <p className="note">지난 학기는 권장 과목으로 채워 두었어요. 시작한 뒤 ‘성적 붙여넣기’로 실제 들은 과목을 넣으면 남은 학기를 다시 맞춰 드려요.</p>}
          {made && !made.ok && <p className="note">초안이 자동 검사를 통과하지 못해 보여 주지 않았어요({made.blocked.join(", ")}). 빈 로드맵으로 시작해 과목을 직접 담아 주세요.</p>}
          {made?.ok && <RulesBox list={made.rules} />}
          <Mini items={items} />
        </> : <div className="ghost"><CreditBar s={sum} /><p>트랙을 고르면 여기에 학기별 초안이 바로 나타나요.</p></div>}
      </div>
    </div>
  );
}
export function Mini({ items, onAdd }: { items: Item[]; onAdd?: (i: Item) => void }) {
  return (
    <div className="mini">
      {[1, 2, 3, 4].map((y) => [1, 2].map((t) => {
        const sem = `${y}-${t}`, list = items.filter((i) => i.sem === sem);
        return (
          <section key={sem}><h3>{y}학년 {t}학기 <small>{list.reduce((a, i) => a + i.credits, 0)}학점</small></h3>
            <ul>{list.map((i) => <li key={i.id} className={(i.open ? "open " : "") + "k-" + i.kind}>{i.title}{onAdd && !i.open && <button className="link" onClick={() => onAdd(i)} aria-label={`${i.title} 내 로드맵에 담기`}>담기</button>}</li>)}</ul>
          </section>
        );
      }))}
    </div>
  );
}
