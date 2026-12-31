import s from './home.module.css';

const clip = (value: number) => Math.max(-1, Math.min(1, value));
const shift = (x: number, y: number) => `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;

// Only effects move. The links and their captions stay fixed, even during pointer capture.
export function startOrbitMotion(screen: HTMLElement) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  const { signal } = events;
  const layer = (key: string) => screen.querySelector<HTMLElement>('.' + s[key])!;
  const nav = layer('orbit'),
    hub = layer('hub'),
    field = layer('field'),
    backdrop = layer('backdrop'),
    dust = layer('stardust');
  const cuts = field.querySelectorAll<SVGEllipseElement>('mask ellipse');
  const bodies = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a'), (link) => ({
    link,
    caption: link.querySelector<HTMLElement>('.' + s.name)!,
    portrait: link.querySelector<HTMLElement>('.' + s.portrait)!,
    cx: 0,
    cy: 0,
  }));
  let frame = 0,
    last = 0,
    x = 0,
    y = 0,
    targetX = 0,
    targetY = 0;
  function measure() {
    const rect = nav.getBoundingClientRect(),
      mobile = innerWidth <= 640;
    const ring = field.querySelector<SVGSVGElement>('svg')!;
    const w = ring.clientWidth,
      h = rect.height;
    const left = rect.left + (rect.width - w) / 2;
    const captions = bodies.map((body) => body.caption.getBoundingClientRect());
    const links = bodies.map((body) => body.link.getBoundingClientRect());
    const reach = hub.offsetWidth / 2,
      center = hub.offsetTop;
    bodies.forEach((body, i) => {
      body.cx = ((links[i].left + links[i].width * 0.5) * 2) / innerWidth - 1;
      body.cy = ((links[i].top + links[i].height * 0.5) * 2) / innerHeight - 1;
      // Fade orbital lines where a system name would cross them.
      if (w === 0 || h === 0) return;
      const q = captions[i],
        mask = cuts[i];
      mask.setAttribute('cx', String((1000 * (q.x + q.width * 0.5 - left)) / w));
      mask.setAttribute('cy', String((1000 * (q.y + q.height * 0.57 - rect.y)) / h));
      mask.setAttribute('rx', String((1000 * q.width * 0.88) / w));
      mask.setAttribute('ry', String((1000 * q.height * 0.94) / h));
    });
    const gapX = links[1].left - (rect.x + rect.width / 2) - reach - (mobile ? 2 : 13);
    const gapY = rect.y + center - reach - captions[0].bottom - 7;
    return {
      width: rect.width,
      height: h,
      moveX: Math.max(0, Math.min(gapX, rect.width * (mobile ? 0.019 : 0.062))),
      moveUp: Math.max(0, Math.min(gapY, h * 0.06)),
      mobile,
    };
  }
  let limits = measure();
  let light = false;
  let slowFrames = 0;
  let warmup = 16;
  // Only switch down after sustained frame loss. Stay at that level for this visit
  // so the visual effects don't keep restarting when the frame rate recovers.
  function sampleFrame(elapsed: number) {
    if (light || elapsed <= 0) return;
    slowFrames = Math.max(0, slowFrames + (elapsed > 26 ? 1 : -1));
    if (slowFrames < 6) return;
    light = true;
    warmup = 0;
    screen.dataset.effects = 'light';
    backdrop.style.removeProperty('transform');
    for (const body of bodies) body.portrait.style.removeProperty('transform');
  }
  function render() {
    const { width, height, moveX, moveUp, mobile } = limits;
    // Keep the full-size artwork flat and move each depth plane as one cached layer.
    dust.style.transform = shift(x * width * 0.068, y * height * 0.075);
    field.style.transform = shift(
      x * width * (mobile ? 0.018 : 0.034),
      y * height * (mobile ? 0.026 : 0.037),
    );
    const hubShift = shift(x * moveX, y * (y < 0 ? moveUp : height * 0.057));
    hub.style.transform = `translate(-50%,-50%) ${hubShift}`;
    if (light) return;
    backdrop.style.transform = shift(x * width * 0.024, y * height * 0.022);
    // The rings, texture and icon share an axis. Never rotate the link or its label.
    const tilt = `rotate(${(x * 5.5 - y * 3).toFixed(2)}deg)`;
    for (const body of bodies) body.portrait.style.transform = tilt;
  }
  function tick(time: number) {
    const elapsed = last ? time - last : 0;
    sampleFrame(elapsed);
    if (warmup) warmup--;
    if (x !== targetX || y !== targetY) {
      const dt = Math.min(64, elapsed || 16.67);
      const amount = 1 - Math.exp(-dt / 76);
      x += (targetX - x) * amount;
      y += (targetY - y) * amount;
      if (Math.abs(targetX - x) + Math.abs(targetY - y) < 0.001) {
        x = targetX;
        y = targetY;
      }
      render();
    }
    if (warmup || x !== targetX || y !== targetY) {
      last = time;
      frame = requestAnimationFrame(tick);
    } else frame = last = 0;
  }
  function move(u: number, v: number) {
    if (reduced.matches || document.hidden) return;
    if (!frame && x === u && y === v) return;
    targetX = clip(u);
    targetY = clip(v);
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function reset() {
    cancelAnimationFrame(frame);
    frame = last = x = y = targetX = targetY = 0;
    render();
  }
  const aim = (e: PointerEvent) =>
    move((2 * e.clientX) / innerWidth - 1, (2 * e.clientY) / innerHeight - 1);
  const rest = () => move(0, 0);
  screen.addEventListener('pointermove', aim, { signal, passive: true });
  screen.addEventListener('pointerdown', aim, { signal, passive: true });
  screen.addEventListener('pointerleave', rest, { signal });
  screen.addEventListener('pointercancel', rest, { signal });
  screen.addEventListener(
    'pointerup',
    (e) => {
      if (e.pointerType !== 'mouse') rest();
    },
    { signal },
  );
  window.addEventListener('blur', rest, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) reset();
    },
    { signal },
  );
  reduced.addEventListener('change', reset, { signal });
  bodies.forEach((body) =>
    body.link.addEventListener(
      'focus',
      () => {
        if (body.link.matches(':focus-visible')) move(body.cx, body.cy);
      },
      { signal },
    ),
  );
  const observer = new ResizeObserver(() => {
    limits = measure();
    render();
  });
  // Sample idle motion briefly, then sleep until the pointer or focus changes.
  if (!reduced.matches && !document.hidden) frame = requestAnimationFrame(tick);
  observer.observe(nav);
  bodies.forEach((body) => observer.observe(body.caption));
  return () => {
    events.abort();
    observer.disconnect();
    delete screen.dataset.effects;
    cancelAnimationFrame(frame);
  };
}
