import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { LogoPresentationComponent } from './logo-presentation.component';

async function setup(inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(LogoPresentationComponent);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  return { host, symbol: host.querySelector('img.symbol') as HTMLImageElement, name: host.querySelector('.name') as HTMLElement | null };
}

describe('LogoPresentationComponent', () => {
  it('doit former une seule image accessible « Courtier Intelligent »', async () => {
    // étant donné
    const { host } = await setup();

    // alors
    await expect.element(page.elementLocator(host)).toHaveAccessibleName('Courtier Intelligent');
    expect(host.getAttribute('role')).toBe('img');
  });

  it('doit afficher par défaut un symbole de 40 px et un nom proportionné', async () => {
    // étant donné
    const { symbol, name } = await setup();

    // alors
    expect(symbol.getAttribute('src')).toBe('logo/logo-symbol.svg');
    expect(symbol.style.height).toBe('40px');
    expect(name?.style.fontSize).toBe('16px');
    expect(name?.classList).not.toContain('inverse');
  });

  it('doit afficher la version blanche quand le logo est sur fond sombre', async () => {
    // étant donné
    const { symbol, name } = await setup({ inverse: true });

    // alors
    expect(symbol.getAttribute('src')).toBe('logo/logo-symbol-white.svg');
    expect(name?.classList).toContain('inverse');
  });

  it('doit afficher le symbole seul, à la taille demandée, quand le nom est retiré', async () => {
    // étant donné
    const { symbol, name } = await setup({ withName: false, size: 24 });

    // alors
    expect(name).toBeNull();
    expect(symbol.style.height).toBe('24px');
  });
});
