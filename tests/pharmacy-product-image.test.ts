import { afterEach, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { matchProductImages } from '../apps/api/src/pharmacy-product-image';

const product = { id: 'test-item', name: 'Example', strength: '5 mg', imageUrl: null };
const url = 'https://dailymed.nlm.nih.gov/dailymed/image.cfm?name=box.jpg';
const updateMany = vi.fn();
const db = { pharmacyProduct: { updateMany } } as unknown as PrismaClient;

function catalog(strength: string) {
  const query = vi.fn(async (path: string) => {
    if (path.startsWith('https://api.fda.gov/'))
      return Response.json({
        meta: { results: { total: 1 } },
        results: [
          { set_id: '01234567-1234-4234-8234-123456789abc', openfda: { brand_name: ['EXAMPLE'] } },
        ],
      });
    if (path.endsWith('/media.json'))
      return Response.json({ data: { media: [{ name: 'box.jpg', url }] } });
    return new Response(
      '<document><section><code code="51945-4"/><text>Example ' +
        strength +
        '<renderMultiMedia referencedObject="box"/></text></section><observationMedia ID="box"><value><reference value="box.jpg"/></value></observationMedia></document>',
    );
  });
  vi.stubGlobal('fetch', query);
  return query;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('saves only the official package image while the same product still has no override', async () => {
  catalog('5 mg');
  await matchProductImages(db, [product]);
  expect(updateMany).toHaveBeenCalledWith({ where: { ...product }, data: { imageUrl: url } });
});
it.each(['15 mg', '0.5 mg'])('rejects another strength (%s)', async (strength) => {
  catalog(strength);
  await matchProductImages(db, [product]);
  expect(updateMany).not.toHaveBeenCalled();
});
it('respects manual replacement and explicit removal', async () => {
  const fetch = catalog('5 mg');
  await matchProductImages(db, [
    { ...product, imageUrl: url },
    { ...product, imageUrl: '' },
  ]);
  expect(fetch).not.toHaveBeenCalled();
});
