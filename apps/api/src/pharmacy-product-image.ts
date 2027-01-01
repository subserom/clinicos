import { barcodeImage, manufacturerImage } from './pharmacy-image-catalogs';
import { waitUntil } from '@vercel/functions';
import { z } from 'zod';
import { DOMParser } from '@xmldom/xmldom';
import type { PrismaClient } from '@prisma/client';

const normalize = (v: string) => v.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
type Item = {
  id: string;
  name: string;
  strength: string;
  scientificName?: string;
  barcode?: string;
  category?: string;
  imageUrl: string | null;
};

export async function officialImage(item: Item, signal: AbortSignal) {
  if (!/^[\p{L}\p{N} .'-]+$/u.test(item.name)) return;
  const query = new URLSearchParams({
    search: 'openfda.brand_name:"' + item.name + '"',
    limit: '100',
  });
  const label = await fetch('https://api.fda.gov/drug/label.json?' + query, { signal });
  if (label.status === 404) return;
  if (!label.ok) throw Error('FDA lookup unavailable');
  const { results, meta } = z
    .object({
      results: z.array(
        z.object({
          set_id: z.guid(),
          openfda: z.object({
            brand_name: z.array(z.string()),
            generic_name: z.array(z.string()).optional(),
            substance_name: z.array(z.string()).optional(),
          }),
        }),
      ),
      meta: z.object({ results: z.object({ total: z.number() }) }),
    })
    .parse(await label.json());
  if (meta.results.total > results.length) return;
  const ingredients = (value: string) =>
    normalize(value)
      .split(/\s*(?:[+,;،&]|\band\b)\s*/u)
      .filter(Boolean)
      .sort()
      .join('|');
  const scientific = ingredients(item.scientificName || '');
  const ids = new Set(
    results
      .filter(
        ({ openfda }) =>
          openfda.brand_name.some((n) => normalize(n) === normalize(item.name)) &&
          (!scientific ||
            openfda.generic_name?.some((n) => ingredients(n) === scientific) ||
            ingredients((openfda.substance_name || []).join('+')) === scientific),
      )
      .map((record) => record.set_id),
  );
  if (ids.size !== 1) return;
  const [id] = ids;
  const base = 'https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/' + id;
  const [xml, media] = await Promise.all([
    fetch(base + '.xml', { signal }),
    fetch(base + '/media.json', { signal }),
  ]);
  if (xml.status === 404 || media.status === 404) return;
  if (!xml.ok || !media.ok) throw Error('DailyMed lookup unavailable');
  const doc = new DOMParser().parseFromString(await xml.text(), 'application/xml');
  const sections = Array.from(doc.getElementsByTagName('section')).filter(
    (section) => section.getElementsByTagName('code')[0]?.getAttribute('code') === '51945-4',
  );
  const files = new Set<string>();
  for (const section of sections) {
    const panel = normalize(section.textContent || '').replace(/\s/g, '');
    const strength = normalize(item.strength).replace(/\s/g, '');
    if (
      strength &&
      !Array.from(panel.matchAll(/[0-9]+(?:[.,][0-9]+)?[^0-9]*/g)).some(([dose]) =>
        dose.startsWith(strength),
      )
    )
      continue;
    for (const ref of Array.from(section.getElementsByTagName('renderMultiMedia'))) {
      const target = ref.getAttribute('referencedObject');
      const figure = Array.from(doc.getElementsByTagName('observationMedia')).find(
        (x) => x.getAttribute('ID') === target,
      );
      const name = figure?.getElementsByTagName('reference')[0]?.getAttribute('value');
      if (name) files.add(name);
    }
  }
  if (files.size !== 1) return;
  const {
    data: { media: images },
  } = z
    .object({
      data: z.object({ media: z.array(z.object({ name: z.string(), url: z.url() })) }),
    })
    .parse(await media.json());
  const image = images?.find((m: { name: string }) => files.has(m.name));
  if (image?.url && new URL(image.url).origin === 'https://dailymed.nlm.nih.gov')
    return String(image.url);
}

export async function findCatalogImage(item: Item, signal: AbortSignal) {
  const providers = ['supplement', 'cosmetic', 'personal_care'].includes(item.category || '')
    ? [barcodeImage, officialImage]
    : [officialImage, manufacturerImage];
  const results = await Promise.allSettled(providers.map((provider) => provider(item, signal)));
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) return result.value;
  }
  if (results.some((result) => result.status === 'rejected')) throw Error('Catalog unavailable');
}

export async function matchProductImages(db: PrismaClient, items: Item[]) {
  const deadline = AbortSignal.timeout(25000);
  const pending = items.filter((item) => item.imageUrl === null);
  async function worker() {
    while (!deadline.aborted && pending.length) {
      const item = pending.shift()!;
      try {
        const imageUrl = await findCatalogImage(
          item,
          AbortSignal.any([deadline, AbortSignal.timeout(6500)]),
        );
        if (imageUrl)
          await db.pharmacyProduct.updateMany({
            where: {
              id: item.id,
              imageUrl: null,
              name: item.name,
              strength: item.strength,
              scientificName: item.scientificName,
              barcode: item.barcode,
              category: item.category,
            },
            data: { imageUrl },
          });
      } catch {
        // Stock is already committed. An unavailable catalog leaves the form icon in place.
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
}

export function scheduleProductImages(db: PrismaClient, items: Item[]) {
  if (items.length) waitUntil(matchProductImages(db, items));
}
