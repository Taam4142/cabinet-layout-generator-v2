/** Two questions to the server can be on their way at once, and their answers come in any order: an
 *  answer that is older than the one shown already is dropped. */
export function inOrder() {
  let asked = 0, shown = 0;
  return async <T>(question: Promise<T>, show: (answer: T) => void): Promise<void> => {
    const mine = ++asked;
    const answer = await question;
    if (mine < shown) return;
    shown = mine;
    show(answer);
  };
}
