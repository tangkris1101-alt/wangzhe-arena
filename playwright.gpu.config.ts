import { defineConfig, devices } from '@playwright/test';
import baseConfig from './playwright.config';

/**
 * Optional hardware-GPU E2E run. The default config (used by CI) forces
 * SwiftShader so it works on GPU-less runners; this config uses ANGLE with the
 * host GPU instead (D3D11 on Windows, Metal on macOS, OpenGL elsewhere).
 *
 * Usage: npm run test:e2e:gpu
 * Override the ANGLE backend with PW_ANGLE=gl|d3d11|metal.
 */
process.env.PW_GPU = '1';
const angle = process.env.PW_ANGLE ?? (process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl');

export default defineConfig({
  ...baseConfig,
  retries: 0,
  reporter: 'list',
  use: {
    ...baseConfig.use,
    launchOptions: {
      ...baseConfig.use?.launchOptions,
      args: ['--enable-gpu', '--ignore-gpu-blocklist', `--use-angle=${angle}`],
    },
  },
  projects: [
    {
      name: 'chromium-gpu',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } },
    },
  ],
});
