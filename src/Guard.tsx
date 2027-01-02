import { verify, type Rule } from "../shared/verify.ts";
import { ix, type SavedMap } from "./store.ts";
import { Modal } from "./ui.tsx";

export function Rules({ list }: { list: Rule[] }) {
  const rows = (st: Rule["status"]) => list.filter((r) => r.status === st).map((r) => (
    <li key={r.id}><b>{r.name}</b><span>{r.detail}</span>{r.source?.[1] && <a href={r.source[1]} target="_blank" rel="noreferrer">{r.source[0]}</a>}</li>));
  const bad = rows("fail"), ask = rows("ask"), good = rows("pass");
  return (
    <div className="rules">
      {bad.length > 0 && <><h3 className="bad">맞지 않는 것 {bad.length}개</h3><ul>{bad}</ul></>}
      {ask.length > 0 && <><h3>직접 확인할 것 {ask.length}개</h3><ul>{ask}</ul></>}
      {good.length > 0 && <><h3 className="good">자동 검사 통과 {good.length}개</h3><ul>{good}</ul></>}
    </div>
  );
}
/** 한 줄 요약을 누르면 검사 항목과 규정 출처가 펼쳐진다 */
export function RulesBox({ list }: { list: Rule[] }) {
  const n = (st: Rule["status"]) => list.filter((r) => r.status === st).length;
  return <details className={"rules-box" + (n("fail") ? " has-bad" : "")}><summary>자동 검사 {n("pass")}개 통과{n("fail") > 0 && ` · 맞지 않는 것 ${n("fail")}개`}{n("ask") > 0 && ` · 직접 확인할 것 ${n("ask")}개`}</summary><Rules list={list} /></details>;
}
export function Verify({ map, onClose }: { map: SavedMap; onClose: () => void }) {
  return (
    <Modal title="검사 결과와 근거" onClose={onClose} wide>
      <p>화면의 ‘확인할 것’과 따로, 학교 교육과정과 학사 규정만 보고 처음부터 다시 계산한 결과예요. 앱이 확인할 수 없는 것은 통과로 표시하지 않아요.</p>
      <Rules list={verify(ix.catalog, map)} />
    </Modal>
  );
}
