import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { CardPresentationComponent } from './card-presentation.component';

@Component({
  imports: [CardPresentationComponent],
  template: `
    <app-card [heading]="heading()" [subtitle]="subtitle()" [padded]="padded()">
      <button cardActions type="button">Exporter</button>
      <p>Contenu de la carte</p>
    </app-card>
  `,
})
class HostComponent {
  readonly heading = signal<string | undefined>('Portefeuille');
  readonly subtitle = signal<string | undefined>(undefined);
  readonly padded = signal(true);
}

async function setup(change: (host: HostComponent) => void = () => {}) {
  const fixture = TestBed.createComponent(HostComponent);
  change(fixture.componentInstance);
  await fixture.whenStable();
  const card = fixture.nativeElement.querySelector('app-card') as HTMLElement;
  return { card, root: page.elementLocator(fixture.nativeElement) };
}

describe('CardPresentationComponent', () => {
  it('titre, sous-titre, actions et contenu projetés', async () => {
    const { root } = await setup(host => host.subtitle.set('12 clients'));
    await expect.element(root.getByRole('heading', { name: 'Portefeuille' })).toBeVisible();
    await expect.element(root.getByText('12 clients')).toBeVisible();
    await expect.element(root.getByRole('button', { name: 'Exporter' })).toBeVisible();
    await expect.element(root.getByText('Contenu de la carte')).toBeVisible();
  });

  it("sans titre ni sous-titre : pas d'en-tête (ni d'actions), le contenu reste", async () => {
    const { card, root } = await setup(host => host.heading.set(undefined));
    expect(card.querySelector('header')).toBeNull();
    await expect.element(root.getByRole('button', { name: 'Exporter' })).not.toBeInTheDocument();
    await expect.element(root.getByText('Contenu de la carte')).toBeVisible();
  });

  it('marge intérieure par défaut, contenu collé aux bords sur demande', async () => {
    const padded = await setup();
    expect(padded.card.classList).toContain('padded');

    TestBed.resetTestingModule();
    const flush = await setup(host => host.padded.set(false));
    expect(flush.card.classList).toContain('flush');
    expect(flush.card.classList).not.toContain('padded');
  });
});
