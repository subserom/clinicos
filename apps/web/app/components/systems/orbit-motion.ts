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
    sky = layer('sky'),
    stars = layer('stars'),
    dust = layer('stardust'),
    pool = layer('lightpool');
  const logo = hub.querySelector<SVGSVGElement>('.os-icon')!;
  const cuts = field.querySelectorAll<SVGEllipseElement>('mask ellipse');
  const bodies = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a'), (link) => ({
    link,
    caption: link.querySelector<HTMLElement>('.' + s.name)!,
    glass: link.querySelector<HTMLElement>('.' + s.specular)!,
    cover: link.querySelector<HTMLElement>('.' + s.cover)!,
    icon: link.querySelector<SVGSVGElement>('.' + s.badge + ' svg')!,
    texture: link.querySelector<HTMLElement>('.' + s.strata)!,
    rings: link.querySelectorAll<HTMLElement>('.' + s.equator),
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
      unit: links[0].width,
      tilt: mobile ? 4.2 : 9.4,
      moveX: Math.max(0, Math.min(gapX, rect.width * (mobile ? 0.019 : 0.062))),
      moveUp: Math.max(0, Math.min(gapY, h * 0.06)),
      mobile,
    };
  }
  let limits = measure();
  function render() {
    const { width, height, unit, tilt, moveX, moveUp, mobile } = limits;
    sky.style.transform = shift(x * width * 0.018, y * height * 0.017);
    stars.style.transform = shift(x * width * 0.043, y * height * 0.037);
    dust.style.transform = shift(x * width * 0.068, y * height * 0.075);
    pool.style.transform = shift(x * width * 0.31, y * height * 0.37);
    const orbitShift = shift(
      x * width * (mobile ? 0.018 : 0.034),
      y * height * (mobile ? 0.026 : 0.037),
    );
    field.style.transform = `${orbitShift} perspective(${Math.max(width * 1.5, 980)}px) rotateX(${-y * tilt}deg) rotateY(${x * tilt}deg) rotateZ(${(x - y) * 1.25}deg)`;
    const hubShift = shift(x * moveX, y * (y < 0 ? moveUp : height * 0.057));
    hub.style.transform = `translate(-50%,-50%) ${hubShift} perspective(760px) rotateX(${-y * tilt * 1.12}deg) rotateY(${x * tilt * 1.32}deg)`;
    logo.style.transform = 'translateY(-24%) ' + shift(x * unit * 0.042, y * unit * 0.039);
    const ringTilt = `translate(-50%,-50%) rotate(calc(var(--angle) + ${(x * 7.5 - y * 4).toFixed(2)}deg)) scaleY(${(1 + y * 0.19).toFixed(3)})`;
    for (const body of bodies) {
      const u = clip((x - body.cx * 0.72) * 1.06),
        v = clip((y - body.cy * 0.7) * 1.06);
      body.cover.style.transform = shift(u * unit * 0.034, v * unit * 0.033);
      body.glass.style.transform = shift(u * unit * 0.335, v * unit * 0.29);
      body.icon.style.transform =
        shift(u * unit * 0.012, v * unit * 0.012) + ` rotate(${u * 5}deg)`;
      body.texture.style.transform =
        shift(u * unit * 0.035, v * unit * 0.035) + ' rotate(var(--angle))';
      for (const r of body.rings) r.style.transform = ringTilt;
    }
  }
  function tick(time: number) {
    const dt = last ? Math.min(64, time - last) : 16.67;
    const amount = 1 - Math.exp(-dt / 105);
    last = time;
    x += (targetX - x) * amount;
    y += (targetY - y) * amount;
    if (Math.abs(targetX - x) + Math.abs(targetY - y) < 0.00045) {
      x = targetX;
      y = targetY;
      frame = last = 0;
    } else frame = requestAnimationFrame(tick);
    render();
  }
  function move(u: number, v: number) {
    if (reduced.matches || document.hidden) return;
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
  observer.observe(nav);
  bodies.forEach((body) => observer.observe(body.caption));
  return () => {
    events.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
