import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { ProposalService } from './proposal.service';

describe('ProposalService', () => {
  let backend: FakeBackendProvider;
  let service: ProposalService;

  beforeEach(() => {
    backend = new FakeBackendProvider();
    TestBed.configureTestingModule({ providers: [{ provide: BackendProvider, useValue: backend }] });
    service = TestBed.inject(ProposalService);
  });

  it("envoie la proposition par email via la function d'envoi", async () => {
    backend.givenResponse('propositions-envoyer', { status: 'proposition_envoyee' });

    expect(await firstValueFrom(service.send('d1', 'client@test.fr', 'Bonjour'))).toEqual({ status: 'proposition_envoyee' });
    expect(backend.calls).toEqual([
      { name: 'propositions-envoyer', data: { dossierId: 'd1', to: 'client@test.fr', message: 'Bonjour' } },
    ]);
  });

  it("enregistre la réponse de l'assuré avec le contrat souscrit", async () => {
    backend.givenResponse('propositions-enregistrerReponse', { status: 'souscrit' });

    await firstValueFrom(service.recordAnswer('d1', { result: 'souscrit', contractNumber: 'C-1', effectiveDate: '2027-01-01' }));

    expect(backend.calls[0]).toEqual({
      name: 'propositions-enregistrerReponse',
      data: { dossierId: 'd1', result: 'souscrit', contractNumber: 'C-1', effectiveDate: '2027-01-01' },
    });
  });
});
