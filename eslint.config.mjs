// ESLint en formato "flat" (angular-eslint 22 ya no lee .eslintrc.json).
// Las mismas reglas que antes: las recomendadas de Angular y los prefijos de la app.
import angular from 'angular-eslint';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // reglas de Angular solo para la app: la API (NestJS) inyecta por constructor
  // y `npx eslint` desde server/ tomaba esta config y daba 37 falsos errores
  { ignores: ['server/**', 'functions/**', 'android/**', 'www/**'] },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    extends: [...angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/component-class-suffix': ['error', { suffixes: ['Page', 'Component'] }],
      '@angular-eslint/component-selector': ['error', { type: 'element', prefix: 'app', style: 'kebab-case' }],
      '@angular-eslint/directive-selector': ['error', { type: 'attribute', prefix: 'app', style: 'camelCase' }],
    },
  },
  {
    files: ['**/*.html'],
    extends: [...angular.configs.templateRecommended],
    rules: {},
  },
);
