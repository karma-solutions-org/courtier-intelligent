import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { Assure, Dossier } from '@shared';
import { of } from 'rxjs';
import { ConfirmDialogPresentationComponent } from '../../../../../../core/components/confirm-dialog/confirm-dialog-presentation/confirm-dialog-presentation.component';
import { DossierStore } from '../../../store/dossier.store';
import { ProposalStore } from '../../../store/proposal.store';
import { SubscriptionDialogPresentationComponent } from '../../subscription-dialog/subscription-dialog-presentation/subscription-dialog-presentation.component';
import { ProposalTabPresentationComponent } from '../proposal-tab-presentation/proposal-tab-presentation.component';
import { ProposalTabContainerComponent } from './proposal-tab-container.component';

registerLocaleData(localeFr);

const dossier = (overrides: Record<string, unknown> = {}) =>
  ({ id: 'd1', status: 'decision', decision: { insurerId: 'alpha', justification: 'Meilleur prix' }, ...overrides }) as unknown as Dossier;

function fakeStore() {
  return {
    chosenOffer: signal(null),
    chosenOfferStale: signal(false),
    busy: signal(false),
    error: signal<string | null>(null),
    successMessage: signal<string | null>(null),
    clearMessages: vi.fn(),
    send: vi.fn(),
    recordAnswer: vi.fn(),
  };
}

describe('ProposalTabContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let dialog: { open: ReturnType<typeof vi.fn> };
  let snackBar: { open: ReturnType<typeof vi.fn> };

  async function setup(current: Dossier = dossier(), closedWith: unknown = undefined, insurerNames = new Map([['alpha', 'Alpha']])) {
    store = fakeStore();
    dialog = { open: vi.fn(() => ({ afterClosed: () => of(closedWith) })) };
    snackBar = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: LOCALE_ID, useValue: 'fr-FR' },
        {
          provide: DossierStore,
          useValue: {
            dossier: signal(current),
            insurerNames: signal(insurerNames),
            assure: signal({ id: 'a1', email: 'lea@b.fr' } as Assure),
          },
        },
      ],
    });
    TestBed.overrideComponent(ProposalTabContainerComponent, {
      set: {
        providers: [
          { provide: ProposalStore, useValue: store },
          { provide: MatDialog, useValue: dialog },
          { provide: MatSnackBar, useValue: snackBar },
        ],
      },
    });
    const fixture = TestBed.createComponent(ProposalTabContainerComponent);
    await fixture.whenStable();
    const view = fixture.debugElement.query(By.directive(ProposalTabPresentationComponent)).componentInstance as ProposalTabPresentationComponent;
    return { fixture, view };
  }

  it("nom de l'assureur retenu (identifiant à défaut)", async () => {
    const known = await setup();
    expect(known.view.insurerName()).toBe('Alpha');

    TestBed.resetTestingModule();
    const unknown = await setup(dossier(), undefined, new Map());
    expect(unknown.view.insurerName()).toBe('alpha');
  });

  it('envoi possible après la décision, et en renvoi ; pas avant', async () => {
    const decided = await setup(dossier({ status: 'decision' }));
    expect(decided.view.canSend()).toBe(true);

    TestBed.resetTestingModule();
    const sent = await setup(dossier({ status: 'proposition_envoyee' }));
    expect(sent.view.canSend()).toBe(true);

    TestBed.resetTestingModule();
    const early = await setup(dossier({ status: 'comparaison' }));
    expect(early.view.canSend()).toBe(false);
  });

  it("destinataire proposé : le dernier utilisé, sinon l'email du client", async () => {
    const first = await setup();
    expect(first.view.defaultRecipient()).toBe('lea@b.fr');

    TestBed.resetTestingModule();
    const again = await setup(dossier({ proposal: { sentTo: 'autre@b.fr' } }));
    expect(again.view.defaultRecipient()).toBe('autre@b.fr');
  });

  it("envoyer la proposition", async () => {
    const { view } = await setup();
    view.sendRequested.emit({ to: 'lea@b.fr', message: 'Bonjour' });
    expect(store.send).toHaveBeenCalledWith({ to: 'lea@b.fr', message: 'Bonjour' });
  });

  describe('réponse du client', () => {
    it('refus : confirmé, puis enregistré', async () => {
      const { fixture, view } = await setup(dossier(), true);
      view.answerRequested.emit('refuse');
      await fixture.whenStable();
      expect(dialog.open).toHaveBeenCalledWith(ConfirmDialogPresentationComponent, expect.objectContaining({
        data: {
          title: 'Refus du client',
          message: 'Enregistrer le refus du client ? Le dossier sera clos.',
          confirm: 'Enregistrer',
          destructive: true,
        },
      }));
      expect(store.recordAnswer).toHaveBeenCalledWith({ result: 'refuse' });
    });

    it('sans suite : demande de confirmation dédiée ; annulée, rien n’est enregistré', async () => {
      const { fixture, view } = await setup(dossier(), false);
      view.answerRequested.emit('sans_suite');
      await fixture.whenStable();
      expect(dialog.open.mock.calls[0][1].data.title).toBe('Classer sans suite');
      expect(store.recordAnswer).not.toHaveBeenCalled();
    });

    it('souscription : numéro de contrat et date d’effet enregistrés', async () => {
      const { fixture, view } = await setup(dossier(), { contractNumber: 'C-42', effectiveDate: '2027-01-01' });
      view.subscriptionRequested.emit();
      await fixture.whenStable();
      expect(dialog.open).toHaveBeenCalledWith(SubscriptionDialogPresentationComponent, { maxWidth: '95vw' });
      expect(store.recordAnswer).toHaveBeenCalledWith({ result: 'souscrit', contractNumber: 'C-42', effectiveDate: '2027-01-01' });
    });

    it('souscription abandonnée : rien n’est enregistré', async () => {
      const { fixture, view } = await setup(dossier(), undefined);
      view.subscriptionRequested.emit();
      await fixture.whenStable();
      expect(store.recordAnswer).not.toHaveBeenCalled();
    });
  });

  it('message de réussite affiché puis effacé', async () => {
    const { fixture } = await setup();
    store.successMessage.set('Proposition envoyée.');
    await fixture.whenStable();
    expect(snackBar.open).toHaveBeenCalledWith('Proposition envoyée.', undefined, { duration: 4000 });
    expect(store.clearMessages).toHaveBeenCalled();
  });
});
