import type { RecipientFormValues } from '../types/recipients.types';

import { buildCreateStatements, normalizeTags, parseBirth, validateForm } from './recipientForm';

const BASE: RecipientFormValues = {
  name: ' Mẹ ',
  relationship: 'FAMILY',
  ageGroup: null,
  birthDay: '',
  birthMonth: '',
  birthYear: '',
  likes: ['Trồng cây', 'trồng cây', ' '],
  avoids: ['Đồ ngọt'],
  notes: '',
};

describe('recipientForm', () => {
  it('requires a name', () => {
    expect(validateForm({ ...BASE, name: '  ' }).name).toBeDefined();
  });

  it('accepts an empty birth date', () => {
    expect(parseBirth('', '', '').error).toBeNull();
  });

  it('requires day and month together', () => {
    expect(parseBirth('3', '', '').error).not.toBeNull();
  });

  it('rejects a date that does not exist', () => {
    expect(parseBirth('31', '2', '').error).not.toBeNull();
    expect(parseBirth('29', '2', '2023').error).not.toBeNull();
  });

  it('accepts 29/2 without a year', () => {
    expect(parseBirth('29', '2', '').parts).toEqual({ day: 29, month: 2, year: null });
  });

  it('checks the whole birthday against the local day, including leap days', () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date(2024, 1, 29, 0, 1));
      expect(parseBirth('29', '2', '2024').error).toBeNull();
      expect(parseBirth('28', '2', '2024').error).toBeNull();
      expect(parseBirth('1', '3', '2024').error).toMatch(/hôm nay/);
      expect(parseBirth('31', '12', '2023').error).toBeNull();
      expect(parseBirth('31', '12', '').error).toBeNull();
      expect(parseBirth('', '', '2025').error).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(['3000', '0000', '0001', '199', '19a0', '02000'])(
    'rejects birth year %s when creating, editing or preparing a write',
    (birthYear) => {
      const values = { ...BASE, birthDay: '1', birthMonth: '1', birthYear };
      expect(validateForm(values).birth).toBeTruthy();
      expect(validateForm(values, true).birth).toBeTruthy();
      expect(validateForm({ ...BASE, birthYear }, true).birth).toBeTruthy();
      expect(() => buildCreateStatements(values)).toThrow();
    },
  );

  it('requires day and month but allows an unknown year when creating (#11)', () => {
    expect(validateForm(BASE).birth).toBeDefined();
    expect(validateForm({ ...BASE, birthDay: '20' }).birth).toBeDefined();
    expect(validateForm({ ...BASE, birthDay: '20', birthMonth: '12' }).birth).toBeUndefined();
    expect(
      validateForm({ ...BASE, birthDay: '20', birthMonth: '12', birthYear: '2000' }).birth,
    ).toBeUndefined();
    expect(() => buildCreateStatements(BASE)).toThrow();
  });

  it('accepts incomplete legacy birthdays when editing', () => {
    expect(validateForm(BASE, true).birth).toBeUndefined();
    expect(validateForm({ ...BASE, birthYear: '1980' }, true).birth).toBeUndefined();
  });

  it('removes blank and duplicate tags', () => {
    expect(normalizeTags(['A', 'a', ' ', 'B'])).toEqual(['A', 'B']);
  });

  it('builds statements that all insert into the profile schema', () => {
    const statements = buildCreateStatements({
      ...BASE,
      birthDay: '20',
      birthMonth: '12',
      birthYear: '2000',
    });
    expect(statements).toHaveLength(3);
    expect(statements[0].sql).toMatch(/^INSERT INTO profile\.recipients \(/);
    for (const statement of statements) {
      expect(statement.sql).toMatch(/^INSERT INTO profile\./);
    }
    expect(statements[0].params?.[0]).toBe('Mẹ');
    expect(statements[2].params).toEqual(['general', 'Đồ ngọt', 'AVOID']);
  });
});
