import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['test/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 120_000, pool: 'forks', fileParallelism: false, env: { NODE_ENV: 'test', DISABLE_JOBS: 'true', WELCOME_BONUS_AMOUNT: '1000' } },
});
