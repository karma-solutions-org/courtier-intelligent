import { beforeEach, describe, expect, it } from 'vitest';
import { analyzeForm, FormField } from './analyzer';
import { dateFormatOf, fillField, formatDate, matchOption, registrationFor, matchVersion } from './filler';

/** Monte un formulaire et renvoie le champ analysé, ses éléments et la liste des événements reçus. */
function setup(html: string) {
  document.body.innerHTML = html;
  const { fields, elements } = analyzeForm(document);
  const events: string[] = [];
  for (const type of ['focus', 'input', 'change', 'blur', 'click']) {
    document.body.addEventListener(type, event => events.push(`${type}:${(event.target as HTMLElement).getAttribute('name') ?? ''}`), true);
  }
  const fill = (index: number, value: string | number | boolean, options: { date?: boolean } = {}) =>
    fillField(fields[index], elements.get(fields[index].key)!, value, { suggestionTimeoutMs: 200, ...options });
  return { fields, elements, events, fill };
}

describe('Champs de texte', () => {
  it('doit écrire la valeur et émettre focus, input, change et blur, comme une saisie réelle', async () => {
    // étant donné
    const { fill, events } = setup('<label for="n">Nom</label><input id="n" name="nom" />');

    // quand
    const result = await fill(0, 'Dupont');

    // alors
    expect(result).toEqual({ fieldKey: expect.any(String), status: 'filled' });
    expect((document.getElementById('n') as HTMLInputElement).value).toBe('Dupont');
    expect(events).toEqual(expect.arrayContaining(['focus:nom', 'input:nom', 'change:nom', 'blur:nom']));
    expect(events.indexOf('input:nom')).toBeLessThan(events.indexOf('change:nom'));
    expect(events.indexOf('change:nom')).toBeLessThan(events.indexOf('blur:nom'));
  });

  it('doit prévenir un framework qui suit les saisies (React, Angular) : il lit la valeur dans l’événement input', async () => {
    // étant donné
    const { fill } = setup('<label for="n">Nom</label><input id="n" name="nom" />');
    let seen = '';
    document.getElementById('n')!.addEventListener('input', e => (seen = (e.target as HTMLInputElement).value));

    // quand
    await fill(0, 'Dupont');

    // alors
    expect(seen).toBe('Dupont');
  });

  it('doit remplir un textarea', async () => {
    // étant donné
    const { fill } = setup('<label for="t">Remarques</label><textarea id="t" name="t"></textarea>');

    // quand
    const result = await fill(0, 'RAS');

    // alors
    expect(result.status).toBe('filled');
    expect((document.getElementById('t') as HTMLTextAreaElement).value).toBe('RAS');
  });

  it('doit remplir un nombre, y compris 0', async () => {
    // étant donné
    const { fill } = setup('<label for="n">CV</label><input id="n" name="cv" type="number" />');

    // quand
    const zero = await fill(0, 0);

    // alors
    expect(zero.status).toBe('filled');
    expect((document.getElementById('n') as HTMLInputElement).value).toBe('0');

    // quand
    const decimal = await fill(0, 5.5);

    // alors
    expect(decimal.status).toBe('filled');
    expect((document.getElementById('n') as HTMLInputElement).value).toBe('5.5');
  });

  it('doit signaler ce que l’extranet a refusé (masque de saisie, longueur maximale) au lieu de le croire rempli', async () => {
    // étant donné
    const { fill } = setup('<label for="c">Code postal</label><input id="c" name="cp" maxlength="5" />');

    // quand
    const result = await fill(0, '750020');

    // alors
    expect(result.status).toBe('failed');
    expect(result.reason).toContain('longueur maximale');
  });

  it('doit refuser un oui/non dans un champ de texte, et un texte dans un champ numérique', async () => {
    // étant donné
    const { fill } = setup('<label for="a">Nom</label><input id="a" name="a" /><label for="b">CV</label><input id="b" name="b" type="number" />');

    // quand
    const yesNoInText = await fill(0, true);
    const textInNumber = await fill(1, 'cinq');

    // alors
    expect(yesNoInText.status).toBe('failed');
    expect(textInNumber.status).toBe('failed');
  });

  it('doit échouer proprement quand le champ a disparu de la page', async () => {
    // étant donné
    const { fill } = setup('<label for="n">Nom</label><input id="n" name="nom" />');
    document.body.innerHTML = '';

    // quand
    const result = await fill(0, 'Dupont');

    // alors
    expect(result.reason).toContain("plus dans la page");
  });
});

