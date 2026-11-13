import { describe, it, expect, vi } from 'vitest';
import { nextPatient } from '../apps/web/app/clinic/visit-actions';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MedicalFormRenderer } from '../apps/web/app/clinic/forms/renderer';
import { medicalFormSchema } from '../packages/contracts/src/medical-forms';
import {
  moveField,
  newField,
  sameValues,
  moveSection,
} from '../apps/web/app/clinic/forms/template-tools';
describe('shared doctor workspace components', () => {
  it('renders only visible fields, escapes notes, and separates existing prescription controls', () => {
    const definition = medicalFormSchema.parse({
      schemaVersion: 1,
      title: 'Test',
      fields: [
        newField('short_text', 'visible', 'Visible'),
        { ...newField('short_text', 'hidden', 'Hidden'), hidden: true },
        { ...newField('long_text', 'rx', 'Prescription'), legacyKey: 'prescription' },
        { ...newField('note', 'note', 'Section'), text: '<script>alert(1)</script>' },
      ],
    });
    const html = renderToStaticMarkup(
      createElement(MedicalFormRenderer, {
        definition,
        values: {},
        onChange: () => {},
        clinicalActionsSeparate: true,
      }),
    );
    expect(html).toContain('Visible');
    expect(html).not.toContain('Hidden');
    expect(html).not.toContain('Prescription');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });
  it('rejects hiding a required field and keeps stable IDs while reordering', () => {
    const d = medicalFormSchema.parse({
      schemaVersion: 1,
      title: 'Test',
      fields: [newField('note', 'section', 'Section'), newField('short_text', 'value', 'Value')],
    });
    expect(moveField(d, 1, -1).fields.map((f) => f.id)).toEqual(['value', 'section']);
    expect(d.fields[0].id).toBe('section');
    expect(
      medicalFormSchema.safeParse({
        ...d,
        fields: [{ ...d.fields[1], hidden: true, required: true }],
      }).success,
    ).toBe(false);
  });
  it('compares confirmed responses without ignoring nested answer differences', () => {
    expect(sameValues({ a: { unit: 'kg', value: 2 } }, { a: { value: 2, unit: 'kg' } })).toBe(true);
    expect(sameValues({ a: { value: 2 } }, { a: { value: 3 } })).toBe(false);
  });
  it('moves section contents together', () => {
    const d = medicalFormSchema.parse({
      schemaVersion: 1,
      title: 'Sections',
      fields: [
        newField('note', 'one', 'One'),
        newField('short_text', 'a', 'A'),
        newField('note', 'two', 'Two'),
        newField('short_text', 'b', 'B'),
      ],
    });
    expect(moveSection(d, 2, -1).fields.map((f) => f.id)).toEqual(['two', 'b', 'one', 'a']);
  });
  it('creates every supported safe visual field', () => {
    for (const type of [
      'short_text',
      'long_text',
      'number',
      'date',
      'time',
      'select',
      'multi_select',
      'checkbox',
      'radio',
      'measurement',
      'vitals',
      'repeating_table',
      'note',
      'attachment',
      'custom',
    ] as const)
      expect(
        medicalFormSchema.safeParse({
          schemaVersion: 1,
          title: 'Test',
          fields: [newField(type, 'field', 'Field')],
        }).success,
      ).toBe(true);
  });
});

describe('next patient selection', () => {
  it('uses only a currently allowed personal preference', async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce({ assignmentId: 'allowed' })
      .mockResolvedValueOnce([{ id: 'allowed' }])
      .mockResolvedValueOnce({ id: 'visit' });
    expect((await nextPatient(api as any, true)).id).toBe('visit');
    expect(api).toHaveBeenLastCalledWith('call-next', { formAssignmentId: 'allowed' });
  });
  it('falls back to the general form for a withdrawn preference', async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce({ assignmentId: 'revoked' })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ id: 'visit' });
    await nextPatient(api as any, true);
    expect(api).toHaveBeenLastCalledWith('call-next', {});
  });
  it('preserves legacy start without new forms permissions', async () => {
    const api = vi.fn().mockResolvedValue({ id: 'visit' });
    await nextPatient(api as any, false);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith('call-next', {});
  });
});
