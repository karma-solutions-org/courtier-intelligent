import { TestBed } from '@angular/core/testing';
import { DateAdapter } from '@angular/material/core';
import { IsoDateAdapter, provideIsoDates } from './iso-date-adapter';

describe('IsoDateAdapter', () => {
  let adapter: IsoDateAdapter;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideIsoDates() });
    adapter = TestBed.inject(DateAdapter) as IsoDateAdapter;
  });

  it('doit afficher jj/mm/aaaa et lire la saisie française', () => {
    // quand
    const formatted = adapter.format('1990-03-12', 'input');
    const parsed = adapter.parse('12/03/1990');
    const parsedWithoutZeros = adapter.parse('5/3/1990');

    // alors
    expect(formatted).toBe('12/03/1990');
    expect(parsed).toBe('1990-03-12');
    expect(parsedWithoutZeros).toBe('1990-03-05');
  });

  it('doit refuser les dates inexistantes et accepter le vide', () => {
    // quand
    const impossibleIsValid = adapter.isValid(adapter.parse('31/02/2020')!);
    const parsedEmpty = adapter.parse('');
    const deserializedEmpty = adapter.deserialize('');

    // alors
    expect(impossibleIsValid).toBe(false);
    expect(parsedEmpty).toBeNull();
    expect(deserializedEmpty).toBeNull();
  });

  it('doit calculer dans le calendrier sans décalage de fuseau', () => {
    // quand
    const nextMonth = adapter.addCalendarMonths('2024-01-31', 1);
    const nextDay = adapter.addCalendarDays('2024-12-31', 1);
    const firstDayOfWeek = adapter.getFirstDayOfWeek();

    // alors
    expect(nextMonth).toBe('2024-02-29');
    expect(nextDay).toBe('2025-01-01');
    expect(firstDayOfWeek).toBe(1);
  });
});
