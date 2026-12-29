import { TestBed } from '@angular/core/testing';
import { ManualOfferInput } from '@shared';
import { firstValueFrom } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { DatabaseProvider } from '../../../../core/providers/database.provider';
import { StorageProvider } from '../../../../core/providers/storage.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { FakeDatabaseProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-database.provider';
import { FakeStorageProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-storage.provider';
import { PricingService } from './pricing.service';

const DOSSIER = 'ci_cabinets/c1/ci_dossiers/d1';

describe('PricingService', () => {
  let database: FakeDatabaseProvider;
  let backend: FakeBackendProvider;
  let storage: FakeStorageProvider;
  let service: PricingService;

  beforeEach(() => {
    database = new FakeDatabaseProvider();
    backend = new FakeBackendProvider();
    storage = new FakeStorageProvider();
    TestBed.configureTestingModule({
      providers: [
        { provide: DatabaseProvider, useValue: database },
        { provide: BackendProvider, useValue: backend },
        { provide: StorageProvider, useValue: storage },
      ],
    });
    service = TestBed.inject(PricingService);
  });

  describe('lectures', () => {
    it('doit suivre les jobs de tarification du dossier', async () => {
      // étant donné
      database.givenDocuments(`${DOSSIER}/ci_quoteJobs`, [{ id: 'alpha', status: 'running' }]);

      // quand
      const jobs = await firstValueFrom(service.watchJobs('c1', 'd1'));

      // alors
      expect(jobs.map((j) => j.id)).toEqual(['alpha']);
      expect(database.calls[0].path).toBe(`${DOSSIER}/ci_quoteJobs`);
    });

    it('doit suivre les offres du dossier', async () => {
      // étant donné
      database.givenDocuments(`${DOSSIER}/ci_offers`, [{ id: 'alpha' }, { id: 'beta' }]);

      // quand
      const offers = await firstValueFrom(service.watchOffers('c1', 'd1'));

      // alors
      expect(offers.map((o) => o.id)).toEqual(['alpha', 'beta']);
      expect(database.calls[0].path).toBe(`${DOSSIER}/ci_offers`);
    });
  });

  describe('functions de tarification', () => {
    it('doit lancer, annuler et compléter une tarification chez un assureur', async () => {
      // quand
      await firstValueFrom(service.launch('d1', 'alpha'));
      await firstValueFrom(service.cancel('d1', 'alpha'));
      await firstValueFrom(service.complete('d1', 'alpha', { 'vehicle.fiscalPower': 5 }));

      // alors
      expect(backend.calls).toEqual([
        { name: 'tarification-lancer', data: { dossierId: 'd1', insurerId: 'alpha' } },
        { name: 'tarification-annuler', data: { dossierId: 'd1', insurerId: 'alpha' } },
        {
          name: 'tarification-completer',
          data: { dossierId: 'd1', insurerId: 'alpha', answers: { 'vehicle.fiscalPower': 5 } },
        },
      ]);
    });

    it('doit saisir une offre à la main, avec ou sans devis joint', async () => {
      // étant donné
      const offer = { premiumAnnual: 500 } as unknown as ManualOfferInput;
      const document = { storagePath: 'q/devis.pdf', fileName: 'devis.pdf' };

      // quand
      await firstValueFrom(service.saveManualOffer('d1', 'alpha', offer, document));
      await firstValueFrom(service.saveManualOffer('d1', 'beta', offer, null));

      // alors
      expect(backend.calls.map((c) => c.data)).toEqual([
        { dossierId: 'd1', insurerId: 'alpha', offer, document },
        { dossierId: 'd1', insurerId: 'beta', offer, document: null },
      ]);
    });
  });

  it("doit n'écrire que l'état de vérification, son auteur et sa date quand le courtier valide un tarif lu par l'extension", async () => {
    // quand
    await firstValueFrom(service.validateOffer('c1', 'd1', 'alpha', 'u1'));

    // alors
    expect(database.calls).toEqual([
      {
        method: 'update',
        path: `${DOSSIER}/ci_offers/alpha`,
        data: { review: 'validated', reviewedBy: 'u1', reviewedAt: 'SERVER_TIMESTAMP' },
      },
    ]);
  });

  it('doit envoyer le devis dans Storage', async () => {
    // quand
    const url = await firstValueFrom(service.uploadQuoteDocument('q/devis.pdf', new Blob(['x'])));

    // alors
    expect(url).toBe('https://storage.test/q/devis.pdf');
    expect(storage.calls[0].method).toBe('upload');
  });
});
