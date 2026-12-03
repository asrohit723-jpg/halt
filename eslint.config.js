// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Edge Functions run on Deno, which resolves npm: specifiers itself.
    files: ['supabase/functions/**'],
    rules: { 'import/no-unresolved': ['error', { ignore: ['^npm:'] }] },
  },
]);
