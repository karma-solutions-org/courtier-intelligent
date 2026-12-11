import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { Insurer } from '@shared';
import { ExtranetReliabilityStore } from '../../../store/extranet-reliability.store';
import { SettingsStore } from '../../../store/settings.store';
import { ReliabilityPanelPresentationComponent } from '../reliability-panel-presentation/reliability-panel-presentation.component';
import { ReliabilityPanelContainerComponent } from './reliability-panel-container.component';

describe('ReliabilityPanelContainerComponent', () => {
  it("demande le bilan à l'ouverture, transmet son état, et recalcule sur demande", async () => {
    const insurers = [{ id: 'alpha', name: 'Alpha' }] as Insurer[];
    const store = {
      report: signal(null),
      period: signal(7),
      isPending: signal(true),
      error: signal<string | null>('Bilan indisponible.'),
      ensureLoaded: vi.fn(),
      load: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: ExtranetReliabilityStore, useValue: store },
        { provide: SettingsStore, useValue: { insurers: signal(insurers) } },
      ],
    });
    const fixture = TestBed.createComponent(ReliabilityPanelContainerComponent);
    await fixture.whenStable();
    expect(store.ensureLoaded).toHaveBeenCalledTimes(1);

    const view = fixture.debugElement.query(By.directive(ReliabilityPanelPresentationComponent)).componentInstance as ReliabilityPanelPresentationComponent;
    expect(view.insurers()).toBe(insurers);
    expect(view.period()).toBe(7);
    expect(view.isPending()).toBe(true);
    expect(view.error()).toBe('Bilan indisponible.');

    view.periodChanged.emit(90);
    view.refresh.emit();
    expect(store.load.mock.calls).toEqual([[90], []]);
  });
});
