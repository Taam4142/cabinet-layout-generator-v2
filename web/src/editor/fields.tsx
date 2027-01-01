/** Rows of the right side: a label, and what people type or choose. */
import { useState, type ReactNode } from "react";
import { refusal, type NumberRule } from "../model/numberRule";
import NumberInput from "./NumberInput";
import TextInput from "./TextInput";

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="prow"><span className="plabel">{label}</span><span className="pval">{children}</span></div>;
}
export function Field({ label, value, placeholder, onChange }: { label: string; value: string; placeholder?: string; onChange: (v: string) => void }) {
  return <Row label={label}><TextInput aria-label={label} value={value} placeholder={placeholder} onCommit={onChange} /></Row>;
}
export function Num({ label, value, step = 1, lazy, title, onChange, ...rule }: NumberRule & {
  label: string; value: number | null; step?: number; lazy?: boolean; title?: string; onChange: (v: number, again: boolean) => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const use = (v: number, again: boolean) => {
    const why = refusal(v, rule);
    setRefused(why && (value === null ? why : `${why} It stays ${value}.`));
    if (!why) onChange(v, again);
  };
  return (
    <>
      <Row label={label}><NumberInput aria-label={label} title={title} step={step} lazy={lazy} value={value} onInput={() => setRefused(null)} onCommit={use} /></Row>
      {refused && <p className="refused" role="alert">{refused}</p>}
    </>
  );
}
