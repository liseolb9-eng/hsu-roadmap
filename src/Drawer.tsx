import { useMemo, useState } from "react";
import type { Summary } from "../shared/plan.ts";
import { rules } from "../shared/plan.ts";
import { semName, type Item, type Kind, type Offer, type Zone } from "../shared/types.ts";
import { activities, addItems, ix, trackName, type SavedMap, type System } from "./store.ts";
import { CreditSelect, ROWS, startDrag } from "./Board.tsx";
import { SeniorTips } from "./Seniors.tsx";
import { SemSelect, TYPE_LABEL, X, ZONE_LABEL } from "./ui.tsx";

export interface AddTarget { sem: string; kind: Kind; replace?: Item; codes?: string[]; note?: string }
type Tab = "t1" | "t2" | "gen" | "all";

export function Drawer({ target, map, onSem, onClose }: { target: AddTarget; map: SavedMap; s: Summary; onSem: (s: string) => void; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>(target.kind);
  const z = target.replace?.zone;
  const [tab, setTab] = useState<Tab>(target.codes ? "all" : z === "free" ? "all" : z && z !== "t1" ? z : map.track1 ? "t1" : "all");
  const [q, setQ] = useState(""), [only, setOnly] = useState(!target.codes), [mod, setMod] = useState(""), [area, setArea] = useState(target.replace?.area ?? "");
  const have = useMemo(() => new Set(map.items.map((i) => i.code).filter(Boolean)), [map.items]);
  const tr = tab === "t1" ? ix.tracks.get(map.track1) : tab === "t2" ? ix.tracks.get(map.track2) : undefined;
  const list = useMemo(() => {
    let l: (Offer & { from: string })[];
    if (target.codes) l = target.codes.map((c) => ({ ...(ix.offer(map.track1, c) ?? ix.offer(map.track2, c) ?? ix.general.get(c)!), from: "" }));
    else if (tr) l = tr.courses.map((o) => ({ ...o, from: "" }));
    else if (tab === "gen") l = ix.catalog.general.filter((o) => !area || o.area === area).map((o) => ({ ...o, from: "" }));
    else { const m = new Map<string, Offer & { from: string }>(); for (const t of ix.catalog.tracks) for (const o of t.courses) if (!m.has(o.code)) m.set(o.code, { ...o, slots: ix.slots(o.code), from: t.name }); for (const o of ix.catalog.general) m.set(o.code, { ...o, from: "교양" }); l = [...m.values()]; }
    const word = q.replace(/\s/g, "").toLowerCase();
    if (word) l = l.filter((o) => (ix.course(o.code).name + o.code + o.from).replace(/\s/g, "").toLowerCase().includes(word));
    if (only) l = l.filter((o) => ix.isOpen(o.code, target.sem));
    if (mod && tr) { const c = tr.modules.find((m) => m.id === mod)?.courses ?? []; l = l.filter((o) => c.includes(o.code)); }
    // 지금 학기의 학년에 권장되는 과목을 위로
    const near = (o: Offer) => Math.min(...o.slots.map((x) => Math.abs(Number(x[0]) - Number(target.sem[0]))));
    return l.sort((a, b) => near(a) - near(b)).slice(0, 80);
  }, [tab, q, only, mod, area, target.sem, target.codes, map.track1, map.track2]);
  const put = (i: Omit<Item, "id" | "sem">) => { addItems([{ ...i, sem: target.sem }], target.replace?.id); if (target.replace) onClose(); };
  const tabs: [Tab, string][] = [...(map.track1 ? [["t1", trackName(map.track1)] as [Tab, string]] : []), ...(map.track2 ? [["t2", trackName(map.track2)] as [Tab, string]] : []), ["gen", "교양"], ["all", "전체 과목"]];
  return (
    <aside className="drawer" aria-label="항목 담기">
      <header><h2>{target.replace ? "과목 고르기" : "항목 담기"}</h2><button className="icon" onClick={onClose} aria-label="닫기"><X /></button></header>
      <div className="drawer-sem"><SemSelect label="담을 학기" value={target.sem} onChange={onSem} /><span>에 담아요. 끌어서 보드에 놓아도 돼요.</span></div>
      {!target.replace && !target.codes && <div className="chips" role="group" aria-label="종류">{ROWS.map(([k, n]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{n}</button>)}</div>}
      {/* 전공 자리를 고르거나 검사에서 온 과목 목록을 볼 때는 교양을 권하지 않는다 */}
      {!target.codes && z !== "t1" && z !== "t2" && <SeniorTips map={map} sem={target.sem} kind={kind} replace={target.replace} onAdded={() => { if (target.replace) onClose(); }} />}
      {kind === "course" ? <>
        {target.note ? <p className="note">{target.note}</p> : <div className="tabs" role="group" aria-label="과목 묶음">{tabs.map(([k, n]) => <button key={k} aria-pressed={tab === k} onClick={() => { setTab(k); setMod(""); }}>{n}</button>)}</div>}
        <input type="search" aria-label="과목 검색" placeholder="과목 이름이나 코드로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="pick"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />{target.sem[2]}학기에 열리는 과목만 보기</label>
        {tr && tr.modules.length > 0 && <select aria-label="모듈" value={mod} onChange={(e) => setMod(e.target.value)}><option value="">모든 모듈</option>{tr.modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}
        {tab === "gen" && <div className="chips" role="group" aria-label="선택필수교양 영역">{["", ...rules.areas].map((a) => <button key={a} aria-pressed={area === a} onClick={() => setArea(a)}>{a || "전체 영역"}</button>)}</div>}
        {tr?.source === "timetable" && <p className="note">{tr.name}은 학교 홈페이지에 과목표가 없어 최근에 실제로 열린 과목으로 채웠어요.</p>}
        {tr?.source === "none" && <p className="note">{tr.name} 과목표가 학교 홈페이지에 아직 없어요. 아래에서 과목을 직접 넣어 주세요.</p>}
        <ul className="course-list">{list.map((o) => {
          const c = ix.course(o.code), mine = have.has(o.code);
          const base = { kind: "course" as const, title: c.name, credits: c.credits, code: o.code };
          return <li key={o.code} draggable={!mine} onDragStart={(e) => startDrag(e, { add: base })} className={mine ? "mine" : ""}>
            <div><b>{c.name}</b><small>{TYPE_LABEL[o.type]} · {c.credits}학점 · {o.slots.map((x) => (x.length ? semName(x).replace("학년 ", "-").replace("학기", "") : "")).join(", ")}{o.area ? ` · ${o.area}` : ""}{o.from ? ` · ${o.from}` : ""}{ix.unseen(o.code) && " · 최근 2년 개설 기록 없음"}</small></div>
            {mine ? <span className="muted small">담음</span> : <button className="btn small" onClick={() => put(base)} aria-label={`${c.name} 담기`}>담기</button>}
          </li>;
        })}{!list.length && <li className="none">맞는 과목이 없어요. 검색어를 줄이거나 ‘열리는 과목만 보기’를 꺼 보세요.</li>}</ul>
        <Custom onAdd={(title, credits, zone) => put({ kind: "course", title, credits, zone })} hasT2={!!map.track2} />
      </> : <Acts key={kind} kind={kind} onAdd={put} />}
    </aside>
  );
}
function Custom({ onAdd, hasT2 }: { onAdd: (t: string, c: number, z: Zone) => void; hasT2: boolean }) {
  const [t, setT] = useState(""), [c, setC] = useState(3), [z, setZ] = useState<Zone>("free");
  return (
    <details className="custom"><summary>목록에 없는 과목 직접 넣기</summary>
      <form onSubmit={(e) => { e.preventDefault(); onAdd(t.trim(), c, z); setT(""); }}>
        <label className="field">과목 이름<input value={t} maxLength={80} onChange={(e) => setT(e.target.value)} /></label>
        <div className="two"><label className="field">학점<input type="number" min={0.5} max={21} step={0.5} value={c} onChange={(e) => setC(Number(e.target.value))} /></label>
          <label className="field">인정 영역<select value={z} onChange={(e) => setZ(e.target.value as Zone)}>{(["t1", "t2", "gen", "free"] as Zone[]).filter((x) => x !== "t2" || hasT2).map((x) => <option key={x} value={x}>{ZONE_LABEL[x]}</option>)}</select></label></div>
        <button className="btn" disabled={!t.trim() || !(c > 0)}>담기</button>
      </form>
    </details>
  );
}
function Acts({ kind, onAdd }: { kind: Exclude<Kind, "course">; onAdd: (i: Omit<Item, "id" | "sem">) => void }) {
  const [t, setT] = useState(""), [p, setP] = useState(""), [area, setArea] = useState("");
  const base = kind === "extra" ? activities.extras.map((e) => ({ name: e.name, note: (e.area === "공통" ? "학교 공통" : e.area + " 영역") + (e.points ? "" : " · 포인트는 공지에서 확인"), points: e.points, area: e.area })) : activities.external.map((name) => ({ name, note: "", points: undefined, area: "" }));
  const list = base.filter((x) => (!t || x.name.replace(/\s/g, "").includes(t.replace(/\s/g, ""))) && (!area || x.area === area));
  const word = t.replace(/\s/g, ""), systems = activities.systems.filter((x) => !word || (x.name + x.good).replace(/\s/g, "").includes(word));
  return <>
    {kind === "system" && <p className="sys-lead">수업을 듣는 것 말고도 학점을 받거나, 전공을 넓히거나, 쉬어 갈 수 있게 학교가 마련한 제도예요. 대부분 학교에 신청해서 써요.</p>}
    <form className="act-form" onSubmit={(e) => { e.preventDefault(); if (t.trim()) onAdd({ kind, title: t.trim(), credits: 0, points: Number(p) || undefined }); setT(""); setP(""); }}>
      <input aria-label="활동 이름" value={t} maxLength={80} onChange={(e) => setT(e.target.value)} placeholder="이름으로 찾거나 직접 쓰기" />
      {kind === "extra" && <input aria-label="포인트" type="number" min={0} max={300} value={p} onChange={(e) => setP(e.target.value)} placeholder="pt" className="pt-in" />}
      <button className="btn" disabled={!t.trim()}>직접 담기</button>
    </form>
    {kind === "extra" && <div className="chips" role="group" aria-label="비교과 영역">{["", "창의", "포용", "글로벌", "전공", "공통"].map((a) => <button key={a} aria-pressed={area === a} onClick={() => setArea(a)}>{a || "전체"}</button>)}</div>}
    {kind === "system" ? activities.systemGroups.map((g) => { const l = systems.filter((x) => x.group === g.id); return l.length > 0 && <section key={g.id} className="sys-group"><h3>{g.name}</h3><p>{g.good}</p><ul className="course-list">{l.map((x) => <SystemRow key={x.name} x={x} onAdd={onAdd} />)}</ul></section>; })
      : <ul className="course-list">{list.map((x) => { const add = { kind, title: x.name, credits: 0, points: x.points }; return <li key={x.name} draggable onDragStart={(e) => startDrag(e, { add })}><div><b>{x.name}</b><small>{x.points ? `${x.points}pt · ` : ""}{x.note}</small></div><button className="btn small" aria-label={`${x.name} 담기`} onClick={() => onAdd(add)}>담기</button></li>; })}</ul>}
  </>;
}
function SystemRow({ x, onAdd }: { x: System; onAdd: (i: Omit<Item, "id" | "sem">) => void }) {
  const [n, setN] = useState(0), add = { kind: "system" as const, title: x.name, credits: n };
  return <li draggable onDragStart={(e) => startDrag(e, { add })}>
    <div><b>{x.name}</b><p>{x.good}</p><small>{x.note}</small>{x.credits && <label className="inline">받을 학점 <CreditSelect name={x.name} range={x.credits} value={n} onChange={setN} /></label>}</div>
    <button className="btn small" aria-label={`${x.name} 담기`} onClick={() => onAdd(add)}>담기</button></li>;
}
