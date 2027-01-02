import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { SEMS, semName, type CourseType, type Zone } from "../shared/types.ts";
import { ix } from "./store.ts";

export const ZONE_LABEL: Record<Zone, string> = { t1: "1트랙", t2: "2트랙", gen: "교양", free: "자유선택" };
export const TYPE_LABEL: Record<CourseType, string> = { 전기: "전공기초", 전필: "전공필수", 전선: "전공선택", 교필: "교양필수", 선필교: "선택필수교양", 일교: "일반교양" };

export function useRoute(): [string, URLSearchParams] {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => { setH(location.hash); scrollTo(0, 0); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const [path, q] = h.replace(/^#\/?/, "").split("?");
  return [path, new URLSearchParams(q)];
}
export const go = (p: string) => { location.hash = "/" + p; };

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className={"modal" + (wide ? " wide" : "")} aria-label={title} onClose={onClose} onMouseDown={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="modal-in">
        <header><h2>{title}</h2><button className="icon" aria-label="닫기" onClick={() => ref.current?.close()}><X /></button></header>
        {children}
      </div>
    </dialog>
  );
}
export function Menu({ label, children, className = "btn" }: { label: ReactNode; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const f = (e: Event) => { if (ref.current?.open && (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current.contains(e.target as Node))) ref.current.open = false; };
    addEventListener("pointerdown", f); addEventListener("keydown", f);
    return () => { removeEventListener("pointerdown", f); removeEventListener("keydown", f); };
  }, []);
  return <details className="menu" ref={ref}><summary className={className}>{label}</summary><div className="menu-list" onClick={() => { if (ref.current) ref.current.open = false; }}>{children}</div></details>;
}
export const SemSelect = ({ value, onChange, label, from = 0 }: { value: string; onChange: (s: string) => void; label: string; from?: number }) => (
  <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{SEMS.slice(from).map((s) => <option key={s} value={s}>{semName(s)}</option>)}</select>
);
export function TrackSelect({ value, onChange, label, empty = "트랙 고르기", not, depts = true }: { value: string; onChange: (s: string) => void; label: string; empty?: string; not?: string; depts?: boolean }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {Object.entries(ix.catalog.colleges).map(([k, name]) => (
        <optgroup key={k} label={name}>{ix.catalog.tracks.filter((t) => t.college === k && t.id !== not && (depts || t.name.endsWith("트랙"))).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
      ))}
    </select>
  );
}
/** 질문을 하나씩 물을 때 위에 두는 진행선 */
export const Rail = ({ at, total, name, onBack, onReset }: { at: number; total: number; name: string; onBack?: () => void; onReset?: () => void }) => (
  <div className="rail">
    <button className="icon" aria-label="이전 질문" disabled={!onBack} onClick={onBack}><Back /></button>
    <div className="rail-line" aria-hidden="true" style={{ "--p": at / (total - 1) } as CSSProperties}><i /><b /></div>
    <span className="rail-name" aria-live="polite">{at + 1}/{total} · {name}</span>
    {onReset && <button type="button" className="rail-reset" onClick={onReset}>처음부터</button>}
  </div>
);
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

const I = ({ d }: { d: string }) => <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
export const X = () => <I d="M5 5l10 10M15 5L5 15" />;
export const Plus = () => <I d="M10 4v12M4 10h12" />;
export const Down = () => <I d="M5.5 8l4.5 4.5L14.5 8" />;
export const Undo = () => <I d="M7 5L3.5 8.5 7 12M4 8.5h7.5a4 4 0 010 8H8" />;
export const Back = () => <I d="M16 10H4.5M9.5 4.5L4 10l5.5 5.5" />;
