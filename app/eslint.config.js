// @ts-check
const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

/**
 * Les interdits de PROJECT_ARCHITECTURE.md § 1, en règles quand une règle les exprime. Ils valent pour le code de
 * l'app, pas pour les tests (un spec déclare des composants hôtes inline, s'abonne, touche Firebase).
 */
const ARCHITECTURE_RULES = {
  'no-restricted-imports': [
    'error',
    {
      paths: [
        {
          name: '@ngrx/store',
          message: 'NgRx SignalStore uniquement (PROJECT_ARCHITECTURE.md § 1).',
        },
        {
          name: '@ngrx/effects',
          message: 'NgRx SignalStore uniquement (PROJECT_ARCHITECTURE.md § 1).',
        },
        {
          name: '@ngrx/router-store',
          message: 'NgRx SignalStore uniquement (PROJECT_ARCHITECTURE.md § 1).',
        },
        { name: 'zone.js', message: 'L’app est zoneless (PROJECT_ARCHITECTURE.md § 1).' },
        {
          name: '@angular/core',
          importNames: [
            'NgModule',
            'Input',
            'Output',
            'ViewChild',
            'ViewChildren',
            'ContentChild',
            'ContentChildren',
          ],
          message:
            'Composants standalone, et input() / output() / viewChild() (PROJECT_ARCHITECTURE.md § 1).',
        },
      ],
      patterns: [
        {
          group: ['@angular/fire', '@angular/fire/*'],
          message: 'Le SDK firebase, derrière core/providers/.',
        },
        {
          group: ['firebase', 'firebase/*'],
          message: 'Firebase ne s’importe que dans core/providers/ (PROJECT_ARCHITECTURE.md § 1).',
        },
      ],
    },
  ],
  '@angular-eslint/prefer-inject': 'error',
  '@angular-eslint/prefer-on-push-component-change-detection': 'error',
  '@angular-eslint/component-max-inline-declarations': ['error', { template: 0, styles: 0 }],
};

module.exports = tseslint.config(
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // L'espace insécable avant « % » ou « : » est voulu (typographie française), y compris dans les gabarits.
      'no-irregular-whitespace': ['error', { skipTemplates: true }],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.spec.ts', 'src/app/core/utils/unit-test-utils/**'],
    rules: ARCHITECTURE_RULES,
  },
  {
    // Le seul endroit qui parle au SDK firebase.
    files: ['src/app/core/providers/**/*.ts', 'src/environments/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ARCHITECTURE_RULES['no-restricted-imports'][1].paths,
          patterns: [
            {
              group: ['@angular/fire', '@angular/fire/*'],
              message: 'Le SDK firebase, pas @angular/fire.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.component.ts'],
    ignores: ['src/**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='subscribe']",
          message:
            'Pas de subscribe() manuel dans un composant : rxMethod() du store (PROJECT_ARCHITECTURE.md § 1).',
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {
      '@angular-eslint/template/prefer-control-flow': 'error',
    },
  },
);
