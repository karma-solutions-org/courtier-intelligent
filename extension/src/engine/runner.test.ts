import type { CanonicalData } from '@shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobContext, JobUpdate, RunState } from '../shared/messages';
import { AssureurA, mountAssureurA } from './__fixtures__/assureur-a';
import { AskAi } from './ai-fallback';
import { FormRunner } from './runner';

const QUOTE_DATA: CanonicalData = {
  'client.lastName': 'Dupont',
  'client.firstName': 'Jean',
  'client.birthDate': '1985-03-12',
  'client.email': 'jean@example.fr',
  'client.phone': '0612345678',
  'client.address.street': '1 rue de la Paix',
  'client.address.postalCode': '75002',
  'client.address.city': 'Lyon 6e',
  'vehicle.registration': 'AB-123-CD',
  'vehicle.brand': 'Renault',
  'vehicle.model': 'Clio',
  'vehicle.firstRegistrationDate': '2019-05-01',
  'vehicle.fiscalPower': 5,
  'vehicle.usage': 'prive_trajet',
  'vehicle.parkingType': 'voie_publique',
  'driver.lastName': 'Dupont',
  'driver.firstName': 'Jean',
  'driver.birthDate': '1985-03-12',
  'driver.licenseDate': '2004-07-01',
  'insuranceHistory.currentlyInsured': false,
  'insuranceHistory.previousInsurer': null,
  'insuranceHistory.bonusMalus': { value: 0.9, knowledge: 'KNOWN' },
  'insuranceHistory.claimsCount': { value: 0, knowledge: 'KNOWN' },
  'insuranceHistory.wasTerminated': false,
};

const job = (quoteData: CanonicalData = QUOTE_DATA): JobContext => ({
  dossierId: 'dossier-1',
  insurerId: 'assureur-a',
  insurerName: 'Assureur A',
  status: 'requested',
  quoteData,
  missingFields: [],
});

/** Valeur d'un champ, ou « » s'il n'est pas (encore) dans la page. */
const value = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? '';
const checked = (selector: string) => (document.querySelector(selector) as HTMLInputElement).checked;
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Attend qu'une condition devienne vraie (le remplissage d'une étape est asynchrone). */
async function until(condition: () => boolean, timeoutMs = 3000): Promise<void> {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('Délai dépassé : la condition ne s’est pas réalisée.');
    await pause(20);
  }
}

