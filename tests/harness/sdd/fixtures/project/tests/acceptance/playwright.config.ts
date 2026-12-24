import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

export default defineConfig({
    testDir: './tests',
    outputDir: './test-results',
    timeout: 90_000,
    expect: { timeout: 15_000 },
    use: {
        baseURL: process.env['APP_URL'],
        trace: 'retain-on-failure',
    },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
