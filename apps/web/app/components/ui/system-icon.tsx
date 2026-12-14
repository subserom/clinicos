import { Cross, PawPrint, Pill } from 'lucide-react';
export function SystemIcon({
  system,
  className = 'os-icon',
}: {
  system: string;
  className?: string;
}) {
  if (system === 'ClinicOS')
    return <Cross className={className} strokeWidth={1.6} aria-hidden="true" />;
  if (system === 'PharmaOS')
    return <Pill className={className} strokeWidth={1.6} aria-hidden="true" />;
  if (system === 'VetOS')
    return <PawPrint className={className} strokeWidth={1.6} aria-hidden="true" />;
  return (
    <svg
      className={className}
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth="6.67"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {system === 'ClinicOS+' ? (
        <>
          <rect x="31" y="8" width="38" height="80" rx="4" />
          <path d="M31 37H8v51h84V37H69M50 18v14m-7-7h14M44 88V72h12v16" />
          {[17, 40, 54, 77].map((x) =>
            [43, 57].map((y) => (
              <rect
                key={`${x}-${y}`}
                x={x}
                y={y}
                width="6"
                height="7"
                rx="1"
                fill="currentColor"
                stroke="none"
              />
            )),
          )}
        </>
      ) : (
        <>
          <path d="M37 12h26M40 13v23L17 79c-3 6 1 11 8 11h50c7 0 11-5 8-11L60 36V13" />
          <path
            d="m34 64-9 18h50l-9-18c-5-7-11-8-16-3-5 5-11 1-16 3Z"
            fill="currentColor"
            stroke="none"
          />
          <circle cx="52" cy="53" r="3" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
