const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function spring(from, to, { velocity = 0, response = 0.38, damping = 1 } = {}, update, done) {
  let stopped = false;
  let raf = 0;
  const finish = () => { update(to); done?.(); };
  if (reduced() || from === to) {
    finish();
    return { stop() {} };
  }
  const omega = (2 * Math.PI) / response;
  const k = omega * omega;
  const c = 2 * damping * omega;
  let x = from;
  let v = velocity;
  let last = performance.now();
  const step = (now) => {
    if (stopped) return;
    let dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240);
      v += (-k * (x - to) - c * v) * h;
      x += v * h;
      dt -= h;
    }
    if (Math.abs(x - to) < 0.4 && Math.abs(v) < 6) {
      finish();
      return;
    }
    update(x);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return { stop() { stopped = true; cancelAnimationFrame(raf); } };
}
