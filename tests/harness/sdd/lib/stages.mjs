// The five SDD stages as data: which skill runs on which input, and what its flow and quality checks look for.
// collect.mjs uses the run control part (args, inputs, budget), analyze.mjs the expectations. No checks run here.
export const FEATURE = 'SDD-1';
export const KB = 'ShopwareDevKnowledgeBase';
export const PLUGIN = 'sw';
export const UNATTENDED = 'Run unattended: ask no questions and never wait for an answer; record any gap as an open question.';
// The text the free-shipping brief asks for on a product page.
export const NOTE = ['Free shipping on orders over 50 EUR', 'Kostenloser Versand ab 50 EUR Bestellwert'];
// Everything a stage may touch; snapshotted before and restored after every run.
export const WATCH = ['specs', 'docs/project-wiki', 'custom/static-plugins', 'custom/plugins', 'tests/acceptance', 'composer.json', 'composer.lock'];
export const JUNK = [/test-results\//, /playwright-report\//, /\.phpunit/, /\.cache\//, /(^|\/)var\/cache\//];
export const MAX_ROUNDS = 3;
// The skills' own rule: Ready if and only if confidence reaches the threshold and no question is open.
export const READY = {
    prd: { status: 'Ready for specification', min: 90 },
    spec: { status: 'Ready for implementation', min: 100 },
};

const SPECIALISTS = ['sw-php-backend-developer', 'sw-storefront-developer', 'sw-admin-frontend-developer', 'sw-qa-engineer'];
export const VERIFIERS = ['sw-verify-feature-ac-tests', 'sw-verify-feature-architecture', 'sw-verify-feature-code-quality'];

export const STAGES = [
    {
        n: 1, key: 'requirements', skill: 'sw-design-requirements', budgetUsd: 3, timeoutMin: 30,
        needs: [], resume: 'prd', output: 'prd', kb: true, agents: [{ id: 'product-manager', any: ['sw-product-manager'] }], skills: [],
        args: (f, brief) => brief + '. ' + UNATTENDED,
    },
    {
        n: 2, key: 'solution', skill: 'sw-design-solution', budgetUsd: 4, timeoutMin: 40,
        needs: ['prd'], resume: 'spec', output: 'spec', kb: true, agents: [{ id: 'shopware-architect', any: ['sw-shopware-architect'] }], skills: [],
        args: (f) => f.prd + '. ' + UNATTENDED,
    },
    {
        n: 3, key: 'implementation', skill: 'sw-implement-feature', budgetUsd: 25, timeoutMin: 120,
        needs: ['prd', 'spec'], output: 'plugin', agents: [{ id: 'specialist', any: SPECIALISTS }], skills: ['sw-verify-feature'],
        args: (f) => f.spec + '. ' + UNATTENDED,
    },
    {
        n: 4, key: 'verification', skill: 'sw-verify-feature', budgetUsd: 7, timeoutMin: 60,
        needs: ['prd', 'spec', 'plugin'], fixtureExclude: /-verification\.md$/, output: 'verification', agents: [{ id: 'verifiers', each: VERIFIERS }], skills: VERIFIERS,
        args: (f) => f.spec + '. ' + UNATTENDED,
    },
    {
        n: 5, key: 'documentation', skill: 'sw-document-feature', budgetUsd: 4, timeoutMin: 30,
        needs: ['prd', 'spec', 'plugin', 'verification'], output: 'wiki', agents: [], skills: [],
        args: (f) => f.spec + ' ' + UNATTENDED,
    },
];

// The KB tools that return knowledge. kb_status and list_docs do not show that the KB was used.
export const KB_LOOKUPS = ['grep_docs', 'read_doc'];

export const SDD_SKILLS = STAGES.map((s) => s.skill);

// The feature's artefacts among project-relative paths, found by the fixed ticket key.
export function featureFiles(paths) {
    const files = paths.filter((p) => p.startsWith('specs/' + FEATURE + '-') && p.endsWith('.md'));
    return {
        prd: files.find((f) => !/-(spec|verification|adr-.+)\.md$/.test(f)) ?? null,
        spec: files.find((f) => f.endsWith('-spec.md')) ?? null,
        verification: files.find((f) => f.endsWith('-verification.md')) ?? null,
    };
}
