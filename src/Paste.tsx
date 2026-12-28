import { useState } from "react";
import { parsePaste, type PasteRow } from "../shared/paste.ts";
import { rules } from "../shared/plan.ts";
import { SEMS, type Item } from "../shared/types.ts";
import { draft } from "../shared/draft.ts";
import { ix, newId, setItems, setNow, track, useStore, type SavedMap } from "./store.ts";
import { Modal, SemSelect } from "./ui.tsx";

export function Paste({ map, onClose }: { map: SavedMap; onClose: () => void }) {
  const [text, setText] = useState(""), [start, setStart] = useState("1-1");
  const [rows, setRows] = useState<(PasteRow & { on: boolean })[] | null>(null), [missed, setMissed] = useState<string[]>([]);
  const { now } = useStore(), [redo, setRedo] = useState(true);
  const read = () => { const r = parsePaste(ix, text, [map.track1, map.track2], start); setRows(r.rows.map((x) => ({ ...x, on: true }))); setMissed(r.missed); };
  const edit = (k: number, p: Partial<PasteRow & { on: boolean }>) => setRows(rows!.map((r, i) => (i === k ? { ...r, ...p } : r)));
  const save = () => {
    const picked = rows!.filter((r) => r.on);
    let items = [...map.items];
    for (const r of picked) {
      const same = items.find((i) => i.code === r.code && (!i.done || i.sem === r.sem));
      const next: Item = { ...(same ?? { id: newId(), kind: "course", title: r.title, credits: r.credits, code: r.code }), sem: r.sem, done: true, grade: r.grade } as Item;
      items = same ? items.map((i) => (i.id === same.id ? next : i)) : [...items, next];
    }
    if (redo && map.track1) {
      // 성적이 들어온 마지막 학기 다음부터 다시 짠다
      const last = Math.max(...picked.map((r) => SEMS.indexOf(r.sem)));
      const from = SEMS[Math.min(7, Math.max(SEMS.indexOf(now), last + 1))];
      items = draft(ix, { track1: map.track1, track2: map.track2, career: map.career, now: from, keep: items });
      if (from !== now) setNow(from);
    }
    setItems(items, `${picked.length}과목을 이수내역에 넣었어요.`);
    track("성적 붙여넣기");
    onClose();
  };
  return (
    <Modal title="성적 붙여넣기" wide onClose={onClose}>
      {!rows ? <>
        <p>종합정보시스템의 성적 화면에서 표를 복사해 붙여 넣으세요. 과목 이름이나 코드, 성적, 학기를 찾아 한 번에 이수 처리해요. 글은 이 기기에서만 읽고 서버로 보내지 않아요.</p>
        <label className="field">복사한 성적<textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={"2025학년도 1학기\n컴퓨터프로그래밍 전기 3 A+\n사고와 표현 교필 3 B0\n2025학년도 2학기\n…"} /></label>
        <label className="field">맨 앞 학기는 언제인가요?<SemSelect label="맨 앞 학기" value={start} onChange={setStart} /></label>
        <div className="row"><button className="btn main" disabled={!text.trim()} onClick={read}>과목 찾기</button></div>
      </> : <>
        <p>{rows.length ? `${rows.length}과목을 찾았어요. 학기와 성적이 맞는지 확인하세요.` : "과목을 찾지 못했어요. 과목 이름이 들어 있는지 확인해 주세요."}</p>
        {rows.length > 0 && <div className="scroll"><table className="plain"><thead><tr><th>넣기</th><th>과목</th><th>학점</th><th>학기</th><th>성적</th></tr></thead><tbody>{rows.map((r, k) => <tr key={k}>
          <td><input type="checkbox" checked={r.on} aria-label={`${r.title} 넣기`} onChange={(e) => edit(k, { on: e.target.checked })} /></td><td>{r.title}</td><td>{r.credits}</td>
          <td><SemSelect label={`${r.title} 학기`} value={r.sem} onChange={(sem) => edit(k, { sem })} /></td>
          <td><select aria-label={`${r.title} 성적`} value={r.grade ?? ""} onChange={(e) => edit(k, { grade: e.target.value || undefined })}><option value="">미입력</option>{[...Object.keys(rules.grades), "P"].map((g) => <option key={g}>{g}</option>)}</select></td></tr>)}</tbody></table></div>}
        {missed.length > 0 && <details><summary>학교 목록에서 찾지 못한 줄 {missed.length}개</summary><ul className="missed">{missed.map((m, k) => <li key={k}>{m}</li>)}</ul><p className="muted small">‘항목 담기’의 ‘목록에 없는 과목 직접 넣기’로 추가할 수 있어요.</p></details>}
        {map.track1 && rows.length > 0 && <label className="pick"><input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} />들은 과목에 맞춰 남은 학기 초안도 다시 만들기</label>}
        <div className="row"><button className="btn main" disabled={!rows.some((r) => r.on)} onClick={save}>이수내역에 넣기</button><button className="btn" onClick={() => setRows(null)}>다시 붙여넣기</button></div>
      </>}
    </Modal>
  );
}
