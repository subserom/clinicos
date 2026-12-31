import { ImageResponse } from 'next/og';
import { SystemIcon } from './components/ui/system-icon';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ ...size, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#102b3a', borderRadius: 34 }}>
      <SystemIcon width={137} height={72} fill="#fff" />
    </div>,
    size,
  );
}
