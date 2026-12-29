import type { CanonicalPath } from '@shared';
import { describe, expect, it, vi } from 'vitest';
import { buildAiRequest, parseAiResponse, resolveWithAi } from './ai-fallback';
import type { FormField } from './analyzer';
import { Mapping } from './mapping';

const field = (key: string, overrides: Partial<FormField> = {}): FormField => ({
  key,
  kind: 'text',
  inputType: 'text',
  label: key,
  placeholder: null,
  name: null,
  id: null,
  autocomplete: null,
  required: false,
  section: null,
  order: 0,
  options: [],
  pattern: null,
  maxLength: null,
  ...overrides,
});

const ALLOWED: CanonicalPath[] = ['client.phone', 'client.email', 'client.lastName', 'vehicle.brand', 'vehicle.usage'];
const answer = (...mappings: object[]) => JSON.stringify({ mappings });

describe('buildAiRequest', () => {
  it('doit décrire la structure du formulaire et la liste fermée, sans aucune valeur du dossier', () => {
    // étant donné
    const fields = [field('a', { label: 'Votre numéro direct', inputType: 'tel', section: 'Contact' }), field('b', { kind: 'select', inputType: 'select', label: 'Usage', options: [{ value: '1', label: 'Privé' }] })];

    // quand
    const request = buildAiRequest(fields, ALLOWED);
    const payload = JSON.parse(request.messages[0].content);

    // alors
    expect(request.messages).toHaveLength(1);
    expect(request.messages[0].role).toBe('user');
    expect(payload.allowedPaths.map((p: { path: string }) => p.path)).toEqual(ALLOWED);
    expect(payload.fields[0]).toMatchObject({ key: 'a', label: 'Votre numéro direct', type: 'tel', section: 'Contact' });
    expect(payload.fields[1]).toMatchObject({ key: 'b', type: 'select (choix)', options: ['Privé'] });
    expect(request.system).toContain('LISTE FERMÉE');
    expect(request.maxTokens).toBeLessThanOrEqual(2000);
  });

  it('doit borner le nombre de champs et d’options envoyés', () => {
    // étant donné
    const many = Array.from({ length: 60 }, (_, i) => field(`f${i}`, { options: Array.from({ length: 50 }, (_, j) => ({ value: String(j), label: `o${j}` })) }));

    // quand
    const payload = JSON.parse(buildAiRequest(many, ALLOWED).messages[0].content);

    // alors
    expect(payload.fields).toHaveLength(40);
    expect(payload.fields[0].options).toHaveLength(20);
  });
});

describe('parseAiResponse : la réponse de l’IA est validée, jamais crue sur parole', () => {
  describe('étant donné un champ téléphone « a », un champ texte « b » et un select « c » demandés', () => {
    const fields = [field('a', { inputType: 'tel' }), field('b'), field('c', { kind: 'select', inputType: 'select' })];
    const parse = (text: string, used = new Set<CanonicalPath>()) => parseAiResponse(text, fields, ALLOWED, used);

    it('doit accepter une réponse correcte', () => {
      // quand
      const result = parse(answer({ key: 'a', canonicalPath: 'client.phone', confidence: 0.8 }));

      // alors
      expect(result).toEqual([{ fieldKey: 'a', canonicalPath: 'client.phone', confidence: 0.8 }]);
    });

    it('doit lire le JSON même entouré de texte ou de ```json', () => {
      // étant donné
      const text = 'Voici :\n```json\n' + answer({ key: 'b', canonicalPath: 'client.lastName', confidence: 0.7 }) + '\n```';

      // quand
      const result = parse(text);

      // alors
      expect(result).toHaveLength(1);
    });

    it('doit écarter un chemin hors de la liste fermée', () => {
      // quand
      const unknown = parse(answer({ key: 'b', canonicalPath: 'client.shoeSize', confidence: 0.9 }));
      const proto = parse(answer({ key: 'b', canonicalPath: '__proto__', confidence: 0.9 }));

      // alors
      expect(unknown).toEqual([]);
      expect(proto).toEqual([]);
    });

    it('doit écarter un chemin canonique absent des chemins du dossier', () => {
      // quand
      const result = parse(answer({ key: 'b', canonicalPath: 'driver.licenseDate', confidence: 0.9 }));

      // alors
      expect(result).toEqual([]);
    });

    it('doit écarter un champ qui n’a pas été demandé', () => {
      // quand
      const result = parse(answer({ key: 'zzz', canonicalPath: 'client.lastName', confidence: 0.9 }));

      // alors
      expect(result).toEqual([]);
    });

    it('doit écarter un chemin incompatible avec le type du champ', () => {
      // quand
      const nameOnPhone = parse(answer({ key: 'a', canonicalPath: 'client.lastName', confidence: 0.9 })); // champ téléphone ≠ nom
      const phoneOnSelect = parse(answer({ key: 'c', canonicalPath: 'client.phone', confidence: 0.9 })); // select ≠ téléphone texte

      // alors
      expect(nameOnPhone).toEqual([]);
      expect(phoneOnSelect).toEqual([]);
    });

    it('doit écarter une confiance insuffisante', () => {
      // quand
      const result = parse(answer({ key: 'b', canonicalPath: 'client.lastName', confidence: 0.3 }));

      // alors
      expect(result).toEqual([]);
    });

    it('doit écarter une confiance invalide ou absente', () => {
      // quand
      const asString = parse(answer({ key: 'b', canonicalPath: 'client.lastName', confidence: '0.9' }));
      const missing = parse(answer({ key: 'b', canonicalPath: 'client.lastName' }));

      // alors
      expect(asString).toEqual([]);
      expect(missing).toEqual([]);
    });

    it('doit plafonner une confiance trop haute', () => {
      // quand
      const result = parse(answer({ key: 'b', canonicalPath: 'client.lastName', confidence: 1 }));

      // alors
      expect(result[0].confidence).toBe(0.85);
    });

    it('doit écarter null (« aucun chemin ne convient »)', () => {
      // quand
      const result = parse(answer({ key: 'b', canonicalPath: null, confidence: 0.9 }));

      // alors
      expect(result).toEqual([]);
    });

    it('doit refuser d’attribuer une seconde fois un chemin déjà pris par un autre champ', () => {
      // étant donné
      const used = new Set<CanonicalPath>(['client.lastName']);

      // quand
      const result = parse(answer({ key: 'b', canonicalPath: 'client.lastName', confidence: 0.9 }), used);

      // alors
      expect(result).toEqual([]);
    });

    it('doit garder un seul chemin par champ, et un seul champ par chemin (le plus sûr)', () => {
      // quand
      const result = parse(
        answer(
          { key: 'b', canonicalPath: 'client.lastName', confidence: 0.7 },
          { key: 'b', canonicalPath: 'client.email', confidence: 0.9 },
          { key: 'a', canonicalPath: 'client.phone', confidence: 0.6 },
        ),
      );

      // alors
      expect(result.map(m => [m.fieldKey, m.canonicalPath])).toEqual([
        ['b', 'client.lastName'],
        ['a', 'client.phone'],
      ]);
    });

    it.each(['', 'pas du json', '{ cassé', '[]', '{"mappings": "x"}', '{"autre": []}', 'null'])('doit ne rien donner pour une réponse inutilisable (%j)', text => {
      // quand
      const result = parse(text);

      // alors
      expect(result).toEqual([]);
    });
  });
});

