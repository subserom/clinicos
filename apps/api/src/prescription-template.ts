import { BadRequestException } from '@nestjs/common';
import { DOMParser } from '@xmldom/xmldom';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import { fromBufferPromise } from 'yauzl';
import { z } from 'zod';

export const maxPrescriptionTemplateBytes = 512 * 1024;
export const prescriptionTemplateUpload = z.strictObject({
  name: z
    .string()
    .trim()
    .min(6)
    .max(120)
    .regex(/^[^/\\\x00-\x1f]+\.docx$/i),
  file: z.base64().max(Math.ceil(maxPrescriptionTemplateBytes / 3) * 4),
});

const fields = {
  clinic: '',
  doctor: '',
  patient: '',
  fileNumber: '',
  date: '',
  prescription: '',
  footer: '',
};
type TemplateFields = { [Key in keyof typeof fields]: string };

function openTemplate(file: Uint8Array) {
  return new Docxtemplater(new PizZip(Buffer.from(file)), {
    errorLogging: false,
    linebreaks: true,
    parser(tag) {
      const field = tag.trim() as keyof TemplateFields;
      if (!Object.hasOwn(fields, field)) throw new Error('Unknown prescription template field');
      return { get: (data: TemplateFields) => data[field] };
    },
  });
}

async function validatePackage(file: Buffer) {
  const zip = await fromBufferPromise(file, { lazyEntries: true });
  const names = new Set<string>();
  let expanded = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName;
      if (name.endsWith('/')) continue;
      expanded += entry.uncompressedSize;
      if (names.has(name) || names.size >= 160 || expanded > 6 * 1024 * 1024)
        throw new Error('Oversized prescription archive');
      names.add(name);
      const xml = /\.(?:xml|rels)$/i.test(name);
      if (!xml && !/^word\/media\/[^/]+\.(?:png|jpe?g|gif|bmp)$/i.test(name))
        throw new Error('Unsupported embedded Word content');
      const stream = await zip.openReadStreamPromise(entry);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) if (xml) chunks.push(chunk);
      if (!xml) continue;
      const value = Buffer.concat(chunks).toString('utf8');
      if (
        /\x00|<!\s*(?:DOCTYPE|ENTITY)\b|<(?:[\w.-]+:)?(?:altChunk|instrText|fldSimple)\b/i.test(
          value,
        )
      )
        throw new Error('Unsupported active Word content');
      if (!name.endsWith('.rels')) continue;
      const parsed = new DOMParser().parseFromString(value, 'application/xml');
      const relationships = parsed.getElementsByTagNameNS('*', 'Relationship');
      for (const relation of Array.from(relationships)) {
        const target = relation.getAttribute('Target')?.trim() || '';
        if (
          relation.getAttribute('TargetMode')?.toLowerCase() === 'external' ||
          /^(?:[\w+.-]+:|[\\/]{2})/.test(target)
        )
          throw new Error('External Word resource');
      }
    }
  } finally {
    zip.close();
  }
  if (!names.has('[Content_Types].xml') || !names.has('word/document.xml'))
    throw new Error('Not a Word document');
}

export async function validatePrescriptionTemplate(encoded: string) {
  const file = Buffer.from(encoded, 'base64');
  if (file.length > maxPrescriptionTemplateBytes)
    throw new BadRequestException('الحد الأقصى لحجم قالب الوصفة ٥١٢ كيلوبايت.');
  try {
    await validatePackage(file);
    const template = openTemplate(file);
    const body = template.getFullText();
    if (!/\{\s*patient\s*\}/.test(body) || !/\{\s*prescription\s*\}/.test(body))
      throw new BadRequestException('ضع {patient} و{prescription} في متن قالب الوصفة.');
    for (const path of template.targets) {
      const plain = template.getFullText(path).replace(/\{\s*\w+\s*\}/g, '');
      if (/[{}]/.test(plain)) throw new Error('Only plain Word template fields are supported');
    }
    template.render(fields);
    return file;
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw new BadRequestException(
      'تعذّر قراءة قالب Word. استخدم ملف DOCX بالحقول المدعومة وصور مضمنة فقط.',
    );
  }
}

export function renderPrescriptionTemplate(file: Uint8Array, data: TemplateFields) {
  return openTemplate(file)
    .render(data)
    .getZip()
    .generate({ type: 'base64', compression: 'DEFLATE' });
}
