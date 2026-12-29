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
  it('doit afficher le titre, le sous-titre, les actions et le contenu projetés', async () => {
    // étant donné
    const { root } = await setup(host => host.subtitle.set('12 clients'));

    // alors
    await expect.element(root.getByRole('heading', { name: 'Portefeuille' })).toBeVisible();
    await expect.element(root.getByText('12 clients')).toBeVisible();
    await expect.element(root.getByRole('button', { name: 'Exporter' })).toBeVisible();
    await expect.element(root.getByText('Contenu de la carte')).toBeVisible();
  });

  it("doit masquer l'en-tête et les actions mais garder le contenu quand il n'y a ni titre ni sous-titre", async () => {
    // étant donné
    const { card, root } = await setup(host => host.heading.set(undefined));

    // alors
    expect(card.querySelector('header')).toBeNull();
    await expect.element(root.getByRole('button', { name: 'Exporter' })).not.toBeInTheDocument();
    await expect.element(root.getByText('Contenu de la carte')).toBeVisible();
  });

  it('doit avoir une marge intérieure par défaut', async () => {
    // étant donné
    const padded = await setup();

    // alors
    expect(padded.card.classList).toContain('padded');
  });

  it('doit coller le contenu aux bords quand la marge intérieure est désactivée', async () => {
    // étant donné
    const flush = await setup(host => host.padded.set(false));

    // alors
    expect(flush.card.classList).toContain('flush');
    expect(flush.card.classList).not.toContain('padded');
  });
});
