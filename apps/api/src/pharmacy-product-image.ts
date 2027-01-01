import { waitUntil } from '@vercel/functions';
import { z } from 'zod';
import { DOMParser } from '@xmldom/xmldom';
import type { PrismaClient } from '@prisma/client';

const normalize = (v: string) => v.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
type Item = { id: string; name: string; strength: string; imageUrl: string | null };

async function officialImage(item: Item, signal: AbortSignal) {
  if (!/^[\p{L}\p{N} .'-]+$/u.test(item.name)) return;
  const query = new URLSearchParams({
    search: 'openfda.brand_name:"' + item.name + '"',
    limit: '2',
  });
  const label = await fetch('https://api.fda.gov/drug/label.json?' + query, { signal });
  if (!label.ok) return;
  const { results, meta } = z
    .object({
      results: z.array(
        z.object({ set_id: z.uuid(), openfda: z.object({ brand_name: z.array(z.string()) }) }),
      ),
      meta: z.object({ results: z.object({ total: z.number() }) }),
    })
    .parse(await label.json());
  if (meta?.results?.total !== 1) return;
  const record = results[0];
  if (!record) return;
  if (!record.openfda?.brand_name?.some((n: string) => normalize(n) === normalize(item.name)))
    return;
  const id = record.set_id;
  const base = 'https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/' + id;
  const [xml, media] = await Promise.all([
    fetch(base + '.xml', { signal }),
    fetch(base + '/media.json', { signal }),
  ]);
  if (!xml.ok || !media.ok) return;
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

export async function matchProductImages(db: PrismaClient, items: Item[]) {
  const deadline = AbortSignal.timeout(25000);
  const pending = items.filter((item) => item.imageUrl === null);
  async function worker() {
    while (!deadline.aborted && pending.length) {
      const item = pending.shift()!;
      try {
        const imageUrl = await officialImage(
          item,
          AbortSignal.any([deadline, AbortSignal.timeout(6500)]),
        );
        if (imageUrl)
          await db.pharmacyProduct.updateMany({
            where: { id: item.id, imageUrl: null, name: item.name, strength: item.strength },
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
