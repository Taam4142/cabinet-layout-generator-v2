/** Which numbers a field takes. Anything else is refused with a reason, never changed into something else. */
export interface NumberRule {
  /** at least this */
  min?: number;
  /** at most this */
  max?: number;
  /** more than this */
  above?: number;
  whole?: boolean;
}

/** Why this number can't be used, in words for the user; null = it can. */
export function refusal(v: number, { min, max, above, whole }: NumberRule): string | null {
  if (above !== undefined && v <= above) return `This must be more than ${above}.`;
  if (min !== undefined && v < min) return `This must be ${min} or more.`;
  if (max !== undefined && v > max) return `This must be ${max} or less.`;
  if (whole && !Number.isInteger(v)) return "This must be a whole number.";
  return null;
}
