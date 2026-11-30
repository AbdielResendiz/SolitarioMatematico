import { defineConfig } from 'vitest/config'

// Used only by `npm run simulate`. `npm test` uses the default config, whose
// default include (`*.test.ts` / `*.spec.ts`) never matches `*.sim.ts`.
export default defineConfig({
  test: {
    include: ['src/**/*.sim.ts'],
    disableConsoleIntercept: true,
  },
})
