// Sondes : chaque test décrit le comportement ATTENDU sur un extranet réel. Un test rouge = faiblesse confirmée.
import { describe, expect, it } from 'vitest';
import { analyzeForm } from '../analyzer';
import { fillField, matchOption } from '../filler';

const setup = (html: string) => {
  document.body.innerHTML = html;
  return analyzeForm(document);
};

describe('sondes : analyse', () => {
  it('doit trouver les champs d’un shadow DOM (P1)', () => {
    // étant donné
    document.body.innerHTML = '<div id="host"></div>';
    const root = document.getElementById('host')!.attachShadow({ mode: 'open' });
    root.innerHTML = '<label for="n">Nom</label><input id="n" name="nom">';

    // alors
    expect(analyzeForm(document).fields.length).toBe(1);
  });

  it('doit utiliser un label flottant placé APRÈS le champ (Material) (P2)', () => {
    // quand
    const a = setup('<div class="mat"><input name="f_123"><label>Nom</label></div>');

    // alors
    expect(a.fields[0].label).toBe('Nom');
  });

  it('doit analyser des radios en forme de boutons (input display:none + label visible) (P3)', () => {
    // quand
    const a = setup(`<p>Usage</p>
      <input type="radio" id="r1" name="usage" value="P" style="display:none"><label for="r1">Privé</label>
      <input type="radio" id="r2" name="usage" value="T" style="display:none"><label for="r2">Trajet</label>`);

    // alors
    expect(a.fields.filter(f => f.kind === 'radio').length).toBe(1);
  });

  it('doit faire un seul champ date d’une date de naissance en trois <select> (jour/mois/année) (P4)', () => {
    // étant donné
    const opts = (n: number, s = 1) => Array.from({ length: n }, (_, i) => `<option value="${i + s}">${i + s}</option>`).join('');

    // quand
    const a = setup(`<label>Date de naissance</label><div>
      <select name="naiss_jour"><option value="">JJ</option>${opts(31)}</select>
      <select name="naiss_mois"><option value="">MM</option>${opts(12)}</select>
      <select name="naiss_annee"><option value="">AAAA</option>${opts(80, 1940)}</select></div>`);

    // alors
    expect(a.fields.some(f => f.kind === 'date')).toBe(true);
  });

  it('doit donner des clés et libellés distincts, qualifiés par la section, à deux champs « Nom » de sections différentes (P5)', () => {
    // quand
    const a = setup(`<h2>Souscripteur</h2><label for="a">Nom</label><input id="a">
      <h2>Conducteur</h2><label for="b">Nom</label><input id="b">`);

    // alors
    expect(a.fields[0].section).not.toBe(a.fields[1].section);
  });

  it('doit ne PAS fusionner en un seul groupe des radios sans id de formulaire placés dans deux formulaires distincts (P6)', () => {
    // quand
    const a = setup(`<form><input type="radio" name="sexe" value="H"><input type="radio" name="sexe" value="F"></form>
      <form><input type="radio" name="sexe" value="H"><input type="radio" name="sexe" value="F"></form>`);

    // alors
    expect(a.fields.filter(f => f.kind === 'radio').length).toBe(2);
  });
});

describe('sondes : options', () => {
  it('doit faire correspondre le booléen true à « Oui, au moins un » (P7)', () => {
    // alors
    expect(matchOption([{ value: 'A', label: 'Oui, au moins un' }, { value: 'B', label: 'Non' }], true)?.value).toBe('A');
  });

  it('doit faire correspondre le nombre 2 au libellé « 2 sinistres », pas à l’option de code interne « 2 » (P8)', () => {
    // étant donné
    const o = [{ value: '1', label: 'Aucun' }, { value: '2', label: '1 sinistre' }, { value: '3', label: '2 sinistres' }];

    // alors
    expect(matchOption(o, 2)?.label).toBe('2 sinistres');
  });

  it('doit faire correspondre le nombre 15000 à l’option « 15 000 € » (P9)', () => {
    // étant donné
    const o = [{ value: 'a', label: '10 000 €' }, { value: 'b', label: '15 000 €' }];

    // alors
    expect(matchOption(o, 15000)?.value).toBe('b');
  });

  it('doit faire correspondre « OUI » malgré des valeurs en codes (P10)', () => {
    // alors
    expect(matchOption([{ value: 'Y', label: 'OUI' }, { value: 'N', label: 'NON' }], 'oui')?.value).toBe('Y');
  });
});

