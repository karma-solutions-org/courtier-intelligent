import { Dossier } from '@shared';
import { conversionRates, countByStatus, dossiersToProcess, FOLLOW_UP_DELAY_MS, proposalsToFollowUp } from './dashboard.utils';

const at = (ms: number) => ({ toMillis: () => ms });
const dossier = (overrides: Partial<Dossier>): Dossier =>
  ({ id: 'd', reference: null, assureId: 'a', productId: 'auto', assignedTo: 'u1', status: 'brouillon', proposal: null, ...overrides }) as Dossier;

describe('countByStatus', () => {
  it('doit compter chaque statut, zéro compris', () => {
    // étant donné
    const list = [dossier({ status: 'complet' }), dossier({ status: 'complet' }), dossier({ status: 'souscrit' })];

    // quand
    const counts = countByStatus(list);

    // alors
    expect(counts.complet).toBe(2);
    expect(counts.souscrit).toBe(1);
    expect(counts.brouillon).toBe(0);
  });
});

describe('dossiersToProcess', () => {
  it("doit garder mes dossiers en attente d'action, les plus anciens d'abord, et aucun sans utilisateur", () => {
    // étant donné
    const list = [
      dossier({ id: '1', status: 'decision', updatedAt: at(300) }),
      dossier({ id: '2', status: 'brouillon', updatedAt: at(100) }),
      dossier({ id: '3', status: 'proposition_envoyee' }),
      dossier({ id: '4', status: 'complet', assignedTo: 'u2' }),
    ];

    // quand
    const mine = dossiersToProcess(list, 'u1');
    const withoutUser = dossiersToProcess(list, null);

    // alors
    expect(mine.map(d => d.id)).toEqual(['2', '1']);
    expect(withoutUser).toEqual([]);
  });
});

describe('proposalsToFollowUp', () => {
  it('doit garder les propositions envoyées depuis plus de 7 jours', () => {
    // étant donné
    const now = 10 * FOLLOW_UP_DELAY_MS;
    const list = [
      dossier({ id: 'old', status: 'proposition_envoyee', proposal: { sentTo: 'x', sentAt: at(now - FOLLOW_UP_DELAY_MS - 1) } }),
      dossier({ id: 'recent', status: 'proposition_envoyee', proposal: { sentTo: 'x', sentAt: at(now - 1000) } }),
      dossier({ id: 'nodate', status: 'proposition_envoyee', proposal: { sentTo: 'x' } }),
      dossier({ id: 'none', status: 'proposition_envoyee', proposal: null }),
      dossier({ id: 'done', status: 'souscrit', proposal: { sentTo: 'x', sentAt: at(0) } }),
    ];

    // quand
    const toFollowUp = proposalsToFollowUp(list, now);

    // alors
    expect(toFollowUp.map(d => d.id)).toEqual(['old']);
  });
});

describe('conversionRates', () => {
  it('doit calculer souscrit / (souscrit + refusé + sans suite) par clé', () => {
    // étant donné
    const list = [
      dossier({ assignedTo: 'u1', status: 'souscrit' }),
      dossier({ assignedTo: 'u1', status: 'refuse' }),
      dossier({ assignedTo: 'u1', status: 'decision' }),
      dossier({ assignedTo: 'u2', status: 'souscrit' }),
      dossier({ assignedTo: 'u3', status: 'brouillon' }),
    ];

    // quand
    const rates = conversionRates(list, d => d.assignedTo);

    // alors
    expect(rates).toEqual([
      { key: 'u2', souscrit: 1, closed: 1, rate: 1 },
      { key: 'u1', souscrit: 1, closed: 2, rate: 0.5 },
    ]);
  });
});
