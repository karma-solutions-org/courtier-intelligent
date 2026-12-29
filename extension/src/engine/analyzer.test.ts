import { beforeEach, describe, expect, it } from 'vitest';
import { analyzeForm, isAuthPage } from './analyzer';
import { mountAssureurA } from './__fixtures__/assureur-a';
import { zephirAdapter } from './extranets/zephir/adapter';

describe('analyzeForm', () => {
  describe('étant donné l’étape 1 de l’extranet de l’assureur A', () => {
    beforeEach(() => {
      mountAssureurA(document);
    });

    const analysis = () => analyzeForm(document);
    const field = (label: RegExp) => analysis().fields.find(f => label.test(f.label))!;

    it('doit trouver les champs saisissables avec leur libellé, nettoyé de l’astérisque', () => {
      // quand
      const labels = analysis().fields.map(f => f.label);

      // alors
      expect(labels).toEqual([
        'Civilité',
        'Nom',
        'Prénom',
        'Date de naissance',
        'Adresse e-mail',
        'Confirmez votre e-mail',
        'Téléphone mobile',
        'Adresse',
        'Code postal',
        'Ville',
      ]);
    });

    it('doit ignorer les mots de passe, les champs cachés et les champs invisibles (pièges anti-robot)', () => {
      // quand
      const names = analysis().fields.map(f => f.name);

      // alors
      expect(names).not.toContain('mdp');
      expect(names).not.toContain('csrf');
      expect(names).not.toContain('piege');
    });

    it('doit lire le libellé par `for` et par `<label>` englobant', () => {
      // alors
      expect(field(/^Nom$/).id).toBe('nom'); // <label for>
      expect(field(/^Prénom$/).name).toBe('prenom'); // <label> englobant
    });

    it('doit lire le libellé par aria-label', () => {
      // quand
      document.body.insertAdjacentHTML('beforeend', '<input name="x" aria-label="Pays de résidence" />');

      // alors
      expect(analysis().fields.at(-1)!.label).toBe('Pays de résidence');
    });

    it('doit lire le libellé indiqué par aria-labelledby', () => {
      // quand
      document.body.insertAdjacentHTML('beforeend', '<span id="l1">Numéro</span> <span id="l2">de contrat</span><input name="c" aria-labelledby="l1 l2" />');

      // alors
      expect(analysis().fields.at(-1)!.label).toBe('Numéro de contrat');
    });

    it('doit repérer les champs obligatoires (astérisque ou attribut required)', () => {
      // alors
      expect(field(/^Nom$/).required).toBe(true);
      expect(field(/^Adresse$/).required).toBe(false);
      expect(field(/Téléphone/).required).toBe(false);
      expect(field(/Code postal/).required).toBe(true);
    });

    it('doit déterminer le type de chaque champ', () => {
      // alors
      expect(field(/^Nom$/)).toMatchObject({ kind: 'text', inputType: 'text' });
      expect(field(/e-mail$/)).toMatchObject({ kind: 'text', inputType: 'email' });
      expect(field(/Téléphone/)).toMatchObject({ kind: 'text', inputType: 'tel' });
      expect(field(/Ville/).kind).toBe('autocomplete');
    });

    it('doit regrouper les boutons radio en UN champ, avec la légende pour libellé et les options', () => {
      // quand
      const civilite = field(/Civilité/);

      // alors
      expect(civilite).toMatchObject({ kind: 'radio', key: expect.stringContaining('civilite') });
      expect(civilite.options).toEqual([
        { value: 'mme', label: 'Mme' },
        { value: 'm', label: 'M.' },
      ]);
      expect(analysis().elements.get(civilite.key)).toHaveLength(2);
    });

    it('doit retenir les attributs utiles au mapping : autocomplete, placeholder, longueur maximale', () => {
      // alors
      expect(field(/^Nom$/).autocomplete).toBe('family-name');
      expect(field(/naissance/i).placeholder).toBe('JJ/MM/AAAA');
      expect(field(/Code postal/).maxLength).toBe(5);
    });

    it('doit donner à chaque champ une clé unique et un ordre', () => {
      // quand
      const { fields } = analysis();

      // alors
      expect(new Set(fields.map(f => f.key)).size).toBe(fields.length);
      expect(fields.map(f => f.order)).toEqual(fields.map((_, index) => index));
    });

    it('doit rattacher chaque champ à sa section (dernier titre qui précède)', () => {
      // alors
      expect(field(/^Nom$/).section).toBe('Vos informations');
      expect(field(/Ville/).section).toBe('Vos informations');
    });
  });

  it('doit lire à l’étape 2 le select avec ses options (sans l’invite « Choisir »), la date, le nombre et le groupe radio sous sa légende', () => {
    // étant donné
    const ax = mountAssureurA(document);

    // quand
    ax.next();
    return new Promise<void>(resolve =>
      setTimeout(() => {
        // alors
        const { fields } = analyzeForm(document);
        const byLabel = (label: RegExp) => fields.find(f => label.test(f.label))!;

        expect(byLabel(/Marque/)).toMatchObject({ kind: 'select', required: true });
        expect(byLabel(/Marque/).options.map(o => o.label)).toEqual(['Renault', 'Peugeot', 'Citroën']);
        expect(byLabel(/mise en circulation/)).toMatchObject({ kind: 'date', inputType: 'date' });
        expect(byLabel(/Puissance fiscale/)).toMatchObject({ kind: 'number' });
        expect(byLabel(/Usage/)).toMatchObject({ kind: 'radio', section: 'Usage du véhicule' });
        expect(byLabel(/Usage/).options.map(o => o.label)).toEqual(['Privé', 'Privé et trajet domicile-travail', 'Professionnel']);
        expect(byLabel(/Marque/).section).toBe('Votre véhicule');
        resolve();
      }, 80),
    );
  });

  it('doit garder la même empreinte quand seules les valeurs saisies changent', () => {
    // étant donné
    mountAssureurA(document);
    const before = analyzeForm(document).fingerprint;

    // quand
    (document.getElementById('nom') as HTMLInputElement).value = 'Dupont';
    (document.getElementById('email') as HTMLInputElement).value = 'jean@example.fr';

    // alors
    expect(analyzeForm(document).fingerprint).toBe(before);
    expect(before).toMatch(/^v1:[0-9a-f]{14}$/);
  });

  it('doit changer d’empreinte quand le formulaire change (nouvelle étape, champ ajouté, libellé modifié)', () => {
    // étant donné
    mountAssureurA(document);
    const step1 = analyzeForm(document).fingerprint;

    // quand
    document.getElementById('content')!.insertAdjacentHTML('beforeend', '<label for="n">Nouveau</label><input id="n" name="n" />');
    const withNewField = analyzeForm(document).fingerprint;
    document.querySelector('label[for="nom"]')!.textContent = 'Nom de famille *';
    const relabelled = analyzeForm(document).fingerprint;

    // alors
    expect(new Set([step1, withNewField, relabelled]).size).toBe(3);
  });

  it('doit ne garder aucune donnée du formulaire dans son analyse (structure seulement)', () => {
    // étant donné
    mountAssureurA(document);
    (document.getElementById('nom') as HTMLInputElement).value = 'SecretDupont';

    // quand
    const serialized = JSON.stringify(analyzeForm(document).fields);

    // alors
    expect(serialized).not.toContain('SecretDupont');
  });

  it('doit ignorer les champs de recherche du site (type search, zone role=search, nom « q » ou « recherche »)', () => {
    // étant donné
    document.body.innerHTML = `
      <div role="search"><input name="s" aria-label="Chercher" /></div>
      <input type="search" name="x" />
      <input name="q" />
      <input name="recherche" placeholder="Rechercher" />
      <label for="nom">Nom</label><input id="nom" name="nom" />`;

    // quand
    const names = analyzeForm(document).fields.map(f => f.name);

    // alors
    expect(names).toEqual(['nom']);
  });

  it('doit rendre obligatoire un contrôle « ng-invalid » sans astérisque, et pas un contrôle valide (Angular, Zephir)', () => {
    // étant donné
    document.body.innerHTML = `<label for="u">Usage</label><select id="u" name="usage" formcontrolname="usage" class="ng-invalid"><option value="">--</option><option value="1">Privé</option></select>
      <label for="c">Commentaire</label><input id="c" name="commentaire" class="ng-valid" />`;

    // quand
    const { fields } = analyzeForm(document);

    // alors
    expect(fields.find(f => f.label === 'Usage')?.required).toBe(true);
    expect(fields.find(f => f.label === 'Commentaire')?.required).toBe(false);
  });

  it('doit lire un groupe de boutons bascule Oui / Non aria-pressed comme une question à choix, titrée par le texte qui le précède (Zephir, mat-button-toggle)', () => {
    // étant donné
    document.body.innerHTML = `<div><span>Garage</span><mat-button-toggle-group formcontrolname="garage" class="ng-invalid" role="group">
      <mat-button-toggle><button type="button" aria-pressed="false">Oui</button></mat-button-toggle>
      <mat-button-toggle><button type="button" aria-pressed="false">Non</button></mat-button-toggle></mat-button-toggle-group></div>`;

    // quand
    const { fields } = analyzeForm(document);

    // alors
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({ label: 'Garage', kind: 'radio', required: true });
    expect(fields[0].options.map(o => o.label)).toEqual(['Oui', 'Non']);
  });

  it('doit rendre la question obligatoire quand le groupe Oui / Non est « ng-invalid », dans un formulaire Zephir ngModel sans formcontrolname', () => {
    // étant donné
    document.body.innerHTML = `<div><p>Le véhicule est-il utilisé pour le transport de matières dangereuses ?</p>
      <mat-button-toggle-group name="matDang" class="ng-untouched ng-pristine ng-invalid" role="group">
      <mat-button-toggle><button type="button" aria-pressed="false">Oui</button></mat-button-toggle>
      <mat-button-toggle><button type="button" aria-pressed="false">Non</button></mat-button-toggle></mat-button-toggle-group></div>`;

    // quand
    const withAdapter = analyzeForm(document, zephirAdapter).fields[0];
    const withoutAdapter = analyzeForm(document).fields[0];

    // alors
    expect(withAdapter).toMatchObject({ kind: 'radio', required: true });
    // Règle propre à Zephir : sans son adaptateur, le groupe n'est pas lu comme obligatoire.
    expect(withoutAdapter.required).toBe(false);
  });

  it('doit lire la question d’un groupe Oui / Non Zephir rangé dans son propre bloc dans le <label> qui précède le bloc (pas le nom technique AUTO03)', () => {
    // étant donné
    document.body.innerHTML = `<div class="form-input"><label><span>Le véhicule est-il utilisé pour le transport de matières dangereuses ?</span></label>
      <div class="form-input"><mat-button-toggle-group role="group" required="" class="ng-invalid">
        <mat-button-toggle value="true"><button type="button" aria-pressed="false" name="AUTO03"><span><span>Oui</span></span></button></mat-button-toggle>
        <mat-button-toggle value="false"><button type="button" aria-pressed="false" name="AUTO03"><span><span>Non</span></span></button></mat-button-toggle>
      </mat-button-toggle-group><app-control-error></app-control-error></div></div>`;

    // quand
    const [field] = analyzeForm(document, zephirAdapter).fields;

    // alors
    expect(field).toMatchObject({ label: 'Le véhicule est-il utilisé pour le transport de matières dangereuses ?', required: true });
  });

  it('doit ne pas prendre « Remorque / Caravane » et ses boutons bascule comme libellé de la liste voisine (Zephir)', () => {
    // étant donné
    document.body.innerHTML = `<div><div><span>Remorque / Caravane :</span>
      <mat-button-toggle-group role="group"><button type="button" aria-pressed="true">- de 750kg</button><button type="button" aria-pressed="false">+ de 750kg</button></mat-button-toggle-group></div>
      <div><select name="csp"><option>Salarié non sédentaire</option><option>Artisan sédentaire</option></select></div></div>`;

    // quand
    const select = analyzeForm(document).fields.find(f => f.kind === 'select');

    // alors
    expect(select?.label ?? '').not.toContain('Remorque');
  });
});

describe('isAuthPage : jamais de remplissage sur une page de connexion', () => {
  it('doit reconnaître un formulaire identifiant + mot de passe', () => {
    // étant donné
    document.body.innerHTML = '<form><input name="user" /><input type="password" name="pwd" /><button>Valider</button></form>';

    // alors
    expect(isAuthPage(document)).toBe(true);
  });

  it('doit reconnaître un formulaire « login-form » sans mot de passe visible (étape identifiant seul)', () => {
    // étant donné
    document.body.innerHTML = '<form id="login-form"><input name="email" /><button>Continuer</button></form>';

    // alors
    expect(isAuthPage(document)).toBe(true);
  });

  it('doit reconnaître un formulaire « Se connecter » sans mot de passe visible (étape identifiant seul)', () => {
    // étant donné
    document.body.innerHTML = '<form><input name="email" /><button>Se connecter</button></form>';

    // alors
    expect(isAuthPage(document)).toBe(true);
  });

  it('doit ne pas prendre pour une page de connexion un questionnaire qui demande de créer un mot de passe', () => {
    // étant donné
    mountAssureurA(document);

    // alors
    expect(isAuthPage(document)).toBe(false);
  });
});
