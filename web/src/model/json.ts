/** Checks for what comes out of a file or a database: it can be anything. */
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** An object with a number in each of these fields. */
export const hasNumbers = (v: unknown, fields: readonly string[]): boolean => isObject(v) && fields.every((f) => Number.isFinite(v[f]));
