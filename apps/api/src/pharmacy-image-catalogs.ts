import { z } from 'zod';

type CatalogItem = {
  name: string;
  strength: string;
  scientificName?: string;
  barcode?: string;
  category?: string;
};
const normalize = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/<[^>]+>/g, ' ')
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .trim();
const headers = { 'User-Agent': 'PharmaOS/1.0 (product image lookup)' };

export async function barcodeImage(item: CatalogItem, signal: AbortSignal) {
  const code = item.barcode?.trim();
  const hasBarcode = Boolean(code && /^(?:\d{8}|\d{12,14})$/.test(code));
  const catalog =
    item.category === 'cosmetic' || item.category === 'personal_care'
      ? 'openbeautyfacts'
      : item.category === 'supplement'
        ? 'openfoodfacts'
        : undefined;
  if (!catalog) return;
  const fields = 'code,product_name,brands,image_front_small_url';
  const origin = 'https://world.' + catalog + '.org';
  const path = hasBarcode
    ? '/api/v2/product/' + code + '.json?fields=' + fields
    : '/cgi/search.pl?' +
      new URLSearchParams({
        search_terms: item.name,
        search_simple: '1',
        action: 'process',
        json: '1',
        page_size: '10',
        fields,
      });
  const response = await fetch(origin + path, { signal, headers });
  if (response.status === 404) return;
  if (!response.ok) throw Error('Barcode catalog unavailable');
  const row = z.object({
    code: z.string(),
    product_name: z.string().optional(),
    brands: z.string().optional(),
    image_front_small_url: z.string().optional(),
  });
  const body = await response.json();
  const candidates = hasBarcode
    ? [z.object({ product: row.optional() }).parse(body).product]
    : (() => {
        const page = z.object({ count: z.coerce.number(), products: z.array(row) }).parse(body);
        return page.count > page.products.length ? [] : page.products;
      })();
  const matches = candidates.filter((product) => {
    if (!product?.product_name || (hasBarcode && product.code !== code)) return false;
    const names = [product.product_name, (product.brands || '') + ' ' + product.product_name].map(
      normalize,
    );
    if (!names.includes(normalize(item.name))) return false;
    return (
      hasBarcode ||
      !item.strength ||
      names.some((name) => (' ' + name + ' ').includes(' ' + normalize(item.strength) + ' '))
    );
  });
  if (matches.length !== 1 || !matches[0]?.image_front_small_url) return;
  const product = matches[0];
  const url = new URL(product.image_front_small_url!);
  if (
    url.protocol === 'https:' &&
    ['images.openfoodfacts.org', 'images.openbeautyfacts.org'].includes(url.hostname)
  )
    return url.href;
}

export async function manufacturerImage(item: CatalogItem, signal: AbortSignal) {
  if (item.category && item.category !== 'medicine') return;
  const origin = 'https://www.jamjoompharma.com';
  const query = new URLSearchParams({ search: item.name, per_page: '25' });
  const response = await fetch(origin + '/wp-json/wp/v2/search?' + query, { signal, headers });
  if (
    response.status === 404 ||
    (response.ok && !response.headers.get('content-type')?.includes('json'))
  )
    return;
  if (!response.ok) throw Error('Manufacturer catalog unavailable');
  if (Number(response.headers.get('x-wp-totalpages') || '1') > 1) return;
  const rows = z
    .array(
      z.object({
        title: z.string(),
        _links: z.object({ self: z.array(z.object({ href: z.string() })).optional() }).optional(),
      }),
    )
    .parse(await response.json());
  const matches = rows.filter((row) => normalize(row.title) === normalize(item.name));
  if (matches.length !== 1) return;
  const href = matches[0]._links?.self?.[0]?.href;
  if (!href) return;
  const endpoint = new URL(href);
  if (
    !['https://jamjoompharma.com', origin].includes(endpoint.origin) ||
    !/^\/wp-json\/wp\/v2\/[\w-]+\/\d+$/.test(endpoint.pathname)
  )
    return;
  endpoint.search = '?_embed=wp:featuredmedia';
  const post = await fetch(endpoint.href, { signal, headers, redirect: 'error' });
  if (!post.ok) throw Error('Manufacturer product unavailable');
  const data = z
    .object({
      title: z.object({ rendered: z.string() }),
      content: z.object({ rendered: z.string() }).optional(),
      _embedded: z
        .object({
          'wp:featuredmedia': z
            .array(z.object({ source_url: z.string(), media_type: z.string() }))
            .optional(),
        })
        .optional(),
    })
    .parse(await post.json());
  if (normalize(data.title.rendered) !== normalize(item.name)) return;
  const description =
    ' ' + normalize(data.title.rendered + ' ' + (data.content?.rendered || '')) + ' ';
  const terms = [
    item.strength,
    ...(item.scientificName || '').split(/\s*(?:[+,;،&]|\band\b)\s*/iu),
  ].filter(Boolean);
  if (!terms.every((term) => description.includes(' ' + normalize(term) + ' '))) return;
  const media = data._embedded?.['wp:featuredmedia']?.[0];
  if (media?.media_type !== 'image') return;
  const image = new URL(media.source_url);
  if (['https://jamjoompharma.com', origin].includes(image.origin)) return image.href;
}
