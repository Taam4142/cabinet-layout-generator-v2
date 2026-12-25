/** Did this change reach a row? One that the access rules refuse is no error for the server: it just
 *  changes nothing. So every change asks for the rows it touched (`.select()`), and they are what counts. */
export async function changed(request: PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<boolean> {
  const { data, error } = await request;
  return !error && !!data?.length;
}
