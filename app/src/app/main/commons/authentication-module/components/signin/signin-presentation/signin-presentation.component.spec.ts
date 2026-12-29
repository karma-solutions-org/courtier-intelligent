import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { faker } from '@faker-js/faker';
import { page } from 'vitest/browser';
import { CredentialsModel } from '../../../models/credentials.model';
import { SigninPresentationComponent } from './signin-presentation.component';

/**
 * La page de connexion vue par le courtier : on la manipule par les libellés
 * qu'il lit, comme il le ferait.
 */
class SigninTester {
  readonly fixture = TestBed.createComponent(SigninPresentationComponent);
  readonly root = page.elementLocator(this.fixture.nativeElement);

  readonly email = this.root.getByRole('textbox', { name: 'Email' });
  readonly password = this.root.getByLabelText('Mot de passe', { exact: true });
  readonly submit = this.root.getByRole('button', { name: 'Se connecter' });
  readonly showPassword = this.root.getByRole('button', { name: 'Afficher le mot de passe' });
  readonly alert = this.root.getByRole('alert');

  /** Les identifiants émis à chaque envoi du formulaire. */
  readonly submitted: CredentialsModel[] = [];

  constructor() {
    this.fixture.componentRef.setInput('forgotPasswordUrl', '/mot-de-passe-oublie');
    this.fixture.componentRef.setInput('signupUrl', '/inscription');
    this.fixture.componentInstance.submitted.subscribe(credentials => this.submitted.push(credentials));
  }

  setInputs(inputs: { isPending?: boolean; error?: string | null }): void {
    for (const [name, value] of Object.entries(inputs)) {
      this.fixture.componentRef.setInput(name, value);
    }
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.email.fill(email);
    await this.password.fill(password);
    await this.submit.click();
  }
}

describe('SigninPresentationComponent', () => {
  let tester: SigninTester;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
    tester = new SigninTester();
  });

  it('doit émettre les identifiants saisis quand le courtier se connecte', async () => {
    // étant donné
    const email = faker.internet.email();
    const password = faker.internet.password();

    // quand
    await tester.signIn(email, password);

    // alors
    expect(tester.submitted).toEqual([{ email, password }]);
  });

  it('doit signaler les champs obligatoires sans rien émettre quand le formulaire est envoyé vide', async () => {
    // quand
    await tester.submit.click();

    // alors
    await expect.element(tester.root.getByText("L'email est obligatoire")).toBeVisible();
    await expect.element(tester.root.getByText('Le mot de passe est obligatoire')).toBeVisible();
    expect(tester.submitted).toEqual([]);
  });

  it('doit refuser un email mal formé', async () => {
    // quand
    await tester.signIn('pas-un-email', faker.internet.password());

    // alors
    await expect.element(tester.root.getByText("L'email n'est pas valide")).toBeVisible();
    expect(tester.submitted).toEqual([]);
  });

  it("doit afficher l'erreur renvoyée par le serveur", async () => {
    // quand
    tester.setInputs({ error: 'Email ou mot de passe incorrect.' });

    // alors
    await expect.element(tester.alert).toHaveTextContent('Email ou mot de passe incorrect.');
  });

  it('doit bloquer le bouton pendant la connexion', async () => {
    // quand
    tester.setInputs({ isPending: true });

    // alors
    await expect.element(tester.root.getByRole('button', { name: 'Traitement en cours' })).toBeDisabled();
  });

  it('doit afficher le mot de passe quand le courtier le demande', async () => {
    // étant donné
    await tester.password.fill('secret123');

    // quand
    await tester.showPassword.click();

    // alors
    await expect.element(tester.password).toHaveAttribute('type', 'text');
  });

  it("doit proposer le mot de passe oublié et l'inscription", async () => {
    // alors
    await expect.element(tester.root.getByRole('link', { name: 'Mot de passe oublié ?' })).toHaveAttribute(
      'href',
      '/mot-de-passe-oublie',
    );
    await expect.element(tester.root.getByRole('link', { name: "Pas encore de compte ? S'inscrire" })).toHaveAttribute(
      'href',
      '/inscription',
    );
  });
});
