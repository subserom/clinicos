import type {
  MedicalFormDefinition,
  MedicalField,
} from '../../../../../packages/contracts/src/medical-forms';
export function moveField(
  d: MedicalFormDefinition,
  index: number,
  delta: number,
): MedicalFormDefinition {
  const fields = [...d.fields],
    target = index + delta;
  if (target < 0 || target >= fields.length) return d;
  [fields[index], fields[target]] = [fields[target], fields[index]];
  return { ...d, fields };
}
export function newField(type: MedicalField['type'], id: string, label: string): MedicalField {
  const base = { id, label, required: false };
  if (['dental_chart', 'body_map', 'growth_chart', 'pregnancy_dates', 'image_pair'].includes(type))
    return { ...base, type } as MedicalField;
  if (['select', 'multi_select', 'radio'].includes(type))
    return {
      ...base,
      type,
      options: [
        { value: 'first', label: 'الخيار الأول' },
        { value: 'second', label: 'الخيار الثاني' },
      ],
    } as MedicalField;
  if (type === 'measurement') return { ...base, type, units: ['kg'] };
  if (type === 'vitals') return { ...base, type, metrics: ['pulse', 'oxygen'] };
  if (type === 'repeating_table')
    return {
      ...base,
      type,
      maxRows: 20,
      columns: [{ ...base, id: 'value', label: 'القيمة', type: 'short_text', maxLength: 4000 }],
    };
  if (type === 'note') return { ...base, type, text: '' };
  if (type === 'custom') return { ...base, type, widget: 'text' };
  if (type === 'short_text' || type === 'long_text') return { ...base, type, maxLength: 4000 };
  return { ...base, type } as MedicalField;
}

export function sameValues(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && sameValues((a as any)[k], (b as any)[k]))
  );
}

export function moveSection(
  d: MedicalFormDefinition,
  index: number,
  direction: number,
): MedicalFormDefinition {
  const starts = d.fields.map((f, i) => (f.type === 'note' ? i : -1)).filter((i) => i >= 0);
  const at = starts.indexOf(index),
    other = at + direction;
  if (at < 0 || other < 0 || other >= starts.length) return d;
  const blocks = starts.map((start, i) => d.fields.slice(start, starts[i + 1] ?? d.fields.length));
  [blocks[at], blocks[other]] = [blocks[other], blocks[at]];
  return { ...d, fields: [...d.fields.slice(0, starts[0]), ...blocks.flat()] };
}
