import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { Insurer } from '@shared';
import { ExtranetReliabilityStore } from '../../../store/extranet-reliability.store';
import { SettingsStore } from '../../../store/settings.store';
import { ReliabilityPanelPresentationComponent } from '../reliability-panel-presentation/reliability-panel-presentation.component';
import { ReliabilityPanelContainerComponent } from './reliability-panel-container.component';

function fakeStore() {
  return {
    report: signal(null),
    period: signal(7),
    isPending: signal(true),
    error: signal<string | null>('Bilan indisponible.'),
    ensureLoaded: vi.fn(),
    load: vi.fn(),
  };
}

describe('ReliabilityPanelContainerComponent', () => {
  describe('étant donné un bilan sur 7 jours en cours de calcul, en erreur', () => {
    const insurers = [{ id: 'alpha', name: 'Alpha' }] as Insurer[];
    let store: ReturnType<typeof fakeStore>;
    let fixture: ComponentFixture<ReliabilityPanelContainerComponent>;

    const presentation = () =>
      fixture.debugElement.query(By.directive(ReliabilityPanelPresentationComponent)).componentInstance as ReliabilityPanelPresentationComponent;

    beforeEach(async () => {
      store = fakeStore();
      TestBed.configureTestingModule({
        providers: [
          { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
          { provide: ExtranetReliabilityStore, useValue: store },
          { provide: SettingsStore, useValue: { insurers: signal(insurers) } },
        ],
      });
      fixture = TestBed.createComponent(ReliabilityPanelContainerComponent);
      await fixture.whenStable();
    });

    it("doit demander le bilan à l'ouverture", () => {
      // alors
      expect(store.ensureLoaded).toHaveBeenCalledTimes(1);
    });

    it('doit transmettre les assureurs et l’état du bilan', () => {
      // étant donné
      const view = presentation();

      // alors
      expect(view.insurers()).toBe(insurers);
      expect(view.period()).toBe(7);
      expect(view.isPending()).toBe(true);
      expect(view.error()).toBe('Bilan indisponible.');
    });

    it('doit recalculer le bilan quand la période change, puis sur demande', () => {
      // étant donné
      const view = presentation();

      // quand
      view.periodChanged.emit(90);
      view.refresh.emit();

      // alors
      expect(store.load.mock.calls).toEqual([[90], []]);
    });
  });
});
