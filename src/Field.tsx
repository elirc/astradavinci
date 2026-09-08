import { Children, cloneElement, isValidElement, useId } from 'react';
import type { ReactNode } from 'react';

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const labelId = useId();
  const controls = Children.map(children, child => {
    if (!isValidElement<{ 'aria-labelledby'?: string; 'aria-describedby'?: string; 'aria-label'?: string }>(child) || !['input', 'select', 'textarea'].includes(String(child.type)) || child.props['aria-label']) return child;
    return cloneElement(child, { 'aria-labelledby': labelId, 'aria-describedby': hint ? `${labelId}-hint` : undefined });
  });
  return <label className="field"><span id={labelId}>{label}</span>{controls}{hint && <small id={`${labelId}-hint`}>{hint}</small>}</label>;
}