describe('Dates', () => {
  it('doit écrire la date ISO dans un champ type=date', async () => {
    // étant donné
    const { fill } = setup('<label for="d">Naissance</label><input id="d" name="d" type="date" />');

    // quand
    const result = await fill(0, '1985-03-12');

    // alors
    expect(result.status).toBe('filled');
    expect((document.getElementById('d') as HTMLInputElement).value).toBe('1985-03-12');
  });

  it('doit formater pour un champ texte selon son texte d’aide (JJ/MM/AAAA par défaut)', async () => {
    // étant donné
    const { fill } = setup('<label for="d">Date de naissance</label><input id="d" name="d" placeholder="JJ/MM/AAAA" />');

    // quand
    const result = await fill(0, '1985-03-12', { date: true });

    // alors
    expect(result.status).toBe('filled');
    expect((document.getElementById('d') as HTMLInputElement).value).toBe('12/03/1985');
  });

  it.each([
    ['JJ/MM/AAAA', '12/03/1985'],
    ['jj-mm-aaaa', '12-03-1985'],
    ['AAAA-MM-JJ', '1985-03-12'],
    ['JJMMAAAA', '12031985'],
    ['MM/AAAA', '03/1985'],
    ['', '12/03/1985'],
  ])('doit formater la date au format %j → %s', (placeholder, expected) => {
    // étant donné
    const field = { placeholder, pattern: null, label: 'Date', inputType: 'text' } as FormField;

    // quand
    const formatted = formatDate('1985-03-12', field);

    // alors
    expect(formatted).toBe(expected);
  });

  it('doit refuser une date invalide', async () => {
    // étant donné
    const { fill, fields } = setup('<label for="d">Naissance</label><input id="d" name="d" type="date" />');

    // quand
    const notIso = formatDate('12/03/1985', fields[0]);
    const impossible = formatDate('1985-13-45', fields[0]);
    const filled = await fill(0, 'hier');

    // alors
    expect(notIso).toBeNull();
    expect(impossible).toBeNull();
    expect(filled.status).toBe('failed');
  });

  it('doit lire le format dans le motif (pattern) ou le libellé', () => {
    // quand
    const format = dateFormatOf({ placeholder: null, pattern: '\\d{2}-\\d{2}-\\d{4}', label: 'Date (jj-mm-aaaa)' } as FormField);

    // alors
    expect(format).toBe('dd-MM-yyyy');
  });
});

describe('Listes déroulantes', () => {
  const html = `<label for="m">Marque</label><select id="m" name="marque"><option value="">Choisir…</option>
    <option value="RENAULT">Renault</option><option value="CITROEN">Citroën</option></select>`;

  it('doit sélectionner l’option par sa valeur ou son libellé, sans tenir compte de la casse ni des accents', async () => {
    // étant donné
    const { fill } = setup(html);

    // quand
    const byLabel = await fill(0, 'citroen');

    // alors
    expect(byLabel.status).toBe('filled');
    expect((document.getElementById('m') as HTMLSelectElement).value).toBe('CITROEN');

    // quand
    const byValue = await fill(0, 'RENAULT');

    // alors
    expect(byValue.status).toBe('filled');
    expect((document.getElementById('m') as HTMLSelectElement).value).toBe('RENAULT');
  });

  it('doit émettre input et change', async () => {
    // étant donné
    const { fill, events } = setup(html);

    // quand
    await fill(0, 'Renault');

    // alors
    expect(events).toEqual(expect.arrayContaining(['input:marque', 'change:marque']));
  });

  it('doit ne choisir aucune option au hasard quand rien ne correspond', async () => {
    // étant donné
    const { fill } = setup(html);

    // quand
    const result = await fill(0, 'Tesla');

    // alors
    expect(result.status).toBe('failed');
    expect(result.reason).toContain('Aucune option');
    expect((document.getElementById('m') as HTMLSelectElement).value).toBe('');
  });

  it('doit traduire les valeurs canoniques du questionnaire en libellés d’assureur', async () => {
    // étant donné
    const { fill } = setup(`<label for="p">Stationnement</label><select id="p" name="p"><option value="">-</option>
      <option value="G">Garage privé</option><option value="P">Parking fermé</option><option value="V">Voie publique</option></select>`);

    // quand
    await fill(0, 'voie_publique');

    // alors
    expect((document.getElementById('p') as HTMLSelectElement).value).toBe('V');

    // quand
    await fill(0, 'garage_prive');

    // alors
    expect((document.getElementById('p') as HTMLSelectElement).value).toBe('G');
  });
});

