/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  testRegex: 'test/.*\\.e2e-spec\\.ts$',
  // 151002: aviso de ts-jest por module=nodenext; compila a CommonJS igual que nest build.
  // NestJS 12 es solo ESM: el código CommonJS lo carga con require(esm), y Jest lo
  // soporta con --experimental-vm-modules (ver el script test de package.json).
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json', diagnostics: { ignoreCodes: [151002] } }] },
  globalSetup: './test/global-setup.mjs',
  globalTeardown: './test/global-teardown.mjs',
  testTimeout: 30_000,
};
