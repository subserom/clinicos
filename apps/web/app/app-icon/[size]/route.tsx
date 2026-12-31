import { ImageResponse } from 'next/og';
import { SystemIcon } from '../../components/ui/system-icon';

export async function GET(_request: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: requestedSize } = await params;
  if (requestedSize !== '192' && requestedSize !== '512') {
    return new Response('Not found', { status: 404 });
  }

  const size = Number(requestedSize);
  return new ImageResponse(
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#102b3a',
        borderRadius: Math.round(size * 0.19),
      }}
    >
      <SystemIcon width={size * 0.76} height={size * 0.4} fill="#fff" />
    </div>,
    { width: size, height: size },
  );
}
