// Live tests against a real Supabase project + Clerk instance (see
// src/features/sync/__live__). Never part of `npm test`.
const base = require('./package.json').jest;

module.exports = {
  ...base,
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/features/sync/__live__/*.test.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
};
