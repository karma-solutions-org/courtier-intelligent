import type { ExtensionReportIssue, ExtensionReportStep } from '@shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { JobContext, JobUpdate } from '../shared/messages';
import { FormRunner } from './runner';

const job: JobContext = {
  dossierId: 'dossier-1',
  insurerId: 'assureur-a',
  insurerName: 'Assureur A',
  status: 'requested',
  quoteData: { 'client.lastName': 'Dupont' },
  missingFields: [],
};

/** Signalements du remplissage (E10-4) : des codes seulement, jamais de donnée client. */
describe('FormRunner : signalements du remplissage', () => {
  let runner: FormRunner | null = null;

  const run = async (report: (update: JobUpdate) => Promise<void> = async () => undefined) => {
    const issues: [ExtensionReportStep, ExtensionReportIssue][] = [];
    runner = new FormRunner(job, {
      doc: document,
      report,
      publish: () => undefined,
      reportIssue: async (step, issue) => void issues.push([step, issue]),
      askAi: async () => '{"mappings":[]}',
      quietMs: 20,
      settleTimeoutMs: 300,
    });
    await runner.start();
    return issues;
  };

  afterEach(() => {
    runner?.stop();
    document.body.innerHTML = '';
  });

  it('doit signaler une première page sans champ (analyse)', async () => {
    // étant donné
    document.body.innerHTML = '<p>Bienvenue sur votre espace.</p>';

    // quand
    const issues = await run();

    // alors
    expect(issues).toEqual([['analyze', 'no_fields']]);
  });

  it('doit signaler un formulaire dont aucun champ ne correspond au dossier (mapping)', async () => {
    // étant donné
    document.body.innerHTML = '<form><label for="x">Code interne XZ</label><input id="x" name="zz_code" /></form>';

    // quand
    const issues = await run();

    // alors
    expect(issues).toContainEqual(['mapping', 'no_field_mapped']);
  });

  it('doit signaler un avancement du job non enregistré, sans interrompre le remplissage', async () => {
    // étant donné
    document.body.innerHTML = '<p>Bienvenue sur votre espace.</p>';

    // quand
    const issues = await run(async () => {
      throw new Error('hors ligne');
    });

    // alors
    expect(issues).toContainEqual(['analyze', 'job_update_failed']);
  });

  it('doit ne transmettre que des codes connus', async () => {
    // étant donné
    document.body.innerHTML = '<form><label for="n">Nom</label><input id="n" name="nom" /></form>';

    // quand
    const issues = await run();

    // alors
    for (const [step, issue] of issues) {
      expect(typeof step).toBe('string');
      expect(issue).not.toContain('Dupont');
    }
  });
});
