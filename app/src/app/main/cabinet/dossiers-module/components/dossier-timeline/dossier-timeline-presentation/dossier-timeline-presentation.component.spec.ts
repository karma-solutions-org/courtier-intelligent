import { TestBed } from '@angular/core/testing';
import { DossierEvent } from '@shared';
import { DossierTimelinePresentationComponent } from './dossier-timeline-presentation.component';

const statusChange = (from: string, to: string, automatic = true) =>
  ({ id: `${from}-${to}`, type: 'status_changed', by: 'u1', data: { from, to, automatic } }) as unknown as DossierEvent;

/** Texte affiché par l'historique pour une liste d'événements. */
function render(events: DossierEvent[]): string {
  const fixture = TestBed.createComponent(DossierTimelinePresentationComponent);
  fixture.componentRef.setInput('events', events);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('DossierTimelinePresentationComponent', () => {
  it("doit afficher l'ajout d'assureurs pendant la tarification, avec leurs noms et les questions ajoutées", () => {
    // étant donné
    const fixture = TestBed.createComponent(DossierTimelinePresentationComponent);
    fixture.componentRef.setInput('events', [
      { id: 'e1', type: 'insurers_added', by: 'u1', data: { insurers: ['horizon'], questions: 2 } } as unknown as DossierEvent,
    ]);
    fixture.componentRef.setInput('insurerNames', new Map([['horizon', 'Horizon Assurances']]));

    // quand
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    // alors
    expect(text).toContain('Assureur(s) ajouté(s) pendant la tarification');
    expect(text).toContain('Horizon Assurances · 2 question(s) ajoutée(s)');
  });

  it('doit signaler un dossier créé à partir du dossier précédent du client', () => {
    // quand
    const text = render([
      { id: 'c', type: 'created', by: 'u1', data: { reference: '2026-000009', reusedFrom: '2026-000003' } } as unknown as DossierEvent,
    ]);

    // alors
    expect(text).toContain('2026-000009 · véhicule, conducteur et antécédents repris du dossier 2026-000003');
  });

  describe('étant donné un changement de statut automatique', () => {
    it("doit ne pas expliquer le passage normal en tarification par une information retirée", () => {
      // quand
      const text = render([statusChange('besoin_valide', 'tarification')]);

      // alors
      expect(text).toContain('changement automatique');
      expect(text).not.toContain('information obligatoire a été retirée');
    });

    it('doit expliquer un retour à une étape précédente', () => {
      // quand
      const text = render([statusChange('besoin_valide', 'complet')]);

      // alors
      expect(text).toContain('une information obligatoire a été retirée');
    });
  });

  it("doit ne rien afficher de tel pour un changement de statut fait par le courtier", () => {
    // quand
    const text = render([statusChange('complet', 'besoin_valide', false)]);

    // alors
    expect(text).not.toContain('changement automatique');
  });
});
