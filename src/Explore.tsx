import { useEffect, useMemo, useState } from "react";
import { draft } from "../shared/draft.ts";
import { summarize } from "../shared/plan.ts";
import type { Item } from "../shared/types.ts";
import { addItems, api, createMap, ensureSession, ix, newId, pairName, toast, track, trackName, useStore } from "./store.ts";
import { CreditBar } from "./CreditBar.tsx";
import { Mini } from "./Start.tsx";
import { ExploreTabs, Seniors } from "./Seniors.tsx";
import { Empty, TrackSelect, go, useRoute } from "./ui.tsx";

export interface CardData { id: string; title: string; career: string; track1: string; track2: string; badge: string; imports: number; demo: boolean }
interface Full extends CardData { items: Item[]; after: string }

export function Explore() {
  const [path] = useRoute();
  const id = path.split("/")[1];
  if (id === "seniors") return <Seniors />;
  return id ? <One id={decodeURIComponent(id)} /> : <List />;
}
function List() {
  const st = useStore();
  const [t, setT] = useState(""), [q, setQ] = useState(""), [badge, setBadge] = useState(""), [page, setPage] = useState(0);
  const [data, setData] = useState<{ list: CardData[]; more: boolean } | null>(null), [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    const h = setTimeout(() => api<{ list: CardData[]; more: boolean }>("GET", `/explore?track=${t}&badge=${encodeURIComponent(badge)}&q=${encodeURIComponent(q)}&page=${page}`).then((d) => { if (live) { setErr(""); setData((o) => (page && o ? { list: [...o.list, ...d.list], more: d.more } : d)); } }, (e) => live && setErr(e.message)), 200);
    return () => { live = false; clearTimeout(h); };
  }, [t, q, badge, page]);
  const mine = st.maps.find((m) => m.id === st.cur);
  const official = ix.catalog.tracks.filter((x) => x.paths.length && (!t || x.id === t)).flatMap((x) => x.paths.map((p, k) => ({ x, p, k }))).filter(({ x, p }) => !q || (x.name + p.career).includes(q.trim()));
  // 내 트랙과 같은 것을 앞으로
  const near = (id: string) => (id === mine?.track1 || id === mine?.track2 ? 0 : 1);
  official.sort((a, b) => near(a.x.id) - near(b.x.id));
  return (
    <div className="page">
      <ExploreTabs at="maps" />
      <div className="page-head"><h1>로드맵 광장</h1></div>
      <div className="filters"><input type="search" aria-label="로드맵 검색" placeholder="진로, 제목, 트랙으로 찾기" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /><TrackSelect label="트랙" value={t} empty="모든 트랙" onChange={(v) => { setT(v); setPage(0); }} /></div>
      <h2>학생과 센터가 올린 로드맵</h2>
      <div className="chips inline-chips" role="group" aria-label="종류">{["", "졸업생", "추천", "우수"].map((b) => <button key={b} aria-pressed={badge === b} onClick={() => { setBadge(b); setPage(0); }}>{b || "전체"}</button>)}</div>
      {err ? <p className="err">{err}</p> : !data ? <p className="muted">불러오는 중이에요.</p> : data.list.length ? <>
        <ul className="cards">{data.list.map((r) => <li key={r.id}><a href={`#/explore/${r.id}`}><span className="tags">{r.badge && <span className="tag">{r.badge}</span>}{r.demo && <span className="tag line">시연 데이터</span>}</span><b>{r.title}</b><span>{r.career || "진로 미정"}</span><small>{pairName(r)}</small>{r.imports > 0 && <small>{r.imports}번 가져감</small>}</a></li>)}</ul>
        {data.more && <button className="btn" onClick={() => setPage(page + 1)}>더 보기</button>}
      </> : <Empty>{badge === "졸업생" && !t && !q ? "센터가 졸업생 동의를 받아 올리면 여기에 나와요." : t || q || badge ? "조건에 맞는 로드맵이 아직 없어요." : "아직 공개된 로드맵이 없어요."} 내 로드맵의 ‘더 보기’에서 익명으로 공개할 수 있어요.</Empty>}
      {official.length > 0 && <><h2>학교 권장 모듈로 만든 로드맵</h2>
        <p className="muted">학교 교육과정 페이지에 실린 진로별 모듈 조합을 학기에 맞게 배치했어요.</p>
        <ul className="cards">{official.slice(0, t || q ? 60 : 12).map(({ x, p, k }) => <li key={x.id + k}><a href={`#/explore/official-${x.id}-${k}`}><b>{p.career}</b><span>{x.name}</span><small>{p.core.map((c) => x.modules.find((m) => m.id === c)?.name).filter(Boolean).join(", ")}</small></a></li>)}</ul>
        {!t && !q && official.length > 12 && <p className="muted">트랙을 고르면 나머지 {official.length - 12}개도 볼 수 있어요.</p>}</>}
    </div>
  );
}
function One({ id }: { id: string }) {
  const st = useStore();
  const off = /^official-(T\d+)-(\d+)$/.exec(id);
  const [r, setR] = useState<Full | null>(null), [err, setErr] = useState("");
  useEffect(() => {
    if (!off) { api<Full>("GET", `/explore/${id}`).then(setR, (e) => setErr(e.message)); return; }
    const t = ix.tracks.get(off[1]), p = t?.paths[Number(off[2])];
    if (!t || !p) return setErr("없는 로드맵이에요.");
    setR({ id, title: p.career, career: p.career, track1: t.id, track2: "", badge: "", imports: 0, demo: false, after: "", items: draft(ix, { track1: t.id, track2: "", career: p.career, now: "1-1", path1: p.career }) });
  }, [id]);
  const s = useMemo(() => (r ? summarize(ix, r) : null), [r]);
  if (err) return <div className="page"><h1>{err}</h1><a href="#/explore">목록으로 가기</a></div>;
  if (!r || !s) return <p className="page muted">불러오는 중이에요.</p>;
  const take = async () => {
    try {
      await ensureSession(st.now);
      // 이미 들은 과목과 지난 학기는 내 기록을 따르므로 새 항목 번호를 붙여 가져온다
      await createMap({ title: `${r.title} 따라가기`.slice(0, 60), career: r.career, track1: r.track1, track2: r.track2, after: r.after, items: r.items.map((i) => ({ ...i, id: newId(), done: undefined, grade: undefined })) });
      if (!off) void api("POST", `/explore/${id}/import`).catch(() => {});
      track("초안 만들기"); go(""); toast("내 로드맵으로 가져왔어요.");
    } catch (e) { toast((e as Error).message); }
  };
  const can = st.phase === "ready" && st.maps.length > 0;
  return (
    <div className="page">
      <a href="#/explore" className="back">로드맵 광장</a>
      <div className="page-head"><div><h1>{r.title}{r.badge && <span className="tag">{r.badge}</span>}{r.demo && <span className="tag line">시연 데이터</span>}</h1><p className="muted">{r.career} · {pairName(r)}</p></div><button className="btn main" onClick={() => void take()}>내 로드맵으로 가져오기</button></div>
      {off && <p className="note">학교가 권장한 모듈 조합으로 {trackName(r.track1)}을 채우고, 제2트랙은 비워 두었어요. 가져온 뒤 제2트랙을 정하세요. <a href={ix.tracks.get(r.track1)!.url} target="_blank" rel="noreferrer">학교 교육과정 보기</a></p>}
      {r.demo && <p className="note">화면 시연을 위해 만든 예시예요. 실제 학생의 로드맵이 아니에요.</p>}
      <CreditBar s={s} names={{ t1: trackName(r.track1), t2: trackName(r.track2) }} />
      <Mini items={r.items} onAdd={can ? (i) => { const { id: _i, done: _d, grade: _g, ...x } = i; addItems([x]); } : undefined} />
      {r.after && <><h2>졸업 후 5년</h2><p className="pre">{r.after}</p></>}
    </div>
  );
}
