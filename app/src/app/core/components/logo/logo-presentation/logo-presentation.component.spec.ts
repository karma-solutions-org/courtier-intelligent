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
  it('une seule image accessible « Courtier Intelligent »', async () => {
    const { host } = await setup();
    await expect.element(page.elementLocator(host)).toHaveAccessibleName('Courtier Intelligent');
    expect(host.getAttribute('role')).toBe('img');
  });

  it('par défaut : symbole de 40 px et nom proportionné', async () => {
    const { symbol, name } = await setup();
    expect(symbol.getAttribute('src')).toBe('logo/logo-symbol.svg');
    expect(symbol.style.height).toBe('40px');
    expect(name?.style.fontSize).toBe('16px');
    expect(name?.classList).not.toContain('inverse');
  });

  it('version blanche pour les fonds sombres', async () => {
    const { symbol, name } = await setup({ inverse: true });
    expect(symbol.getAttribute('src')).toBe('logo/logo-symbol-white.svg');
    expect(name?.classList).toContain('inverse');
  });

  it('symbole seul, à la taille demandée', async () => {
    const { symbol, name } = await setup({ withName: false, size: 24 });
    expect(name).toBeNull();
    expect(symbol.style.height).toBe('24px');
  });
});
