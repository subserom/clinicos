import type { LoginSystem } from './login-catalog';
import type { CSSProperties } from 'react';
import { orbitPoint, planets } from './planets';
import styles from './home.module.css';

// Deterministic positions keep the initial HTML and hydration identical.
const flares = Array.from(
  { length: 29 },
  (_, i) =>
    ({
      left: ((i * 31.703 + 2.7) % 98) + '%',
      top: ((i * i * 17.79 + 30.36) % 98) + '%',
      '--delay': -((i * 1.33) % 8) + 's',
      '--diam': 1.4 + ((i * 1.28) % 2.5) + 'px',
    }) as CSSProperties,
);
export function Sky() {
  return (
    <div aria-hidden="true">
      <div className={styles.backdrop}>
        <div className={styles.sky} />
        <div className={styles.stars} />
        <div className={styles.lightpool} />
      </div>
      <div className={styles.stardust}>
        {flares.map((style, i) => (
          <i key={i} style={style} />
        ))}
      </div>
    </div>
  );
}
const lights = [-59, -43, -31, 19, 32, 71, 89, 108, 144, 156, 198, 219, 236].map((degrees, i) => {
  const [x, y] = i % 3 === 1 ? orbitPoint(degrees, 419, 395) : orbitPoint(degrees);
  return {
    '--x': x / 10 + '%',
    '--y': y / 10 + '%',
    '--delay': -3.1 * i + 's',
    '--size': [6, 3, 4, 5, 3][i % 5] + 'px',
  } as CSSProperties;
});
function arc(start: number, end: number, rx = 387, ry = 363) {
  return `M${orbitPoint(start, rx, ry)} A${rx} ${ry} 0 0 1 ${orbitPoint(end, rx, ry)}`;
}

export function OrbitPaths({ active }: { active?: LoginSystem }) {
  return (
    <div className={styles.field} aria-hidden="true">
      <svg className={styles.rings} viewBox="0 0 1000 1000" preserveAspectRatio="none" fill="none">
        <defs>
          <radialGradient id="orbit-fade">
            <stop offset="62%" stopColor="black" />
            <stop offset="100%" stopColor="white" />
          </radialGradient>
          <mask id="orbit-labels" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000">
            <rect width="1000" height="1000" fill="white" />
            {planets.map(({ system }) => (
              <ellipse key={system} fill="url(#orbit-fade)" />
            ))}
          </mask>
          {planets.map(({ dark, system }, i) => (
            <linearGradient id={'orbit-' + i} key={system} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop stopColor={dark} />
              <stop offset="1" stopColor={planets[(i + 1) % planets.length].dark} />
            </linearGradient>
          ))}
        </defs>
        <g mask="url(#orbit-labels)">
          <ellipse
            cx="500"
            cy="485"
            rx="419"
            ry="395"
            stroke="currentColor"
            opacity=".26"
            strokeDasharray="1 6"
          />
          <ellipse cx="500" cy="485" rx="387" ry="363" stroke="currentColor" opacity=".22" />
          <ellipse cx="500" cy="485" rx="345" ry="314" stroke="currentColor" opacity=".13" />
          <ellipse cx="500" cy="485" rx="470" ry="457" stroke="currentColor" opacity=".095" />
          {planets.map(({ system, degrees, style, ray }, i) => (
            <g key={system} style={style}>
              <path d={arc(degrees + 10, degrees + 62)} opacity=".47" stroke={`url(#orbit-${i})`} />
              <path
                d={arc(degrees + 22, degrees + 49, 419, 395)}
                opacity=".4"
                stroke={`url(#orbit-${i})`}
              />
              <g className={styles.strand} data-lit={active === system}>
                <path d={ray} pathLength="100" stroke="currentColor" strokeWidth="1.4" />
              </g>
            </g>
          ))}
        </g>
      </svg>
      {active && (
        <div
          className={styles.signal}
          key={active}
          style={planets.find((p) => p.system === active)?.style}
        >
          <i />
        </div>
      )}
      {lights.map((style, i) => (
        <i key={i} className={styles.starline} style={style} />
      ))}
    </div>
  );
}

export function Dial() {
  return (
    <>
      <svg
        className={styles.tracks}
        viewBox="0 0 200 200"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
      >
        <circle cx="100" cy="100" r="98" opacity=".14" strokeWidth=".6" />
        <circle cx="100" cy="100" r="92" opacity=".36" strokeWidth="1.8" strokeDasharray=".7 4.1" />
        <circle cx="100" cy="100" r="85" opacity=".33" strokeWidth=".75" />
      </svg>
      <svg
        className={styles.loop}
        viewBox="0 0 200 200"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
      >
        <circle
          cx="100"
          cy="100"
          r="85"
          strokeDasharray="43 224.04"
          strokeLinecap="round"
          strokeWidth="1.5"
        />
        <circle cx="185" cy="100" r="2" fill="currentColor" />
        <circle cx="15" cy="100" r="2" fill="currentColor" />
      </svg>
    </>
  );
}
