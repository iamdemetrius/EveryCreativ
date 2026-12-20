// Works out the current price step from the number of spots sold. Shared by the page (copied inline) and tests.
// steps: [{ price, spots }, ...]; the last step has no "spots" (unlimited, the final price).
export function tierFor(steps, sold) {
  let before = 0;
  const out = steps.map((s) => ({ ...s }));
  let now = out.length - 1;
  for (let i = 0; i < out.length; i++) {
    const size = out[i].spots;
    if (size == null || sold < before + size) { now = i; break; }
    before += size;
  }
  out.forEach((s, i) => { s.state = i < now ? 'gone' : i === now ? 'now' : 'later'; });
  const cur = out[now];
  const left = cur.spots == null ? null : before + cur.spots - sold;
  return { steps: out, now, price: cur.price, left, checkoutUrl: cur.checkoutUrl || null };
}
