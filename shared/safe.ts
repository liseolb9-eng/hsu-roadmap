import { draft, type DraftInput } from "./draft.ts";
import { optimize } from "./optimize.ts";
import type { Index } from "./plan.ts";
import { guard, type Rule } from "./verify.ts";
import type { Item } from "./types.ts";

/** 초안을 만들고 학기 배치를 다듬은 뒤 검증한다. 다듬은 결과가 검증을 넘지 못하면 다듬기 전 초안을, 그것도 안 되면 원래 항목을 돌려준다 */
export function safeDraft(ix: Index, d: DraftInput): { ok: boolean; items: Item[]; rules: Rule[]; blocked: string[] } {
  const before = { track1: d.track1, track2: d.track2, items: d.keep ?? [] };
  const gOpts = { skipGeneralReq: d.skipGeneralReq, skipMajorBasic: d.skipMajorBasic };
  const first = draft(ix, d), better = optimize(ix, { items: first }, d.now, { goal: "balance" });
  let last = guard(ix.catalog, before, { ...before, items: better.items }, gOpts);
  if (last.ok) return { ...last, items: better.items };
  last = guard(ix.catalog, before, { ...before, items: first }, gOpts);
  return last.ok ? { ...last, items: first } : { ...last, items: before.items };
}
