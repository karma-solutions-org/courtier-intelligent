import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { ComparisonService } from './comparison.service';

describe('ComparisonService', () => {
  it("doit transmettre l'offre retenue et sa justification à la function de décision quand le courtier décide", async () => {
    // étant donné
    const backend = new FakeBackendProvider().givenResponse('dossiers-decider', { status: 'decision' });
    TestBed.configureTestingModule({ providers: [{ provide: BackendProvider, useValue: backend }] });

    // quand
    const result = await firstValueFrom(TestBed.inject(ComparisonService).decide('d1', 'alpha', 'Meilleur prix'));

    // alors
    expect(result).toEqual({ status: 'decision' });
    expect(backend.calls).toEqual([
      { name: 'dossiers-decider', data: { dossierId: 'd1', insurerId: 'alpha', justification: 'Meilleur prix' } },
    ]);
  });
});
