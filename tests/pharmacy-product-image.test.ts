import { afterEach, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { matchProductImages, officialImage } from '../apps/api/src/pharmacy-product-image';

const product = { id: 'test-item', name: 'Example', strength: '5 mg', imageUrl: null };
const url = 'https://dailymed.nlm.nih.gov/dailymed/image.cfm?name=box.jpg';
const updateMany = vi.fn();
const db = { pharmacyProduct: { updateMany } } as unknown as PrismaClient;

function catalog(strength: string, extra = false) {
  const query = vi.fn(async (path: string) => {
    if (path.startsWith('https://api.fda.gov/'))
      return Response.json({
        meta: { results: { total: extra ? 2 : 1 } },
        results: [
          { set_id: '01234567-1234-4234-8234-123456789abc', openfda: { brand_name: ['EXAMPLE'], generic_name: ['Alpha and Beta'] } },
          ...(extra ? [{ set_id: '01234567-1234-4234-8234-123456789abd', openfda: { brand_name: ['EXAMPLE'], generic_name: ['Gamma'] } }] : []),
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

it('selects the exact ingredient combination with no strength entered', async () => {
  catalog('5 mg', true);
  await matchProductImages(db, [{ ...product, scientificName: 'Beta + Alpha', strength: '' }]);
  expect(updateMany).toHaveBeenCalledOnce();
});
it('declines ambiguous brands and mismatched ingredients', async () => {
  catalog('5 mg', true);
  await matchProductImages(db, [product, {...product, scientificName: 'Alpha'}]);
  expect(updateMany).not.toHaveBeenCalled();
});
it('reports catalog access failure separately from an absent label', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, {status: 403}))
    .mockResolvedValueOnce(new Response(null, {status: 404})));
  await expect(officialImage(product, AbortSignal.timeout(1000))).rejects.toThrow();
  await expect(officialImage(product, AbortSignal.timeout(1000))).resolves.toBeUndefined();
});

it('uses a manufacturer product image even when the FDA service is down', async () => {
  const {findCatalogImage} = await import('../apps/api/src/pharmacy-product-image');
  const origin = 'https://www.jamjoompharma.com';
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.startsWith('https://api.fda.gov')) return new Response(null,{status:503});
    if (url.includes('/search?')) return Response.json([{title:'Fluca',_links:{self:[{href:origin+'/wp-json/wp/v2/product/1'}]}}]);
    return Response.json({title:{rendered:'Fluca'},content:{rendered:'Alpha and Beta'},_embedded:{'wp:featuredmedia':[{media_type:'image',source_url:origin+'/uploads/example.jpg'}]}});
  }));
  await expect(findCatalogImage({...product,name:'Fluca',strength:'',scientificName:'Beta + Alpha'},AbortSignal.timeout(500))).resolves.toBe(origin+'/uploads/example.jpg');
});

it.each(['supplement','cosmetic'])('searches %s by exact name when using an internal barcode', async category => {
  const {barcodeImage} = await import('../apps/api/src/pharmacy-image-catalogs');
  const item = {code:'1234567890123',product_name:'Example',image_front_small_url:'https://images.openfoodfacts.org/example.jpg'};
  const request = vi.fn().mockResolvedValueOnce(Response.json({count:1, products:[item]})).mockResolvedValueOnce(Response.json({count:2, products:[item,item]}));
  vi.stubGlobal('fetch',request);
  const input = {...product,category,strength:'',barcode:'INT-example'};
  await expect(barcodeImage(input,AbortSignal.timeout(500))).resolves.toBe(item.image_front_small_url);
  await expect(barcodeImage(input,AbortSignal.timeout(500))).resolves.toBeUndefined();
  expect(request.mock.calls[0][0]).toContain('search_terms=Example');
});

it('accepts a front photo for the requested barcode and rejects a different code', async () => {
  const { barcodeImage } = await import('../apps/api/src/pharmacy-image-catalogs');
  const row = {code:'3274872423931',product_name:'Example',image_front_small_url:'https://images.openbeautyfacts.org/front.jpg'};
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json({product:row})).mockResolvedValueOnce(Response.json({product:{...row,code:'3274872423932'}})));
  const item = {...product,barcode:row.code,category:'cosmetic'};
  await expect(barcodeImage(item,AbortSignal.timeout(500))).resolves.toBe(row.image_front_small_url);
  await expect(barcodeImage(item,AbortSignal.timeout(500))).resolves.toBeUndefined();
});
