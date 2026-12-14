import type { LoginSystem } from '../systems/login-catalog';
import { PawPrint } from 'lucide-react';
import styles from './auth.module.css';
export default function SystemArtwork({ system }: { system: LoginSystem }) {
  return (
    <svg viewBox="0 0 640 420" className={styles.artwork} aria-hidden="true">
      <defs>
        <linearGradient id="art-paper" x1="0" x2="1" y2="1">
          <stop stopColor="var(--panel)" />
          <stop offset="1" stopColor="var(--surface)" />
        </linearGradient>
        <linearGradient id="art-mint" x1="0" x2="1" y2="1">
          <stop stopColor="var(--mint)" />
          <stop offset="1" stopColor="var(--green)" />
        </linearGradient>
      </defs>
      <ellipse cx="320" cy="352" rx="250" ry="28" fill="var(--mint)" opacity=".2" />
      <g stroke="var(--green)" strokeWidth="3" strokeLinejoin="round">
        {system === 'PharmaOS' ? (
          <>
            <rect x="95" y="120" width="140" height="208" rx="12" fill="url(#art-paper)" />
            <path d="M95 245h140v71q0 12-12 12H107q-12 0-12-12Z" fill="url(#art-mint)" />
            <rect x="370" y="150" width="134" height="178" rx="12" fill="url(#art-paper)" />
            <path d="M370 150h134v38H370" fill="url(#art-mint)" />
            <rect x="207" y="217" width="190" height="117" rx="12" fill="url(#art-paper)" />
            <path
              d="M207 285q90-50 190 0v39q0 10-10 10H217q-10 0-10-10Z"
              fill="var(--mint)"
              opacity=".7"
            />
            <g transform="translate(353 288) rotate(-12)">
              <rect width="155" height="65" rx="32" fill="url(#art-paper)" />
              <path d="M78 0h45a32 32 0 0 1 0 65H78Z" fill="url(#art-mint)" />
            </g>
          </>
        ) : system === 'LabOS' ? (
          <>
            <path d="M107 171h220v160H107Z" fill="url(#art-paper)" />
            {[120, 175, 230, 285].map((x) => (
              <g key={x}>
                <path d={`M${x} 105h32v170a16 16 0 0 1-32 0Z`} fill="var(--panel)" />
                <path d={`M${x + 3} 225h26v50a13 13 0 0 1-26 0Z`} fill="url(#art-mint)" />
                <rect x={x - 4} y="102" width="40" height="26" rx="4" fill="var(--green)" />
              </g>
            ))}
            <path
              d="M397 88h70v83l74 137q13 30-20 30H346q-33 0-20-30l71-137Z"
              fill="url(#art-paper)"
            />
            <path
              d="m365 262-26 50q-6 13 10 13h167q16 0 10-13l-29-50q-53-27-72 0-22 20-60 0Z"
              fill="url(#art-mint)"
            />
            <rect x="386" y="77" width="92" height="19" rx="7" fill="var(--panel)" />
            <circle cx="427" cy="231" r="6" fill="var(--mint)" />
            <circle cx="470" cy="285" r="9" fill="var(--panel)" />
          </>
        ) : system === 'VetOS' ? (
          <>
            <rect x="171" y="65" width="298" height="278" rx="32" fill="url(#art-paper)" />
            <rect x="188" y="82" width="264" height="244" rx="24" fill="var(--surface)" />
            <PawPrint
              x="216"
              y="100"
              width="208"
              height="208"
              stroke="var(--green)"
              fill="url(#art-mint)"
              strokeWidth={1}
            />
          </>
        ) : (
          <>
            <rect x="160" y="80" width="314" height="224" rx="20" fill="url(#art-paper)" />
            <rect x="180" y="100" width="274" height="176" rx="12" fill="var(--surface)" />
            <path d="M281 305v29h-39m105-29v29h42" fill="none" />
            {[135, 186, 237].map((y) => (
              <g key={y}>
                <rect x="199" y={y} width="66" height="25" rx="8" fill="url(#art-mint)" />
                <rect
                  x="278"
                  y={y}
                  width="150"
                  height="25"
                  rx="8"
                  fill="var(--mint)"
                  opacity=".45"
                />
              </g>
            ))}
            <rect
              x="84"
              y="228"
              width="100"
              height="120"
              rx="14"
              fill="url(#art-paper)"
              transform="rotate(-8 134 288)"
            />
            <path d="M122 254v49m-24-24h48" strokeWidth="12" stroke="var(--mint)" />
            <path d="M419 274q0-30 27-30h54q26 0 26 30v66h-107Z" fill="url(#art-paper)" />
            <path d="M436 302h72v58l-9-6-10 6-10-6-10 6-10-6-10 6-13-6Z" fill="var(--panel)" />
            <text
              x="469"
              y="337"
              fill="var(--green)"
              stroke="none"
              fontSize="25"
              fontFamily="Arial"
              fontWeight="700"
            >
              001
            </text>
          </>
        )}
      </g>
    </svg>
  );
}