describe('FormRunner sur l’extranet de l’assureur A', () => {
  let reports: JobUpdate[];
  let states: RunState[];
  let ask: ReturnType<typeof vi.fn<AskAi>>;
  let ax: AssureurA;
  let runner: FormRunner;
  let clickedButtons: string[];

  const lastReport = () => reports.at(-1)!;
  const lastState = () => states.at(-1)!;

  const create = (options: Parameters<typeof mountAssureurA>[1] = {}, data: CanonicalData = QUOTE_DATA) => {
    ax = mountAssureurA(document, options);
    runner = new FormRunner(job(data), {
      doc: document,
      report: async update => void reports.push(update),
      publish: state => void states.push(state),
      askAi: ask,
      quietMs: 40,
      settleTimeoutMs: 1000,
    });
  };

  beforeEach(() => {
    reports = [];
    states = [];
    clickedButtons = [];
    ask = vi.fn<AskAi>(async () => '{"mappings":[]}');
    // L'extension ne doit cliquer sur AUCUN bouton de l'extranet : le courtier avance et soumet lui-même.
    document.addEventListener('click', event => {
      const target = event.target as HTMLElement;
      if (target.closest('button')) clickedButtons.push(target.textContent ?? '');
    }, true);
  });

  afterEach(() => {
    runner?.stop();
    document.body.innerHTML = '';
  });

  describe('étant donné la première étape de l’extranet', () => {
    it('doit analyser la page, remplir les champs reconnus et signaler l’avancement', async () => {
      // étant donné
      create();

      // quand
      await runner.start();

      // alors
      expect(value('nom')).toBe('Dupont');
      expect(value('naissance')).toBe('12/03/1985'); // date au format de l'extranet
      expect(value('email')).toBe('jean@example.fr');
      expect(value('email2')).toBe('jean@example.fr'); // confirmation
      expect(value('tel')).toBe('0612345678');
      expect(value('cp')).toBe('75002');
      expect(value('ville')).toBe('Lyon 6e'); // choisie dans les suggestions
      expect(reports[0]).toEqual({ status: 'analyzing' });
      expect(lastReport()).toMatchObject({ status: 'filling', currentStep: 1, totalSteps: 3, missingFields: [] });
    });

    it('doit laisser vides les champs qu’il ne connaît pas (civilité) : rien n’est rempli au hasard', async () => {
      // étant donné
      create();

      // quand
      await runner.start();

      // alors
      expect(checked('input[value="mme"]')).toBe(false);
      expect(checked('input[value="m"]')).toBe(false);
      expect(lastState().fields.find(f => f.label === 'Civilité')).toMatchObject({ status: 'unmapped', canonicalPath: null });
    });

    it('doit n’écrire rien dans les champs invisibles, cachés ou mot de passe', async () => {
      // étant donné
      create();

      // quand
      await runner.start();

      // alors
      expect(value('piege')).toBe('');
      expect((document.querySelector('input[name="mdp"]') as HTMLInputElement).value).toBe('');
      expect((document.querySelector('input[name="csrf"]') as HTMLInputElement).value).toBe('x');
    });

    it('doit publier pour le side panel le détail de chaque champ', async () => {
      // étant donné
      create();

      // quand
      await runner.start();

      // alors
      const state = lastState();
      expect(state).toMatchObject({ phase: 'filling', insurerId: 'assureur-a', dossierId: 'dossier-1', step: { current: 1, total: 3 }, aiUsed: false, missing: [] });
      expect(state.fields.find(f => f.label === 'Nom')).toMatchObject({ canonicalPath: 'client.lastName', status: 'filled', required: true, source: 'heuristic', section: 'Vos informations' });
      expect(state.assignablePaths).toContain('client.lastName');
    });

    it('doit ne jamais cliquer sur un bouton de l’extranet', async () => {
      // étant donné
      create();

      // quand
      await runner.start();

      // alors
      expect(clickedButtons).toEqual([]);
      expect(ax.step).toBe(1);
    });
  });

  describe('étant donné des champs obligatoires absents du dossier (needs_info)', () => {
    const incomplete = { ...QUOTE_DATA, 'client.address.postalCode': null, 'client.email': null, 'client.phone': null };

    it('doit écrire needs_info avec les champs manquants, et remplir tout de même le reste', async () => {
      // étant donné
      create({}, incomplete);

      // quand
      await runner.start();

      // alors
      expect(value('nom')).toBe('Dupont');
      expect(lastReport()).toMatchObject({ status: 'needs_info', currentStep: 1 });
      expect(lastReport().missingFields).toEqual([
        { canonicalPath: 'client.email', label: 'Adresse e-mail', type: 'text' },
        { canonicalPath: 'client.address.postalCode', label: 'Code postal', type: 'text' },
      ]);
      expect(lastState()).toMatchObject({ phase: 'waiting_user' });
    });

    it('doit ne pas demander un champ facultatif (téléphone), qui reste vide', async () => {
      // étant donné
      create({}, incomplete);

      // quand
      await runner.start();

      // alors
      expect(lastReport().missingFields!.map(m => m.canonicalPath)).not.toContain('client.phone');
      expect(value('tel')).toBe('');
    });

    it('doit demander le champ quand l’assuré ne sait pas, sans traiter cette réponse comme une valeur', async () => {
      // étant donné
      create({}, { ...QUOTE_DATA, 'client.birthDate': null });

      // quand
      await runner.start();

      // alors
      expect(lastReport().missingFields!.map(m => m.canonicalPath)).toContain('client.birthDate');
      expect(value('naissance')).toBe('');
    });

    it('doit reprendre quand le courtier a répondu : remplir les champs reçus et repasser en filling', async () => {
      // étant donné
      create({}, incomplete);
      await runner.start();

      // quand
      await runner.updateJob(job(QUOTE_DATA));

      // alors
      expect(value('email')).toBe('jean@example.fr');
      expect(value('cp')).toBe('75002');
      expect(lastReport()).toMatchObject({ status: 'filling', currentStep: 1, missingFields: [] });
    });

    it('doit ne pas réécrire un champ déjà rempli (le courtier a pu le corriger)', async () => {
      // étant donné
      create({}, incomplete);
      await runner.start();
      (document.getElementById('nom') as HTMLInputElement).value = 'Corrigé par le courtier';

      // quand
      await runner.updateJob(job(QUOTE_DATA));

      // alors
      expect(value('nom')).toBe('Corrigé par le courtier');
    });
  });

  describe('Tarification annulée', () => {
    it('doit s’arrêter définitivement quand le job passe à cancelled', async () => {
      // étant donné
      create({}, { ...QUOTE_DATA, 'client.email': null });
      await runner.start();
      const before = reports.length;

      // quand
      await runner.updateJob({ ...job(QUOTE_DATA), status: 'cancelled' });
      await runner.updateJob(job(QUOTE_DATA));

      // alors
      expect(states.at(-1)?.phase).toBe('cancelled');
      expect(value('email')).toBe('');
      expect(reports.length).toBe(before);
    });
  });

  describe('Parcours en plusieurs étapes', () => {
    it('doit remplir chaque étape quand le courtier passe à la suivante, et signaler currentStep', async () => {
      // étant donné
      create();
      await runner.start();

      // quand
      ax.next();
      await until(() => value('immat') === 'AB-123-CD');

      // alors
      expect(value('marque')).toBe('RENAULT');
      expect(value('modele')).toBe('Clio');
      expect(value('dmec')).toBe('2019-05-01'); // type=date : format ISO
      expect(value('cv')).toBe('5');
      expect(checked('input[value="U2"]')).toBe(true); // « Privé et trajet domicile-travail »
      expect(value('parking')).toBe('V'); // « Voie publique »
      await until(() => lastReport().currentStep === 2);
      expect(lastReport()).toMatchObject({ status: 'filling', currentStep: 2, totalSteps: 3 });
      expect(lastState().step).toEqual({ current: 2, total: 3 });
    });

    it('doit passer en awaiting_submit à la dernière étape, sans jamais soumettre', async () => {
      // étant donné
      create();
      await runner.start();

      // quand
      ax.next();
      await until(() => value('immat') === 'AB-123-CD');
      ax.next();
      await until(() => value('nom-cond') === 'Dupont');

      // alors
      expect(value('prenom-cond')).toBe('Jean');
      expect(value('naiss-cond')).toBe('12/03/1985');
      expect(value('permis')).toBe('2004-07-01');
      expect(checked('input[name="assure"][value="0"]')).toBe(true); // Non : false est une réponse
      expect(checked('input[name="resilie"][value="0"]')).toBe(true);
      expect(value('crm')).toBe('0.9');
      expect(value('sinistres')).toBe('0'); // 0 est une réponse
      expect(checked('input[name="cgu"]')).toBe(false); // conditions générales : jamais cochées
      await until(() => lastReport().status === 'awaiting_submit');

      expect(lastReport()).toMatchObject({ status: 'awaiting_submit', currentStep: 3, totalSteps: 3 });
      expect(lastState().phase).toBe('awaiting_submit');
      expect(clickedButtons).toEqual([]);
    });

    it('doit compter les étapes d’après le changement de formulaire quand il n’y a pas d’indicateur « Étape x sur y »', async () => {
      // étant donné
      create({ stepIndicator: false });
      await runner.start();
      expect(lastReport()).toMatchObject({ status: 'filling', currentStep: 1, totalSteps: null });

      // quand
      ax.next();
      await until(() => value('immat') === 'AB-123-CD');
      await until(() => lastReport().currentStep === 2);

      ax.next();
      await until(() => value('nom-cond') === 'Dupont');
      await until(() => lastReport().status === 'awaiting_submit'); // bouton « Obtenir mon tarif », pas de « Suivant »

      // alors
      expect(lastReport()).toMatchObject({ currentStep: 3, totalSteps: 3 });
    });

    it('doit attendre la fin du chargement avant de remplir la nouvelle étape', async () => {
      // étant donné
      create();
      await runner.start();

      // quand
      ax.next(); // l'extranet vide le formulaire, affiche « Chargement… », puis la nouvelle étape
      await until(() => value('immat') === 'AB-123-CD');

      // alors
      expect(document.getElementById('spinner')!.hasAttribute('hidden')).toBe(true);
      expect(reports.filter(r => r.currentStep === 2).length).toBeGreaterThan(0);
    });

    it('doit remplir un champ qui apparaît sous une réponse, sans changer d’étape', async () => {
      // étant donné
      create({}, { ...QUOTE_DATA, 'insuranceHistory.currentlyInsured': true, 'insuranceHistory.previousInsurer': 'Axa' });
      await runner.start();
      ax.next();
      await until(() => value('immat') === 'AB-123-CD');

      // quand
      ax.next();
      await until(() => value('assureur') === 'Axa');

      // alors
      expect(checked('input[name="assure"][value="1"]')).toBe(true);
      await until(() => lastReport().status === 'awaiting_submit');
      expect(lastReport().currentStep).toBe(3);
    });

    it('doit passer le job en needs_info avec la bonne étape quand un champ obligatoire manque à l’étape 2', async () => {
      // étant donné
      create({}, { ...QUOTE_DATA, 'vehicle.fiscalPower': null });
      await runner.start();

      // quand
      ax.next();
      await until(() => lastReport().status === 'needs_info');

      // alors
      expect(lastReport()).toMatchObject({ currentStep: 2 });
      expect(lastReport().missingFields).toEqual([{ canonicalPath: 'vehicle.fiscalPower', label: 'Puissance fiscale (CV)', type: 'number' }]);
    });
  });

  describe('Repli sur l’IA', () => {
    it('doit ne pas appeler l’IA quand les synonymes suffisent', async () => {
      // étant donné
      create();

      // quand
      await runner.start();

      // alors
      expect(ask).not.toHaveBeenCalled();
      expect(lastState().aiUsed).toBe(false);
    });

    it('doit demander à l’IA les champs incertains, valider sa réponse, puis remplir', async () => {
      // étant donné
      ask.mockImplementation(async request => {
        const key = (JSON.parse(request.messages[0].content).fields as { key: string; label: string }[]).find(f => f.label === 'Votre numéro direct')!.key;
        return JSON.stringify({ mappings: [{ key, canonicalPath: 'client.phone', confidence: 0.8 }] });
      });
      create({ obscurePhoneLabel: true });

      // quand
      await runner.start();

      // alors
      expect(ask).toHaveBeenCalledOnce();
      expect(value('tel')).toBe('0612345678');
      expect(lastState().aiUsed).toBe(true);
      expect(lastState().fields.find(f => f.label === 'Votre numéro direct')).toMatchObject({ canonicalPath: 'client.phone', source: 'ai', status: 'filled' });
    });

    it('doit n’envoyer à l’IA aucune valeur du dossier', async () => {
      // étant donné
      create({ obscurePhoneLabel: true });

      // quand
      await runner.start();

      // alors
      const sent = JSON.stringify(ask.mock.calls);
      for (const secret of ['Dupont', 'jean@example.fr', '0612345678', 'AB-123-CD', '75002']) expect(sent).not.toContain(secret);
    });

    it('doit ne rien remplir quand la réponse de l’IA est invalide (chemin inventé)', async () => {
      // étant donné
      ask.mockResolvedValue('{"mappings":[{"key":"text:num1","canonicalPath":"client.shoeSize","confidence":1}]}');
      create({ obscurePhoneLabel: true });

      // quand
      await runner.start();

      // alors
      expect(value('tel')).toBe('');
      expect(lastState().fields.find(f => f.label === 'Votre numéro direct')).toMatchObject({ canonicalPath: null, status: 'unmapped' });
    });

    it('doit remplir quand même le reste du formulaire quand l’IA est en panne', async () => {
      // étant donné
      ask.mockRejectedValue(new Error('quota dépassé'));
      create({ obscurePhoneLabel: true });

      // quand
      await runner.start();

      // alors
      expect(value('nom')).toBe('Dupont');
      expect(value('tel')).toBe('');
      expect(lastReport().status).toBe('filling');
      // Le message de l'échec est affiché dans le side panel.
      expect(lastState().message).toBe('quota dépassé');
    });

    it('doit ne pas redemander à l’IA pour le même formulaire', async () => {
      // étant donné
      create({ obscurePhoneLabel: true });

      // quand
      await runner.start();
      await runner.refill();
      await runner.refill();

      // alors
      expect(ask).toHaveBeenCalledOnce();
    });
  });

  describe('Correction manuelle (side panel)', () => {
    it('doit remplir un champ non trouvé quand le courtier l’associe à un chemin du dossier', async () => {
      // étant donné
      create({ obscurePhoneLabel: true });
      await runner.start();
      const phone = lastState().fields.find(f => f.label === 'Votre numéro direct')!;
      expect(phone.status).toBe('unmapped');

      // quand
      await runner.manualMap(phone.key, 'client.phone');

      // alors
      expect(value('tel')).toBe('0612345678');
      expect(lastState().fields.find(f => f.key === phone.key)).toMatchObject({ canonicalPath: 'client.phone', source: 'manual', confidence: 1, status: 'filled' });
    });

    it('doit refuser un chemin incompatible avec le champ, ou absent du dossier, ou hors liste', async () => {
      // étant donné
      create({ obscurePhoneLabel: true });
      await runner.start();
      const phone = lastState().fields.find(f => f.label === 'Votre numéro direct')!;

      // quand
      await runner.manualMap(phone.key, 'client.lastName'); // champ téléphone ≠ nom
      await runner.manualMap(phone.key, 'driver.profession'); // pas dans le dossier
      await runner.manualMap(phone.key, 'client.shoeSize' as never); // hors liste fermée

      // alors
      expect(value('tel')).toBe('');
      expect(lastState().message).toContain('ne peut pas recevoir');
    });

    it('doit retirer un mapping automatique quand le courtier choisit « ne pas remplir » (null)', async () => {
      // étant donné
      create();
      await runner.start();
      const city = lastState().fields.find(f => f.label === 'Adresse')!;
      (document.getElementById('adresse') as HTMLInputElement).value = '';

      // quand
      await runner.manualMap(city.key, null);

      // alors
      expect(lastState().fields.find(f => f.key === city.key)).toMatchObject({ canonicalPath: null, source: 'manual', status: 'unmapped' });
    });

    it('doit faire primer la correction manuelle sur l’IA', async () => {
      // étant donné
      ask.mockResolvedValue('{"mappings":[]}');
      create({ obscurePhoneLabel: true });
      await runner.start();
      const phone = lastState().fields.find(f => f.label === 'Votre numéro direct')!;
      await runner.manualMap(phone.key, 'client.phone');

      // quand
      await runner.refill();

      // alors
      expect(lastState().fields.find(f => f.key === phone.key)).toMatchObject({ source: 'manual' });
    });
  });

  describe('Refus de l’extranet', () => {
    it('doit signaler un champ que l’extranet n’a pas accepté (code postal trop long)', async () => {
      // étant donné
      create({}, { ...QUOTE_DATA, 'client.address.postalCode': '750020' });

      // quand
      await runner.start();

      // alors
      const field = lastState().fields.find(f => f.label === 'Code postal')!;
      expect(field.status).toBe('failed');
      expect(field.reason).toContain('longueur maximale');
      expect(value('cp')).toBe('');
    });
  });

  describe('Arrêt', () => {
    it('doit ne plus surveiller la page après stop()', async () => {
      // étant donné
      create();
      await runner.start();
      runner.stop();
      const before = reports.length;

      // quand
      ax.next();
      await pause(300);

      // alors
      expect(value('immat')).toBe('');
      expect(reports.length).toBe(before);
    });
  });
});
