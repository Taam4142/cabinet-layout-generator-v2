/** Every row of a list. One answer of the server has at most 1,000 and doesn't say that there are more, so each request
 *  asks for the count too. The order must have no ties, or a page could repeat a row and miss another. null = no answer. */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; count: number | null; error: unknown }>,
): Promise<T[] | null> {
  const rows: T[] = [];
  for (;;) {
    const { data, count, error } = await page(rows.length, rows.length + 999);
    if (error || !data) return null;
    rows.push(...(data as T[]));
    if (!data.length || rows.length >= (count ?? 0)) return rows;
  }
}