describe('Boutons radio', () => {
  const yesNo = `<fieldset><legend>Assuré actuellement ?</legend>
    <label><input type="radio" name="a" value="1"> Oui</label><label><input type="radio" name="a" value="0"> Non</label></fieldset>`;

  it('doit cocher Oui pour true et Non pour false (0 et false sont des réponses)', async () => {
    // étant donné
    const { fill } = setup(yesNo);

    // quand
    await fill(0, true);

    // alors
    expect((document.querySelector('input[value="1"]') as HTMLInputElement).checked).toBe(true);

    // quand
    await fill(0, false);

    // alors
    expect((document.querySelector('input[value="0"]') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[value="1"]') as HTMLInputElement).checked).toBe(false);
  });

  it('doit cocher par un clic (le framework reçoit input et change)', async () => {
    // étant donné
    const { fill, events } = setup(yesNo);

    // quand
    await fill(0, true);

    // alors
    expect(events).toEqual(expect.arrayContaining(['click:a', 'change:a']));
  });

  it('doit choisir un libellé d’assureur pour une valeur canonique', async () => {
    // étant donné
    const { fill } = setup(`<fieldset><legend>Usage</legend>
      <label><input type="radio" name="u" value="U1"> Privé</label>
      <label><input type="radio" name="u" value="U2"> Privé et trajet domicile-travail</label>
      <label><input type="radio" name="u" value="U3"> Professionnel</label></fieldset>`);

    // quand
    await fill(0, 'prive_trajet');

    // alors
    expect((document.querySelector('input[value="U2"]') as HTMLInputElement).checked).toBe(true);

    // quand
    await fill(0, 'professionnel');

    // alors
    expect((document.querySelector('input[value="U3"]') as HTMLInputElement).checked).toBe(true);
  });

  it('doit échouer quand aucune option ne correspond', async () => {
    // étant donné
    const { fill } = setup(yesNo);

    // quand
    const result = await fill(0, 'peut-être');

    // alors
    expect(result.status).toBe('failed');
  });
});

describe('Cases à cocher', () => {
  it('doit cocher et décocher selon le booléen, sans clic inutile', async () => {
    // étant donné
    const { fill, events } = setup('<label><input type="checkbox" name="c"> Newsletter</label>');
    const box = document.querySelector('input') as HTMLInputElement;

    // quand
    await fill(0, true);

    // alors
    expect(box.checked).toBe(true);
    const clicks = events.filter(e => e === 'click:c').length;

    // quand
    await fill(0, true);

    // alors
    expect(events.filter(e => e === 'click:c')).toHaveLength(clicks);

    // quand
    await fill(0, false);

    // alors
    expect(box.checked).toBe(false);
  });

  it('doit refuser une valeur qui n’est pas un booléen', async () => {
    // étant donné
    const { fill } = setup('<label><input type="checkbox" name="c"> Newsletter</label>');

    // quand
    const result = await fill(0, 'oui');

    // alors
    expect(result.status).toBe('failed');
  });
});

describe('Saisie assistée (autocomplete)', () => {
  const html = `<label for="v">Ville</label><input id="v" name="ville" role="combobox" aria-autocomplete="list" aria-controls="l"><ul id="l" role="listbox"></ul>`;

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('doit saisir, attendre les suggestions et cliquer celle qui correspond', async () => {
    // étant donné
    const { fill } = setup(html);
    const input = document.getElementById('v') as HTMLInputElement;
    input.addEventListener('input', () =>
      setTimeout(() => {
        document.getElementById('l')!.innerHTML = '<li role="option">Lyon 3e</li><li role="option">Lyon 6e</li>';
        document.querySelectorAll('#l li').forEach(li => li.addEventListener('click', () => (input.value = li.textContent!)));
      }, 30),
    );

    // quand
    const result = await fill(0, 'Lyon 6e');

    // alors
    expect(result.status).toBe('filled');
    expect(input.value).toBe('Lyon 6e');
  });

  it('doit garder le texte saisi quand aucune suggestion n’apparaît, mais le signaler à vérifier', async () => {
    // étant donné
    const { fill } = setup(html);

    // quand
    const result = await fill(0, 'Saint-Étienne');

    // alors
    expect(result.status).toBe('failed');
    expect((document.getElementById('v') as HTMLInputElement).value).toBe('Saint-Étienne');
  });

  it('doit se contenter de la valeur saisie dans une liste HTML5 (datalist)', async () => {
    // étant donné
    const { fill } = setup('<label for="v">Ville</label><input id="v" name="ville" list="d"><datalist id="d"><option value="Lyon"></datalist>');

    // quand
    const result = await fill(0, 'Lyon');

    // alors
    expect(result.status).toBe('filled');
  });
});

describe('matchOption', () => {
  const options = [
    { value: 'a', label: 'Privé' },
    { value: 'b', label: 'Professionnel' },
    { value: 'c', label: 'Oui' },
    { value: 'd', label: 'Non' },
  ];

  it('doit ne pas confondre deux options proches', () => {
    // quand
    const professionnel = matchOption(options, 'professionnel');
    const prive = matchOption(options, 'prive');

    // alors
    expect(professionnel?.value).toBe('b');
    expect(prive?.value).toBe('a');
  });

  it('doit traduire les booléens en Oui / Non', () => {
    // quand
    const yes = matchOption(options, true);
    const no = matchOption(options, false);

    // alors
    expect(yes?.value).toBe('c');
    expect(no?.value).toBe('d');
  });

  it('doit ne rien choisir pour un booléen quand la liste n’a ni Oui ni Non', () => {
    // quand
    const option = matchOption([{ value: 'x', label: 'Peut-être' }], true);

    // alors
    expect(option).toBeNull();
  });

  it('doit ne faire correspondre une valeur inconnue à rien', () => {
    // quand
    const option = matchOption(options, 'spatial');

    // alors
    expect(option).toBeNull();
  });
});

describe('registrationFor (immatriculation avec ou sans séparateurs)', () => {
  const plate = (html: string) => {
    document.body.innerHTML = html;
    const { fields, elements } = analyzeForm(document);
    return registrationFor(fields[0], elements.get(fields[0].key)?.[0], 'CM-359-VC');
  };

  it('doit coller la plaque quand une consigne de la page le demande', () => {
    // quand
    const registration = plate('<div><div><label for="i">Immatriculation</label><input id="i" /></div><p>Saisissez votre numéro sans espace et sans tiret, ex: AA001AA</p></div>');

    // alors
    expect(registration).toBe('CM359VC');
  });

  it('doit coller la plaque quand l’exemple du champ est sans tirets', () => {
    // quand
    const registration = plate('<label for="i">Immatriculation</label><input id="i" placeholder="AA001AA" />');

    // alors
    expect(registration).toBe('CM359VC');
  });

  it('doit coller la plaque quand le champ est trop court pour les tirets', () => {
    // quand
    const registration = plate('<label for="i">Immatriculation</label><input id="i" maxlength="7" />');

    // alors
    expect(registration).toBe('CM359VC');
  });

  it('doit garder les tirets sinon', () => {
    // quand
    const registration = plate('<label for="i">Immatriculation</label><input id="i" placeholder="AB-123-CD" />');

    // alors
    expect(registration).toBe('CM-359-VC');
  });
});

describe('registrationFor : consigne éloignée du champ (cadre Zéphir)', () => {
  it('doit trouver la consigne plusieurs niveaux plus haut', () => {
    // étant donné
    document.body.innerHTML = `<section><h3>Par immatriculation</h3><div class="body"><div class="row"><div class="col"><div class="wrap">
      <input id="i" name="immat" aria-label="Immatriculation" /></div></div></div>
      <p>Saisissez votre numéro sans espace et sans tiret, ex: AA001AA</p><button>Rechercher</button></div></section>`;
    const { fields, elements } = analyzeForm(document);

    // quand
    const registration = registrationFor(fields[0], elements.get(fields[0].key)?.[0], 'CM-359-VC');

    // alors
    expect(registration).toBe('CM359VC');
  });
});

describe('matchVersion (désignation la plus proche)', () => {
  const opt = (...labels: string[]) => labels.map((label, i) => ({ value: String(i + 1), label }));
  const VERSION = '2.0 90 ch Gazole Fourgon (FLA0A6)';

  it('doit choisir la désignation qui partage cylindrée et puissance', () => {
    // étant donné
    const options = opt('1.6 DCI 120 L1H1 GRAND CONFORT', '2.0 DCI 90 L1H1 CONFORT', '2.0 DCI 115 L2H1 GRAND CONFORT');

    // quand
    const version = matchVersion(options, VERSION);

    // alors
    expect(version?.label).toBe('2.0 DCI 90 L1H1 CONFORT');
  });

  it('doit prendre la première désignation de la liste quand deux sont à égalité', () => {
    // étant donné
    const options = opt('2.0 DCI 90 L1H1 CONFORT', '2.0 DCI 90 L2H1 CONFORT');

    // quand
    const version = matchVersion(options, VERSION);

    // alors
    expect(version?.label).toBe('2.0 DCI 90 L1H1 CONFORT');
  });

  it('doit prendre la première option quand aucun nombre n’est en commun (le tarif doit sortir)', () => {
    // quand
    const version = matchVersion(opt('Sélectionner', 'FOURGON CONFORT', 'FOURGON GRAND CONFORT'), VERSION);

    // alors
    expect(version?.label).toBe('FOURGON CONFORT');
  });

  it('doit lire les nombres collés aux lettres (Zephir : « 2.5DCI »)', () => {
    // étant donné
    const options = opt('GENERATION 2.0DCI 115', 'GENERATION 2.5DCI 140 EXPRESSION', 'GENERATION 2.5DCI 140 PRIVILEGE', 'GENERATION L1H1 2.0DCI 90');

    // quand
    const version = matchVersion(options, '2.5 dCi 140 ch Gazole');

    // alors
    expect(version?.label).toBe('GENERATION 2.5DCI 140 EXPRESSION');
  });
});

describe('Extranet type Oyat : date en trois cases, adresse à suggestions', () => {
  const dateRow = (name: string, sizes = [2, 2, 4]) =>
    `<div class="row"><span>Date de naissance : *</span><span>${sizes
      .map((size, i) => `<input type="text" name="${name}${i}" maxlength="${size}" />`)
      .join('')}</span></div>`;

  it('doit regrouper jour / mois / année en un seul champ date et remplir chaque case', async () => {
    // quand
    const { fields, fill } = setup(dateRow('naiss'));

    // alors
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({ kind: 'date', inputType: 'split-dmy', label: expect.stringMatching(/date de naissance/i) });

    // quand
    const result = await fill(0, '1985-10-16');

    // alors
    expect(result).toMatchObject({ status: 'filled' });
    const values = [...document.querySelectorAll('input')].map(input => input.value);
    expect(values).toEqual(['16', '10', '1985']);
  });

  it('doit reconnaître l’ordre année / mois / jour', async () => {
    // quand
    const { fields, fill } = setup(dateRow('d', [4, 2, 2]));

    // alors
    expect(fields[0].inputType).toBe('split-ymd');

    // quand
    await fill(0, '2014-03-18');

    // alors
    expect([...document.querySelectorAll('input')].map(input => input.value)).toEqual(['2014', '03', '18']);
  });

  it('doit ne pas regrouper trois champs de texte ordinaires', () => {
    // quand
    const { fields } = setup('<p><input name="nom" /><input name="prenom" /><input name="ville" /></p>');

    // alors
    expect(fields.map(f => f.kind)).toEqual(['text', 'text', 'text']);
  });

  it('doit choisir la suggestion d’adresse proposée après la saisie', async () => {
    // étant donné
    const { fields, elements } = setup('<label for="a">Adresse</label><input id="a" name="adresse" /><ul id="s"></ul>');
    const input = document.getElementById('a') as HTMLInputElement;
    const list = document.getElementById('s')!;
    let picked = '';
    input.addEventListener('input', () => {
      list.innerHTML = '<li>225 Boulevard paul claudel 13010 Marseille</li><li>Boulevard paul claudel 13009 Marseille</li>';
      list.querySelectorAll('li').forEach(li =>
        li.addEventListener('click', () => {
          picked = li.textContent ?? '';
          input.value = picked;
        }),
      );
    });

    // quand
    const result = await fillField(fields[0], elements.get(fields[0].key)!, '225 BOULEVARD PAUL CLAUDEL', { suggest: true, suggestionTimeoutMs: 300 });

    // alors
    expect(result.status).toBe('filled');
    expect(picked).toBe('225 Boulevard paul claudel 13010 Marseille');
  });

  it('doit garder le texte saisi quand aucune suggestion n’apparaît', async () => {
    // étant donné
    const { fields, elements } = setup('<label for="a">Adresse</label><input id="a" name="adresse" />');

    // quand
    const result = await fillField(fields[0], elements.get(fields[0].key)!, '1 rue de Paris', { suggest: true, suggestionTimeoutMs: 100 });

    // alors
    expect(result.status).toBe('filled');
    expect((document.getElementById('a') as HTMLInputElement).value).toBe('1 rue de Paris');
  });
});

describe('Saisie en plusieurs cases', () => {
  const boxes = (label: string, name: string, widths: number[]) =>
    `<div><span>${label}</span><span>${widths.map((w, i) => `<input type="text" name="${name}${i}" maxlength="${w}" />`).join('')}</span></div>`;
  const values = () => [...document.querySelectorAll('input')].map(input => input.value);

  it('doit découper un téléphone en cinq cases, et repasser +33 au format national', async () => {
    // quand
    const { fields, fill } = setup(boxes('Téléphone portable', 'tel', [2, 2, 2, 2, 2]));

    // alors
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({ kind: 'text', inputType: 'segmented', segments: [2, 2, 2, 2, 2] });

    // quand
    const result = await fill(0, '+33 6 12 34 56 78');

    // alors
    expect(result).toMatchObject({ status: 'filled' });
    expect(values()).toEqual(['06', '12', '34', '56', '78']);
  });

  it('doit découper une plaque en trois cases (2/3/2), sans les tirets', async () => {
    // étant donné
    const { fill } = setup(boxes('Immatriculation', 'plaque', [2, 3, 2]));

    // quand
    const result = await fill(0, 'CM-359-VC');

    // alors
    expect(result).toMatchObject({ status: 'filled' });
    expect(values()).toEqual(['CM', '359', 'VC']);
  });

  it('doit refuser une valeur de mauvaise longueur au lieu de remplir à moitié', async () => {
    // étant donné
    const { fill } = setup(boxes('Téléphone', 'tel', [2, 2, 2, 2, 2]));

    // quand
    const result = await fill(0, '0612');

    // alors
    expect(result).toMatchObject({ status: 'failed' });
    expect(values()).toEqual(['', '', '', '', '']);
  });

  it('doit ne pas regrouper des champs longs côte à côte (nom, prénom)', () => {
    // quand
    const { fields } = setup('<p><input name="nom" maxlength="50" /><input name="prenom" maxlength="50" /></p>');

    // alors
    expect(fields.map(f => f.inputType)).toEqual(['text', 'text']);
  });
});

describe('Contrôles dessinés (rôles ARIA)', () => {
  it('doit cocher un bouton radio dessiné Oui / Non', async () => {
    // étant donné
    const { fields, fill } = setup(`
      <div role="radiogroup" aria-label="Conducteur déjà assuré">
        <div role="radio" aria-checked="false" tabindex="0">Oui</div>
        <div role="radio" aria-checked="false" tabindex="0">Non</div>
      </div>`);
    document.querySelectorAll<HTMLElement>('[role="radio"]').forEach(radio =>
      radio.addEventListener('click', () => {
        document.querySelectorAll('[role="radio"]').forEach(r => r.setAttribute('aria-checked', 'false'));
        radio.setAttribute('aria-checked', 'true');
      }),
    );

    // alors
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({ kind: 'radio', inputType: 'aria-radio', label: 'Conducteur déjà assuré' });
    expect(fields[0].options.map(o => o.label)).toEqual(['Oui', 'Non']);

    // quand
    const result = await fill(0, false);

    // alors
    expect(result).toMatchObject({ status: 'filled' });
    expect(document.querySelectorAll('[role="radio"]')[1].getAttribute('aria-checked')).toBe('true');
  });

  it('doit basculer un interrupteur dessiné', async () => {
    // étant donné
    const { fields, fill } = setup('<span id="l">Garage fermé</span><div role="switch" aria-labelledby="l" aria-checked="false"></div>');
    const toggle = document.querySelector<HTMLElement>('[role="switch"]')!;
    toggle.addEventListener('click', () => toggle.setAttribute('aria-checked', String(toggle.getAttribute('aria-checked') !== 'true')));

    // alors
    expect(fields[0]).toMatchObject({ kind: 'checkbox', inputType: 'aria-checkbox', label: 'Garage fermé' });

    // quand
    const result = await fill(0, true);

    // alors
    expect(result).toMatchObject({ status: 'filled' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
  });

  it('doit ouvrir une liste déroulante maison et choisir l’option', async () => {
    // étant donné
    const { fields, fill } = setup(`
      <span id="lbl">Usage du véhicule</span>
      <div role="combobox" aria-labelledby="lbl" aria-controls="lst" tabindex="0">Choisir</div>
      <ul role="listbox" id="lst" hidden></ul>`);
    const combo = document.querySelector<HTMLElement>('[role="combobox"]')!;
    const list = document.getElementById('lst')!;
    combo.addEventListener('click', () => {
      list.hidden = false;
      list.innerHTML = '<li role="option">Privé</li><li role="option">Domicile-travail</li><li role="option">Professionnel</li>';
      list.querySelectorAll<HTMLElement>('[role="option"]').forEach(option =>
        option.addEventListener('click', () => {
          combo.textContent = option.textContent;
          list.hidden = true;
        }),
      );
    });

    // alors
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({ kind: 'select', inputType: 'custom-select', label: 'Usage du véhicule' });

    // quand
    const result = await fill(0, 'prive_trajet');

    // alors
    expect(result).toMatchObject({ status: 'filled' });
    expect(combo.textContent).toBe('Domicile-travail');
  });
});

describe('Cases avec leur propre petit libellé', () => {
  it('doit regrouper quand même une date dont chaque case est libellée Jour / Mois / Année', () => {
    // quand
    const { fields } = setup(`<div><span>Date d'effet</span><span>
      <input aria-label="Jour" maxlength="2" /><input aria-label="Mois" maxlength="2" /><input aria-label="Année" maxlength="4" /></span></div>`);

    // alors
    expect(fields).toHaveLength(1);
    expect(fields[0].inputType).toBe('split-dmy');
    expect(fields[0].label).toBe("Date d'effet");
  });
});

describe('Liste dépendante (villes du code postal)', () => {
  it('doit attendre que la liste des villes se charge après la saisie du code postal (au keyup)', async () => {
    // étant donné
    const { fields, elements } = setup(`
      <label for="cp">Code postal</label><input id="cp" name="cp" />
      <label for="ville">Ville</label><select id="ville" name="ville"><option value="">Sélectionner une ville...</option></select>`);
    const ville = document.getElementById('ville') as HTMLSelectElement;
    document.getElementById('cp')!.addEventListener('keyup', () =>
      setTimeout(() => (ville.innerHTML += '<option value="13210">MARSEILLE</option><option value="13299">MARSEILLE CEDEX</option>'), 300),
    );

    // quand
    await fillField(fields[0], elements.get(fields[0].key)!, '13010');
    const result = await fillField(fields[1], elements.get(fields[1].key)!, 'MARSEILLE', { listTimeoutMs: 1500 });

    // alors
    expect(result.status).toBe('filled');
    expect(ville.value).toBe('13210');
  });
});

describe('Réponses en tranches (ancienneté d’assurance)', () => {
  const OYAT = ['Non, aucune assurance', 'Oui, moins de 9 mois', 'Oui, de 9 à 23 mois', 'Oui, 24 mois et plus'].map((label, i) => ({ value: String(i), label }));

  it.each([
    [0, 'Non, aucune assurance'],
    [5, 'Oui, moins de 9 mois'],
    [9, 'Oui, de 9 à 23 mois'],
    [23, 'Oui, de 9 à 23 mois'],
    [36, 'Oui, 24 mois et plus'],
  ])('doit traduire %i mois → « %s »', (months, label) => {
    // quand
    const option = matchOption(OYAT, months);

    // alors
    expect(option?.label).toBe(label);
  });

  it('doit choisir « Non, aucune assurance » pour « non »', () => {
    // quand
    const option = matchOption(OYAT, false);

    // alors
    expect(option?.label).toBe('Non, aucune assurance');
  });

  it('doit ne rien choisir au hasard pour « oui » seul', () => {
    // quand
    const option = matchOption(OYAT, true);

    // alors
    expect(option).toBeNull();
  });

  it('doit lire aussi les tranches en années (converties en mois)', () => {
    // étant donné
    const years = ['Moins de 2 ans', 'De 2 à 5 ans', '5 ans et plus'].map((label, i) => ({ value: String(i), label }));

    // quand
    const thirtyMonths = matchOption(years, 30);
    const twelveMonths = matchOption(years, 12);

    // alors
    expect(thirtyMonths?.label).toBe('De 2 à 5 ans');
    expect(twelveMonths?.label).toBe('Moins de 2 ans');
  });
});


describe('Garage Oui / Non déduit du lieu de stationnement', () => {
  const yesNo = [{ value: 'oui', label: 'Oui' }, { value: 'non', label: 'Non' }];
  it('doit choisir Oui pour un garage privé, et Non pour la voie publique', () => {
    // quand
    const garage = matchOption(yesNo, 'garage_prive');
    const street = matchOption(yesNo, 'voie_publique');

    // alors
    expect(garage?.label).toBe('Oui');
    expect(street?.label).toBe('Non');
  });
  it('doit garder son option à une vraie liste de stationnement', () => {
    // quand
    const option = matchOption([{ value: 'g', label: 'Garage privé' }, { value: 'v', label: 'Voie publique' }], 'garage_prive');

    // alors
    expect(option?.label).toBe('Garage privé');
  });
});

describe('matchOption : codes du questionnaire', () => {
  const pick = (value: string, ...labels: string[]) => matchOption(labels.map((label, i) => ({ value: `v${i}`, label })), value)?.label ?? null;

  it('doit reconnaître chaque catégorie socio-professionnelle sous les mots de l’extranet', () => {
    // étant donné
    const labels = ['Salarié', 'Agent public', 'Dirigeant de société', 'Exploitant agricole', 'Représentant', 'Demandeur d’emploi'];

    // alors
    expect(pick('fonctionnaire', ...labels)).toBe('Agent public');
    expect(pick('chef_entreprise', ...labels)).toBe('Dirigeant de société');
    expect(pick('agriculteur', ...labels)).toBe('Exploitant agricole');
    expect(pick('vrp', ...labels)).toBe('Représentant');
    expect(pick('sans_activite', ...labels)).toBe('Demandeur d’emploi');
  });

  it('doit choisir « Permis B » pour la conduite accompagnée seulement si l’extranet n’a pas d’option à part', () => {
    // alors
    expect(pick('AAC', 'Permis B', 'Permis A')).toBe('Permis B');
    expect(pick('AAC', 'Permis B', 'Conduite accompagnée')).toBe('Conduite accompagnée');
  });

  it('doit ne rien choisir quand aucune option ne correspond', () => {
    // alors
    expect(pick('ethanol', 'Essence', 'Gazole')).toBeNull();
  });
});
