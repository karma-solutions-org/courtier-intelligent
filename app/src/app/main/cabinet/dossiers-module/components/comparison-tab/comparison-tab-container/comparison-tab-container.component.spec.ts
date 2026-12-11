import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { Dossier, Offer } from '@shared';
import { of } from 'rxjs';
import { ComparisonStore } from '../../../store/comparison.store';
import { DossierStore } from '../../../store/dossier.store';
import { ComparisonColumn } from '../../comparison-table/comparison-table-presentation/comparison-table-presentation.component';
import { DecisionDialogPresentationComponent } from '../../decision-dialog/decision-dialog-presentation/decision-dialog-presentation.component';
import { ComparisonTabPresentationComponent } from '../comparison-tab-presentation/comparison-tab-presentation.component';
import { ComparisonTabContainerComponent } from './comparison-tab-container.component';

registerLocaleData(localeFr);

const column = (insurerId: string, insurerName: string): ComparisonColumn => ({
  insurerId,
  insurerName,
  offer: { premiumAnnual: 600, premiumMonthly: null, deductibles: {}, guarantees: [], gaps: [], score: 70 } as unknown as Offer,
});

function fakeStore() {
  return {
    error: signal<string | null>(null),
    loaded: signal(true),
    columns: signal([column('alpha', 'Alpha'), column('beta', 'Beta')]),
    staleNames: signal<string[]>([]),
    toReviewNames: signal<string[]>(['Beta']),
    canReopen: signal(true),
    canDecide: signal(true),
    busy: signal(false),
    successMessage: signal<string | null>(null),
    clearSuccess: vi.fn(),
    reopen: vi.fn(),
    decide: vi.fn(),
  };
}

describe('ComparisonTabContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let dialog: { open: ReturnType<typeof vi.fn> };
  let snackBar: { open: ReturnType<typeof vi.fn> };

  async function setup(dossier: Partial<Dossier> = {}, closedWith: string | undefined = undefined) {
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
            dossier: signal({ id: 'd1', status: 'comparaison', ...dossier } as Dossier),
            need: signal(null),
            guarantees: signal([]),
            insurerNames: signal(new Map([['alpha', 'Alpha']])),
          },
        },
      ],
    });
    TestBed.overrideComponent(ComparisonTabContainerComponent, {
      set: {
        providers: [
          { provide: ComparisonStore, useValue: store },
          { provide: MatDialog, useValue: dialog },
          { provide: MatSnackBar, useValue: snackBar },
        ],
      },
    });
    const fixture = TestBed.createComponent(ComparisonTabContainerComponent);
    await fixture.whenStable();
    const view = fixture.debugElement.query(By.directive(ComparisonTabPresentationComponent)).componentInstance as ComparisonTabPresentationComponent;
    return { fixture, view };
  }

  it('transmet le comparatif et la décision déjà prise', async () => {
    const decision = { insurerId: 'alpha', justification: 'Meilleur prix' };
    const { view } = await setup({ decision } as Partial<Dossier>);
    expect(view.columns().map(c => c.insurerId)).toEqual(['alpha', 'beta']);
    expect(view.toReviewNames()).toEqual(['Beta']);
    expect(view.canDecide()).toBe(true);
    expect(view.decision()).toEqual(decision);
  });

  it('rouvrir le comparatif', async () => {
    const { view } = await setup();
    view.reopen.emit();
    expect(store.reopen).toHaveBeenCalled();
  });

  describe("choix de l'offre retenue", () => {
    it('justification saisie : décision enregistrée', async () => {
      const { fixture, view } = await setup({}, 'Meilleures garanties');
      view.choose.emit(column('beta', 'Beta'));
      await fixture.whenStable();
      expect(dialog.open).toHaveBeenCalledWith(DecisionDialogPresentationComponent, {
        data: { insurerName: 'Beta', justification: null },
        maxWidth: '95vw',
      });
      expect(store.decide).toHaveBeenCalledWith({ insurerId: 'beta', justification: 'Meilleures garanties' });
    });

    it('même assureur que la décision actuelle : sa justification est reprise', async () => {
      const { view } = await setup({ decision: { insurerId: 'alpha', justification: 'Meilleur prix' } } as Partial<Dossier>);
      view.choose.emit(column('alpha', 'Alpha'));
      expect(dialog.open.mock.calls[0][1].data).toEqual({ insurerName: 'Alpha', justification: 'Meilleur prix' });
    });

    it('boîte fermée sans justification : rien n’est enregistré', async () => {
      const { fixture, view } = await setup({}, undefined);
      view.choose.emit(column('beta', 'Beta'));
      await fixture.whenStable();
      expect(store.decide).not.toHaveBeenCalled();
    });
  });

  it('message de réussite affiché puis effacé', async () => {
    const { fixture } = await setup();
    store.successMessage.set('Offre retenue enregistrée.');
    await fixture.whenStable();
    expect(snackBar.open).toHaveBeenCalledWith('Offre retenue enregistrée.', undefined, { duration: 4000 });
    expect(store.clearSuccess).toHaveBeenCalled();
  });
});
