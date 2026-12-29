import type { ExtranetProfile, NavAction } from '@shared';
import { describe, expect, it } from 'vitest';
import type { JobContext } from '../shared/messages';
import { sameSite, entryRecovered, entryClicked, entryFailed, entryFormReached, entryRecorded, initialEntry, instructionFor, profileFrom, startRecording } from './entry-service';

const ORIGIN = 'https://zeole.zephir.fr';
const job: JobContext & { productId: string } = {
  dossierId: 'd1',
  insurerId: 'zephir',
  insurerName: 'Zeole Zephir',
  status: 'requested',
  quoteData: {},
  missingFields: [],
  productId: 'auto',
};
const action = (label: string): NavAction => ({ label, selector: null, urlPattern: '/accueil' });
const profile: ExtranetProfile = {
  insurerId: 'zephir',
  productId: 'auto',
  origin: ORIGIN,
  version: 1,
  status: 'draft',
  entry: [action('Tarificateur'), action('Auto'), action('Nouveau devis')],
};

describe('entry-service', () => {
  it('doit lancer l’apprentissage automatique quand il n’y a pas de profil', () => {
    // étant donné
    const entry = initialEntry(job, ORIGIN, null);

    // alors
    expect(instructionFor(entry)).toEqual({ mode: 'record', auto: true });
  });

  it('doit enregistrer le profil quand le formulaire est reconnu après l’apprentissage automatique', () => {
    // étant donné
    let entry = initialEntry(job, ORIGIN, null);
    entry = entryRecorded(entryRecorded(entry, action('Tarificateur')), action('Auto'));

    // quand
    const reached = entryFormReached(entry, null);

    // alors
    expect(reached.profile).toMatchObject({ version: 1, origin: ORIGIN, entry: [action('Tarificateur'), action('Auto')] });
    expect(reached.entry.mode).toBe('done');
    expect(instructionFor(reached.entry)).toEqual({ mode: 'none' });
  });

  it('doit ne rien apprendre quand le formulaire est ouvert directement (aucun clic)', () => {
    // quand
    const reached = entryFormReached(initialEntry(job, ORIGIN, null), null);

    // alors
    expect(reached.profile).toBeNull();
    expect(reached.entry.mode).toBe('done');
  });

  it('doit ne pas arrêter tout seul l’apprentissage lancé à la main', () => {
    // étant donné
    const manual = startRecording(initialEntry(job, ORIGIN, profile));

    // alors
    expect(instructionFor(manual)).toEqual({ mode: 'record', auto: false });
    expect(entryFormReached(manual, profile).entry).toBe(manual);
  });

  it('doit rejouer d’abord le premier clic du profil', () => {
    // étant donné
    const entry = initialEntry(job, ORIGIN, profile);

    // alors
    expect(instructionFor(entry)).toEqual({ mode: 'replay', action: action('Tarificateur'), index: 0, total: 3 });
  });

  it('doit ignorer un clic en double pendant le rejeu', () => {
    // étant donné
    let entry = initialEntry(job, ORIGIN, profile);

    // quand
    entry = entryClicked(entry, 0);
    entry = entryClicked(entry, 0); // doublon ignoré

    // alors
    expect(entry.index).toBe(1);
  });

  it('doit laisser remplir quand le profil a été rejoué clic par clic', () => {
    // étant donné
    let entry = initialEntry(job, ORIGIN, profile);
    entry = entryClicked(entry, 0);
    entry = entryClicked(entry, 0); // doublon ignoré

    // quand
    entry = entryClicked(entryClicked(entry, 1), 2);

    // alors
    expect(entry.mode).toBe('done');
    expect(instructionFor(entry)).toEqual({ mode: 'none' });
  });

  it('doit ne pas rejouer un profil d’une autre origine (on réapprend)', () => {
    // alors
    expect(initialEntry(job, 'https://autre.fr', profile).mode).toBe('recording');
  });

  it('doit interrompre le rejeu avec un message quand un bouton est introuvable, mais pas quand le chemin est passé', () => {
    // quand
    const entry = entryFailed(initialEntry(job, ORIGIN, profile), 0, 'not_found');

    // alors
    expect(entry.mode).toBe('failed');
    expect(entry.message).toContain('Tarificateur');
    expect(entryFailed(initialEntry(job, ORIGIN, profile), 0, 'skipped').mode).toBe('done');
  });

  it('doit attendre les clics du courtier quand l’apprentissage est lancé à la main sans profil', () => {
    // étant donné
    const entry = startRecording(initialEntry(job, ORIGIN, null));

    // alors
    expect(instructionFor(entry)).toEqual({ mode: 'record', auto: false });
  });

  it('doit apprendre un chemin (doublons ignorés) et en faire un profil versionné', () => {
    // étant donné
    let entry = startRecording(initialEntry(job, ORIGIN, null));

    // quand
    entry = entryRecorded(entryRecorded(entryRecorded(entry, action('Tarificateur')), action('Tarificateur')), action('Auto'));

    // alors
    expect(entry.actions.map(a => a.label)).toEqual(['Tarificateur', 'Auto']);
    expect(profileFrom(entry, profile)).toMatchObject({ version: 2, origin: ORIGIN, entry: [action('Tarificateur'), action('Auto')] });
    expect(profileFrom(startRecording(entry), null)).toBeNull(); // rien enregistré
  });

  describe('sameSite : chemin rejoué sur un autre sous-domaine du même extranet', () => {
    it.each([
      ['https://connexion.oyat-assurances.fr', 'https://extranet.oyat-assurances.fr', true],
      ['https://extranet.oyat-assurances.fr', 'https://extranet.oyat-assurances.fr', true],
      ['https://extranet.oyat-assurances.fr', 'https://extranet.axa.fr', false],
      ['https://oyat-assurances.fr.evil.com', 'https://extranet.oyat-assurances.fr', false],
      ['http://extranet.oyat-assurances.fr', 'https://extranet.oyat-assurances.fr', false],
      ['pas une url', 'https://extranet.oyat-assurances.fr', false],
    ])('doit dire si %s et %s sont le même extranet : %s', (a, b, expected) => {
      // alors
      expect(sameSite(a, b)).toBe(expected);
    });
  });

  describe('étant donné un chemin en cours de rejeu, passé ou interrompu : la page est observée jusqu’au formulaire', () => {
    const replaying = initialEntry(job, ORIGIN, profile);

    it('doit ne rien remplir avant le formulaire reconnu quand le chemin est passé (page différente au premier clic)', () => {
      // quand
      const skipped = entryFailed(replaying, 0, 'skipped');

      // alors
      expect(instructionFor(skipped)).toEqual({ mode: 'none', waitForForm: true });
    });

    it('doit laisser remplir quand le formulaire est reconnu après un chemin passé', () => {
      // étant donné
      const skipped = entryFailed(replaying, 0, 'skipped');

      // quand
      const reached = entryFormReached(skipped, profile).entry;

      // alors
      expect(reached.reached).toBe(true);
      expect(instructionFor(reached)).toEqual({ mode: 'none' });
    });

    it('doit aussi attendre le formulaire quand un bouton est introuvable', () => {
      // alors
      expect(instructionFor(entryFailed(replaying, 0, 'not_found'))).toEqual({ mode: 'none', waitForForm: true });
    });

    it('doit atteindre le formulaire et remplir la page quand le chemin est rejoué jusqu’au bout', () => {
      // étant donné
      let entry = replaying;

      // quand
      for (let index = 0; index < profile.entry.length; index++) entry = entryClicked(entry, index);

      // alors
      expect(entry).toMatchObject({ mode: 'done', reached: true });
      expect(instructionFor(entry)).toEqual({ mode: 'none' });
    });
  });

  describe('étant donné un premier clic impossible pendant le rejeu (entryRecovered) : jamais d’impasse', () => {
    const replaying = initialEntry(job, ORIGIN, profile);
    const catalog: ExtranetProfile = { ...profile, entry: [action('Réaliser un Devis'), action('Devis Automobile')] };

    it('doit rejouer depuis le début le chemin du catalogue quand il est différent', () => {
      // quand
      const next = entryRecovered(replaying, catalog);

      // alors
      expect(next).toMatchObject({ mode: 'replaying', index: 0, actions: catalog.entry });
      expect(instructionFor(next)).toMatchObject({ mode: 'replay', index: 0, action: action('Réaliser un Devis') });
    });

    it('doit réapprendre automatiquement sans catalogue, ou quand le catalogue a le même chemin qui vient d’échouer', () => {
      // alors
      expect(instructionFor(entryRecovered(replaying, null))).toEqual({ mode: 'record', auto: true });
      expect(instructionFor(entryRecovered({ ...replaying, actions: catalog.entry }, catalog))).toEqual({ mode: 'record', auto: true });
    });
  });
});
