import { ImageResponse } from 'next/og';
import { SystemIcon } from './components/ui/system-icon';

export const size = { width: 96, height: 96 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    <div
      style={{
        ...size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#102b3a',
        borderRadius: 20,
      }}
    >
      <SystemIcon width={88} height={46} fill="#fff" />
    </div>,
    size,
  );
}