describe('sondes : remplissage', () => {
  it('doit accepter un téléphone qu’un masque de saisie reformate de "0612345678" en "06 12 34 56 78" (P11)', async () => {
    // étant donné
    const a = setup('<label for="t">Téléphone</label><input id="t" name="tel">');
    const el = document.getElementById('t') as HTMLInputElement;
    el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, '').replace(/(\d{2})(?=\d)/g, '$1 '); });

    // quand
    const r = await fillField(a.fields[0], a.elements.get(a.fields[0].key)!, '0612345678');

    // alors
    expect(r.status).toBe('filled');
  });

  it('doit accepter "12 000" / "1,5" (format français) dans un champ nombre (P12)', async () => {
    // étant donné
    const a = setup('<label for="v">Valeur</label><input id="v" type="number">');

    // quand
    const r = await fillField(a.fields[0], a.elements.get(a.fields[0].key)!, '12 000');

    // alors
    expect(r.status).toBe('filled');
  });

  it('doit attendre le rechargement d’une liste dépendante qui garde encore les options du parent PRÉCÉDENT (P13)', async () => {
    // étant donné
    const a = setup(`<label for="m">Modèle</label><select id="m"><option value="">--</option>
      <option value="1">Clio</option><option value="2">Megane</option><option value="3">Captur</option></select>`);
    const el = document.getElementById('m') as HTMLSelectElement;
    setTimeout(() => { el.innerHTML = '<option value="">--</option><option value="9">208</option><option value="10">308</option><option value="11">3008</option>'; }, 150);

    // quand
    const r = await fillField(a.fields[0], a.elements.get(a.fields[0].key)!, '308', { listTimeoutMs: 800 });

    // alors
    expect(r.status).toBe('filled');
  });

  it('doit ne PAS dire rempli un champ à suggestions sans suggestion correspondante (P14)', async () => {
    // étant donné
    const a = setup('<label for="c">Ville</label><input id="c" role="combobox" aria-controls="lb"><ul id="lb" role="listbox"></ul>');

    // quand
    const r = await fillField(a.fields[0], a.elements.get(a.fields[0].key)!, 'Marseille', { suggestionTimeoutMs: 100 });

    // alors
    expect(r.status).toBe('failed');
  });

  it('doit retrouver le champ quand un nouveau rendu de la SPA le remplace après l’analyse (P15)', async () => {
    // étant donné
    const a = setup('<div id="w"><label for="n">Nom</label><input id="n" name="nom"></div>');
    document.getElementById('w')!.innerHTML = '<label for="n">Nom</label><input id="n" name="nom">';

    // quand
    const r = await fillField(a.fields[0], a.elements.get(a.fields[0].key)!, 'Dupont');

    // alors
    expect(r.status).toBe('filled');
  });

  it('doit ne pas dire rempli un champ en lecture seule (datepicker) qui ignore la saisie (P16)', async () => {
    // quand
    const a = setup('<label for="d">Date d\'effet</label><input id="d" readonly placeholder="jj/mm/aaaa">');

    // alors
    expect(a.fields.length).toBe(0); // les champs en lecture seule doivent être exclus ou traités à part
  });

  it('doit ignorer un champ hors écran ou visuellement caché (piège à robots : left:-9999px, opacity 0) (P17)', () => {
    // quand
    const a = setup('<label for="h">Nom</label><input id="h" style="position:absolute;left:-9999px;opacity:0">');

    // alors
    expect(a.fields.length).toBe(0);
  });
});
