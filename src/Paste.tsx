import { useState } from "react";
import { mergePaste, parsePaste, type PasteRow } from "../shared/paste.ts";
import { rules } from "../shared/plan.ts";
import { SEMS } from "../shared/types.ts";
import { draft } from "../shared/draft.ts";
import { ix, newId, patchMap, setItems, setNow, track, useStore, type SavedMap } from "./store.ts";
import { GradePdf } from "./GradePdf.tsx";
import { Modal, SemSelect } from "./ui.tsx";

export function Paste({ map, onClose }: { map: SavedMap; onClose: () => void }) {
  const [text, setText] = useState(""), [start, setStart] = useState("1-1");
  const [rows, setRows] = useState<(PasteRow & { on: boolean })[] | null>(null), [missed, setMissed] = useState<string[]>([]);
  const { now } = useStore(), [redo, setRedo] = useState(true), [old, setOld] = useState(false), [skipOld, setSkipOld] = useState(false);
  const read = (src = text) => { const r = parsePaste(ix, src, [map.track1, map.track2], start); setRows(r.rows.map((x) => ({ ...x, on: true }))); setMissed(r.missed); setOld(r.oldGeneral && map.goals?.skipGeneralReq !== "1"); setSkipOld(false); };
  const edit = (k: number, p: Partial<PasteRow & { on: boolean }>) => setRows(rows!.map((r, i) => (i === k ? { ...r, ...p } : r)));
  const save = () => {
    const picked = rows!.filter((r) => r.on);
    let items = mergePaste(map.items, picked, newId);
    const skipGeneral = map.goals?.skipGeneralReq === "1" || (old && skipOld);
    if (redo && map.track1) {
      // 성적이 들어온 마지막 학기 다음부터 다시 짠다
      const last = Math.max(...picked.map((r) => SEMS.indexOf(r.sem)));
      const from = SEMS[Math.min(7, Math.max(SEMS.indexOf(now), last + 1))];
      items = draft(ix, { track1: map.track1, track2: map.track2, career: map.career, now: from, keep: items, skipGeneralReq: skipGeneral, skipMajorBasic: map.goals?.skipMajorBasic === "1" });
      if (from !== now) setNow(from);
    }
    if (redo && map.track1 && old && skipOld) patchMap({ goals: { ...map.goals, skipGeneralReq: "1" } }, map.id);
    setItems(items, `${picked.length}과목을 이수내역에 넣었어요.`);
    track("성적 붙여넣기");
    onClose();
  };
  return (
    <Modal title="성적표 올리기" wide onClose={onClose}>
      {!rows ? <>
        <label className="field">성적표의 첫 학기는 언제인가요? (편입했으면 바꿔 주세요)<SemSelect label="성적표의 첫 학기" value={start} onChange={setStart} /></label>
        <GradePdf onText={read} />
        <details>
          <summary>PDF로 저장할 수 없으면 복사해서 붙여 넣기</summary>
          <label className="field">복사한 성적<textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={"2025 학년도 1 학기\n구분\t교과명\t학점\t성적\n전필\t인공지능 수학\t3\tA+"} /></label>
          <div className="row"><button className="btn" disabled={!text.trim()} onClick={() => read()}>과목 찾기</button></div>
        </details>
      </> : <>
        <p>{rows.length ? `${rows.length}과목을 찾았어요. 학기와 성적이 맞는지 확인하세요.` : "과목을 찾지 못했어요. ‘성적조회(누적)’ 화면이 맞는지 확인해 주세요."}</p>
        {rows.length > 0 && <div className="scroll"><table className="plain"><thead><tr><th>넣기</th><th>과목</th><th>학점</th><th>학기</th><th>성적</th></tr></thead><tbody>{rows.map((r, k) => <tr key={k}>
          <td><input type="checkbox" checked={r.on} aria-label={`${r.title} 넣기`} onChange={(e) => edit(k, { on: e.target.checked })} /></td><td>{r.title}{r.category && <span className="muted small"> · {r.category}</span>}</td><td>{r.credits}</td>
          <td><SemSelect label={`${r.title} 학기`} value={r.sem} onChange={(sem) => edit(k, { sem })} /></td>
          <td><select aria-label={`${r.title} 성적`} value={r.grade ?? ""} onChange={(e) => edit(k, { grade: e.target.value || undefined })}><option value="">미입력</option>{[...Object.keys(rules.grades), "P"].map((g) => <option key={g}>{g}</option>)}</select></td></tr>)}</tbody></table></div>}
        {missed.length > 0 && <details><summary>학교 목록에서 찾지 못한 줄 {missed.length}개</summary><ul className="missed">{missed.map((m, k) => <li key={k}>{m}</li>)}</ul><p className="muted small">‘항목 담기’의 ‘목록에 없는 과목 직접 넣기’로 추가할 수 있어요.</p></details>}
        {map.track1 && rows.length > 0 && <label className="pick"><input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} />들은 과목에 맞춰 남은 학기 초안도 다시 만들기</label>}
        {map.track1 && old && redo && <div className="note"><p>예전 교양필수를 들은 기록이 있어요. 입학한 해의 교양필수를 다 들었다면 체크하세요. 새 교양필수(한성 이마기난스 등)를 또 담지 않아요.</p><label className="pick"><input type="checkbox" checked={skipOld} onChange={(e) => setSkipOld(e.target.checked)} />교양필수는 예전 교육과정으로 끝냈어요</label></div>}
        <div className="row"><button className="btn main" disabled={!rows.some((r) => r.on)} onClick={save}>이수내역에 넣기</button><button className="btn" onClick={() => setRows(null)}>다시 올리기</button></div>
      </>}
    </Modal>
  );
}
