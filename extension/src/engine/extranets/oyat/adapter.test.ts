import { describe, expect, it } from 'vitest';
import { oyatAdapter } from './adapter';

const STAR = '<img src="https://extranet.oyat-assurances.fr/ressources/images/asterisque.gif">';

describe('oyatAdapter.isRequired', () => {
  it('doit dire obligatoire quand l’image asterisque.gif est dans le label de la ligne', () => {
    // étant donné
    document.body.innerHTML = `<div class="ligne"><label for="oNom">Nom :${STAR}</label><div><input id="oNom"></div></div>`;

    // alors
    expect(oyatAdapter.isRequired(document.getElementById('oNom')!)).toBe(true);
  });

  it('doit dire facultatif quand le label n’a pas d’image', () => {
    // étant donné
    document.body.innerHTML = '<div class="ligne"><label for="oAdresse1">Adresse :</label><div><input id="oAdresse1"></div></div>';

    // alors
    expect(oyatAdapter.isRequired(document.getElementById('oAdresse1')!)).toBe(false);
  });

  it('doit traiter « Je ne la connais pas » à côté de l’immatriculation obligatoire comme une option, pas une question obligatoire', () => {
    // étant donné
    document.body.innerHTML = `<div class="ligne"><label for="oImmat">Immatriculation :${STAR}</label>
      <div><input id="oImmat" type="text"> <input id="inconnue" type="checkbox"> Je ne la connais pas</div></div>`;

    // alors
    expect(oyatAdapter.isRequired(document.getElementById('oImmat')!)).toBe(true);
    expect(oyatAdapter.isRequired(document.getElementById('inconnue')!)).toBe(false);
  });
});
