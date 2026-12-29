import { describe, expect, it } from 'vitest';
import { describeJob, JobSnapshot, pickCurrentJob } from './jobs';

const job = (insurerId: string, data: JobSnapshot['data'], dossierId = 'd1'): JobSnapshot => ({ dossierId, insurerId, data });

describe('pickCurrentJob', () => {
  it('doit prendre le job en cours le plus récent (la liste arrive du plus récent au plus ancien)', () => {
    // quand
    const current = pickCurrentJob([
      job('b', { status: 'filling', currentStep: 2, totalSteps: 6, dossierReference: '2026-000007' }, 'd2'),
      job('a', { status: 'analyzing' }),
    ]);

    // alors
    expect(current).toMatchObject({ dossierId: 'd2', insurerId: 'b', status: 'filling', currentStep: 2, totalSteps: 6, dossierReference: '2026-000007' });
  });

  it('doit ignorer les jobs terminés ou en échec', () => {
    // alors
    expect(pickCurrentJob([job('a', { status: 'captured' }), job('b', { status: 'failed', error: 'Page introuvable' })])).toBeNull();
    expect(pickCurrentJob([job('a', { status: 'captured' }), job('b', { status: 'needs_info' })])?.insurerId).toBe('b');
  });

  it('doit retenir tous les statuts en cours', () => {
    // alors
    for (const status of ['requested', 'analyzing', 'needs_info', 'filling', 'awaiting_submit'] as const) {
      expect(pickCurrentJob([job('a', { status })])?.status).toBe(status);
    }
  });

  it('doit ne rien retenir sans job, ou sans statut lisible', () => {
    // alors
    expect(pickCurrentJob([])).toBeNull();
    expect(pickCurrentJob([job('a', {})])).toBeNull();
  });

  it('doit compléter le nom de l’assureur quand il est connu, et garder null sinon', () => {
    // alors
    expect(pickCurrentJob([job('a', { status: 'filling' })], new Map([['a', 'Assureur A']]))?.insurerName).toBe('Assureur A');
    expect(pickCurrentJob([job('a', { status: 'filling' })])?.insurerName).toBeNull();
  });

  it('doit laisser null une progression absente (pas de 0 inventé)', () => {
    // quand
    const current = pickCurrentJob([job('a', { status: 'requested' })])!;

    // alors
    expect(current.currentStep).toBeNull();
    expect(current.totalSteps).toBeNull();
    expect(current.error).toBeNull();
  });
});

describe('describeJob', () => {
  const base = { dossierId: 'd1', insurerId: 'a', insurerName: 'Assureur A', dossierReference: '2026-000007', status: 'filling', currentStep: 2, totalSteps: 6, error: null } as const;

  it('doit afficher le dossier, l’assureur, le statut et l’avancement', () => {
    // alors
    expect(describeJob(base)).toEqual({ title: 'Dossier 2026-000007 · Assureur A', status: 'Remplissage en cours', progress: 'Étape 2 sur 6' });
  });

  it('doit retomber sur les identifiants quand la référence et le nom ne sont pas connus', () => {
    // alors
    expect(describeJob({ ...base, dossierReference: null, insurerName: null }).title).toBe('Dossier d1 · a');
  });

  it('doit ne pas afficher d’avancement sans total', () => {
    // alors
    expect(describeJob({ ...base, currentStep: null, totalSteps: null }).progress).toBeNull();
    expect(describeJob({ ...base, currentStep: 0, totalSteps: 0 }).progress).toBeNull();
  });

  it('doit traduire chaque statut en français', () => {
    // alors
    expect(describeJob({ ...base, status: 'needs_info' }).status).toBe('Informations manquantes');
    expect(describeJob({ ...base, status: 'awaiting_submit' }).status).toBe("À valider sur l'extranet");
  });
});