describe('resolveWithAi', () => {
  const mapping = (fieldKey: string, status: Mapping['status'], path: CanonicalPath | null = null): Mapping => ({
    fieldKey,
    canonicalPath: path,
    confidence: status === 'mapped' ? 0.9 : 0.5,
    status,
    source: 'heuristic',
    candidates: [],
  });

  it('doit ne demander à l’IA que les champs que les synonymes n’ont pas tranchés', async () => {
    // étant donné
    const ask = vi.fn(async () => answer({ key: 'phone', canonicalPath: 'client.phone', confidence: 0.8 }));
    const fields = [field('name'), field('phone', { inputType: 'tel' })];

    // quand
    const { mappings, used } = await resolveWithAi(fields, [mapping('name', 'mapped', 'client.lastName'), mapping('phone', 'unmapped')], ALLOWED, ask);

    // alors
    expect(used).toBe(true);
    expect(JSON.parse((ask.mock.calls[0] as unknown as [{ messages: { content: string }[] }])[0].messages[0].content).fields.map((f: { key: string }) => f.key)).toEqual(['phone']);
    expect(mappings[1]).toMatchObject({ canonicalPath: 'client.phone', status: 'mapped', source: 'ai', confidence: 0.8 });
    expect(mappings[0]).toMatchObject({ source: 'heuristic' });
  });

  it('doit ne pas appeler l’IA quand tout est reconnu', async () => {
    // étant donné
    const ask = vi.fn();

    // quand
    const result = await resolveWithAi([field('a')], [mapping('a', 'mapped', 'client.lastName')], ALLOWED, ask);

    // alors
    expect(ask).not.toHaveBeenCalled();
    expect(result.used).toBe(false);
  });

  it('doit ne pas appeler l’IA quand le dossier n’a aucun chemin', async () => {
    // étant donné
    const ask = vi.fn();

    // quand
    await resolveWithAi([field('a')], [mapping('a', 'unmapped')], [], ask);

    // alors
    expect(ask).not.toHaveBeenCalled();
  });

  it('doit respecter une correction manuelle sans appeler l’IA', async () => {
    // étant donné
    const ask = vi.fn();

    // quand
    await resolveWithAi([field('a')], [{ ...mapping('a', 'unmapped'), source: 'manual' }], ALLOWED, ask);

    // alors
    expect(ask).not.toHaveBeenCalled();
  });

  it('doit laisser les synonymes suffire quand l’IA est en panne : le remplissage continue', async () => {
    // étant donné
    const ask = vi.fn(async () => {
      throw new Error('quota dépassé');
    });
    const initial = [mapping('a', 'unmapped')];

    // quand
    const result = await resolveWithAi([field('a')], initial, ALLOWED, ask);

    // alors
    expect(result).toEqual({ mappings: initial, used: false });
  });

  it('doit laisser les champs inchangés quand la réponse n’a aucun mapping valide', async () => {
    // quand
    const result = await resolveWithAi([field('a')], [mapping('a', 'uncertain')], ALLOWED, async () => answer({ key: 'a', canonicalPath: 'inventé', confidence: 1 }));

    // alors
    expect(result.used).toBe(true);
    expect(result.mappings[0].canonicalPath).toBeNull();
  });
});
