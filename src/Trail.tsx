import bugi from "./brand/bugiside.webp";
import { SEMS, semName } from "../shared/types.ts";

/** 8학기를 낙산 성곽길처럼 올라가는 길로 그린다. 상상부기가 지금 학기에 서 있다 */
const SPOTS = [[44, 338], [128, 306], [216, 322], [304, 268], [392, 232], [474, 248], [546, 182], [592, 104]];
const curve = (pts: number[][]) => pts.map(([x, y], i) => { if (!i) return `M${x} ${y}`; const [a, b] = pts[i - 1], h = (x - a) / 2; return `C${a + h} ${b} ${x - h} ${y} ${x} ${y}`; }).join("");
const at = ([x, y]: number[]) => ({ left: `${x / 6.4}%`, top: `${y / 4}%` });

export function Trail({ now, goal }: { now: string; goal: string }) {
  const n = Math.max(0, SEMS.indexOf(now)), all = curve(SPOTS);
  return (
    <div className="trail" role="img" aria-label={`지금은 ${semName(SEMS[n])}, 목표는 ${goal}`}>
      <svg viewBox="0 0 640 400" aria-hidden="true">
        <path className="trail-hill" d={`M-1400 372C-700 340 -300 392 ${all.slice(1)}C660 40 760 70 1300 20V440H-1400Z`} />
        <path className="trail-way" d={all} /><path className="trail-walked" d={curve(SPOTS.slice(0, n + 1))} />
      </svg>
      {SPOTS.map((p, i) => <span key={SEMS[i]} className={"trail-spot" + (i <= n ? " gone" : "")} style={at(p)}><i />{SEMS[i]}</span>)}
      <img className="trail-bugi" src={bugi} alt="" style={at([Math.max(66, SPOTS[n][0]), SPOTS[n][1]])} />
      <span className="trail-goal">{goal}</span>
    </div>
  );
}
