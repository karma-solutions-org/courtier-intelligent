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

  it("doit transmettre le nom de l'assureur retenu quand il est connu", async () => {
    // étant donné
    const known = await setup();

    // alors
    expect(known.view.insurerName()).toBe('Alpha');
  });

  it("doit transmettre l'identifiant de l'assureur retenu quand son nom est inconnu", async () => {
    // étant donné
    const unknown = await setup(dossier(), undefined, new Map());

    // alors
    expect(unknown.view.insurerName()).toBe('alpha');
  });

  it('doit permettre l’envoi après la décision', async () => {
    // étant donné
    const decided = await setup(dossier({ status: 'decision' }));

    // alors
    expect(decided.view.canSend()).toBe(true);
  });

  it('doit permettre le renvoi d’une proposition déjà envoyée', async () => {
    // étant donné
    const sent = await setup(dossier({ status: 'proposition_envoyee' }));

    // alors
    expect(sent.view.canSend()).toBe(true);
  });

  it('doit ne pas permettre l’envoi avant la décision', async () => {
    // étant donné
    const early = await setup(dossier({ status: 'comparaison' }));

    // alors
    expect(early.view.canSend()).toBe(false);
  });

  it("doit proposer l'email du client comme destinataire au premier envoi", async () => {
    // étant donné
    const first = await setup();

    // alors
    expect(first.view.defaultRecipient()).toBe('lea@b.fr');
  });

  it('doit proposer le dernier destinataire utilisé', async () => {
    // étant donné
    const again = await setup(dossier({ proposal: { sentTo: 'autre@b.fr' } }));

    // alors
    expect(again.view.defaultRecipient()).toBe('autre@b.fr');
  });

  it("doit envoyer la proposition quand le courtier le demande", async () => {
    // étant donné
    const { view } = await setup();

    // quand
    view.sendRequested.emit({ to: 'lea@b.fr', message: 'Bonjour' });

    // alors
    expect(store.send).toHaveBeenCalledWith({ to: 'lea@b.fr', message: 'Bonjour' });
  });

  it('doit faire confirmer puis enregistrer le refus quand le client refuse', async () => {
    // étant donné
    const { fixture, view } = await setup(dossier(), true);

    // quand
    view.answerRequested.emit('refuse');
    await fixture.whenStable();

    // alors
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

  it('doit demander une confirmation dédiée au classement sans suite, et ne rien enregistrer quand elle est annulée', async () => {
    // étant donné
    const { fixture, view } = await setup(dossier(), false);

    // quand
    view.answerRequested.emit('sans_suite');
    await fixture.whenStable();

    // alors
    expect(dialog.open.mock.calls[0][1].data.title).toBe('Classer sans suite');
    expect(store.recordAnswer).not.toHaveBeenCalled();
  });

  it('doit enregistrer le numéro de contrat et la date d’effet quand le client souscrit', async () => {
    // étant donné
    const { fixture, view } = await setup(dossier(), { contractNumber: 'C-42', effectiveDate: '2027-01-01' });

    // quand
    view.subscriptionRequested.emit();
    await fixture.whenStable();

    // alors
    expect(dialog.open).toHaveBeenCalledWith(SubscriptionDialogPresentationComponent, { maxWidth: '95vw' });
    expect(store.recordAnswer).toHaveBeenCalledWith({ result: 'souscrit', contractNumber: 'C-42', effectiveDate: '2027-01-01' });
  });

  it('doit ne rien enregistrer quand la souscription est abandonnée', async () => {
    // étant donné
    const { fixture, view } = await setup(dossier(), undefined);

    // quand
    view.subscriptionRequested.emit();
    await fixture.whenStable();

    // alors
    expect(store.recordAnswer).not.toHaveBeenCalled();
  });

  it('doit afficher puis effacer le message de réussite quand le store en publie un', async () => {
    // étant donné
    const { fixture } = await setup();

    // quand
    store.successMessage.set('Proposition envoyée.');
    await fixture.whenStable();

    // alors
    expect(snackBar.open).toHaveBeenCalledWith('Proposition envoyée.', undefined, { duration: 4000 });
    expect(store.clearMessages).toHaveBeenCalled();
  });
});
