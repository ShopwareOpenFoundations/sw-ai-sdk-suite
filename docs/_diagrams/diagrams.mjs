// Layout of every documentation diagram. Run generate.mjs after a change.
// Coordinates are in pixels; nodes are boxes, edges are arrows between them,
// frames are dashed groups with a label at the bottom.
const BLUE = '#a5d8ff';
const GREEN = '#b2f2bb';
const YELLOW = '#ffec99';
const RED = '#ffc9c9';
const GRAY = '#e9ecef';
const VIOLET = '#d0bfff';

export const diagrams = [
  {
    name: 'install-flow',
    title: 'How the installer runs: from npx install to a ready environment',
    width: 1120,
    height: 1050,
    nodes: [
      { id: 'status', x: 40, y: 40, w: 250, h: 70, fill: GRAY, dashed: true, text: 'status\nread-only: installed, drifted' },
      { id: 'plan', x: 40, y: 150, w: 250, h: 70, fill: GRAY, dashed: true, text: 'plan\nthe exact diff, writes nothing' },
      { id: 'install', x: 360, y: 60, w: 460, h: 100, fill: BLUE, text: 'install\nnpx -y @shopware-ag/\nsw-agentic-harness@latest install' },
      { id: 'resolve', x: 360, y: 220, w: 460, h: 160, fill: YELLOW, align: 'left', text: 'Which coding agents?\n1. --agent, if given\n2. the target agents in the lock\n3. the agents the lock records as installed\n4. an interactive picker (terminal only)' },
      { id: 'exit', x: 870, y: 260, w: 220, h: 80, fill: RED, text: 'exit 2\nprints the four\ninstall --agent <a> lines' },
      { id: 'write', x: 360, y: 430, w: 460, h: 140, fill: GREEN, align: 'left', text: 'Write, per agent\nskills and sub-agents\nMCP servers and permission rules\nrouter block in the agent entry file\nSubagentStart hook (Claude Code, Codex)' },
      { id: 'lock', x: 360, y: 620, w: 460, h: 70, fill: GRAY, text: 'Record what was written, commit it\n.agents/sw-agentic-harness.lock' },
      { id: 'restart', x: 360, y: 740, w: 460, h: 60, fill: BLUE, text: 'Restart the coding agent' },
      { id: 'setup', x: 360, y: 850, w: 460, h: 70, fill: VIOLET, text: 'Run the sw-setup skill\nchecks and completes the environment' },
      { id: 'ready', x: 360, y: 960, w: 460, h: 60, fill: GREEN, text: 'Readiness table: every row ticked' },
    ],
    edges: [
      { from: 'status', to: 'install', dashed: true, sides: ['right', 'left'] },
      { from: 'plan', to: 'install', dashed: true, sides: ['right', 'left'] },
      { from: 'install', to: 'resolve' },
      { from: 'resolve', to: 'exit', label: 'none', labelDy: -14, labelDx: -16 },
      { from: 'resolve', to: 'write' },
      { from: 'write', to: 'lock' },
      { from: 'lock', to: 'restart' },
      { from: 'restart', to: 'setup' },
      { from: 'setup', to: 'ready' },
    ],
    texts: [
      { text: 'optional: look first', x: 100, y: 240, w: 250, size: 14 },
    ],
  },
  {
    name: 'what-it-writes',
    title: 'What the installer writes into the repository, per coding agent',
    width: 1190,
    height: 720,
    frames: [
      { x: 15, y: 200, w: 1160, h: 500, label: 'Your repository (default --scope project)' },
    ],
    nodes: [
      { id: 'pkg', x: 345, y: 30, w: 500, h: 110, fill: BLUE, text: 'npm package\n13 skills (11 sw-* and the 2 editors), 8 sub-agents\nCodex and Copilot adapters, project files' },
      { id: 'claude', x: 30, y: 240, w: 270, h: 180, fill: YELLOW, align: 'left', text: 'Claude Code\n.claude/skills/\n.claude/agents/\n.mcp.json\n.claude/settings.json\n.claude/hooks/' },
      { id: 'codex', x: 320, y: 240, w: 270, h: 180, fill: YELLOW, align: 'left', text: 'Codex\n.agents/skills/\n.codex/agents/*.toml\n.codex/config.toml\n.codex/hooks.json\n.codex/hooks/' },
      { id: 'copilot', x: 610, y: 240, w: 270, h: 180, fill: YELLOW, align: 'left', text: 'GitHub Copilot\n.github/skills/\n.github/agents/*.agent.md\n.mcp.json\n.vscode/mcp.json' },
      { id: 'cursor', x: 900, y: 240, w: 260, h: 180, fill: YELLOW, align: 'left', text: "Cursor\nreads Claude's skills\nand sub-agents\n.cursor/mcp.json\n.cursor/rules/ (no AGENTS.md)" },
      { id: 'shared', x: 30, y: 460, w: 1130, h: 190, fill: GRAY, align: 'left', text: 'Shared project files\nrouter block inside a managed fence, in the entry file each agent already reads:\nAGENTS.md, CLAUDE.md or .github/copilot-instructions.md\nlock and target agents, committed: .agents/sw-agentic-harness.lock\ntool state, never committed: var/.sw-agentic-harness/ (Shopware already ignores /var/*)' },
    ],
    edges: [
      { from: 'pkg', to: 'claude' },
      { from: 'pkg', to: 'codex' },
      { from: 'pkg', to: 'copilot' },
      { from: 'pkg', to: 'cursor' },
    ],
  },
  {
    name: 'uninstall',
    title: 'What uninstall removes and what it keeps',
    width: 1100,
    height: 500,
    nodes: [
      { id: 'cmd', x: 340, y: 30, w: 420, h: 100, fill: RED, text: 'uninstall --yes\nneeds .agents/sw-agentic-harness.lock\nwith no lock it removes nothing' },
      { id: 'removed', x: 30, y: 200, w: 500, h: 270, fill: RED, align: 'left', text: "Removed, for every agent at once\nthe sw-* folders the install created\nfiles and config entries it wrote\nSpecs Editor and Tender Discovery Tool skills\ntool state: var/.sw-agentic-harness/\nthe lock, on a run without errors" },
      { id: 'kept', x: 570, y: 200, w: 500, h: 270, fill: GRAY, align: 'left', text: 'Kept, and listed in the output\nanything at or under a symlink\nfiles that were there before install\na config now invalid JSON or JSONC\nspecs/ documents, docs/project-wiki/\ntests/acceptance/, plugin code\n.gitignore lines, the rest of var/\n.claude .codex .cursor .github .vscode\n.agents, unless the install created it' },
    ],
    edges: [
      { from: 'cmd', to: 'removed' },
      { from: 'cmd', to: 'kept' },
    ],
  },
  {
    name: 'sdk-components',
    title: 'The four components of the Shopware AI SDK and how they reach a project',
    width: 1160,
    height: 600,
    frames: [
      { x: 600, y: 20, w: 540, h: 560, label: 'Your Shopware project and coding agent' },
    ],
    nodes: [
      { id: 'harness', x: 30, y: 40, w: 460, h: 110, fill: BLUE, text: 'Agentic Harness\n@shopware-ag/sw-agentic-harness\nthe installer, with both editors inside' },
      { id: 'kb', x: 30, y: 200, w: 460, h: 100, fill: GREEN, text: 'Dev Knowledgebase\n@shopware-ag/sw-dev-knowledge-base-mcp\nMCP server, fetched by the agent at @latest' },
      { id: 'specs', x: 30, y: 340, w: 460, h: 100, fill: VIOLET, text: 'Specs Editor\ninside the harness package\nskill installed with the harness' },
      { id: 'tender', x: 30, y: 470, w: 460, h: 100, fill: VIOLET, text: 'Tender Discovery Tool\ninside the harness package\nskill installed with the harness' },
      { id: 'skills', x: 640, y: 60, w: 460, h: 110, fill: YELLOW, align: 'left', text: 'sw-* skills and sub-agents\nsw-setup, sw-design-requirements, sw-design-solution,\nsw-implement-feature, sw-verify-feature, ...' },
      { id: 'mcp', x: 640, y: 210, w: 460, h: 90, fill: YELLOW, text: 'MCP: ShopwareDevKnowledgeBase\nplus playwright' },
      { id: 'editors', x: 640, y: 380, w: 460, h: 120, fill: YELLOW, align: 'left', text: 'Local review pages on 127.0.0.1\nsw-design-requirements / sw-design-solution --editor\nsw-discover-tender --editor' },
    ],
    edges: [
      { from: 'harness', to: 'skills', sides: ['right', 'left'], label: 'install' },
      { from: 'harness', to: 'mcp', sides: ['right', 'left'], label: 'registers' },
      { from: 'kb', to: 'mcp', sides: ['right', 'left'] },
      { from: 'specs', to: 'editors', sides: ['right', 'left'] },
      { from: 'tender', to: 'editors', sides: ['right', 'left'] },
    ],
  },
  {
    name: 'feature-flow',
    title: 'One feature, from briefing to wiki page',
    width: 1180,
    height: 330,
    nodes: [
      { id: 'brief', x: 10, y: 40, w: 140, h: 90, fill: GRAY, text: 'Briefing\nchat text or file' },
      { id: 'prd', x: 190, y: 30, w: 215, h: 110, fill: BLUE, text: 'sw-design-requirements\nthe PRD\nready at 90%' },
      { id: 'spec', x: 445, y: 30, w: 215, h: 110, fill: BLUE, text: 'sw-design-solution\nthe tech spec\nready at 5/5' },
      { id: 'impl', x: 700, y: 30, w: 215, h: 110, fill: GREEN, text: 'sw-implement-feature\ntests first,\none AC at a time' },
      { id: 'verify', x: 955, y: 30, w: 215, h: 110, fill: GREEN, text: 'sw-verify-feature\nruns at the end\nof implement' },
      { id: 'doc', x: 955, y: 200, w: 215, h: 100, fill: VIOLET, text: 'sw-document-feature\nproject wiki page' },
      { id: 'you', x: 190, y: 200, w: 470, h: 100, fill: YELLOW, text: 'You answer the questions in chat,\nor on the Specs Editor page with --editor' },
    ],
    edges: [
      { from: 'brief', to: 'prd', sides: ['right', 'left'] },
      { from: 'prd', to: 'spec', sides: ['right', 'left'] },
      { from: 'spec', to: 'impl', sides: ['right', 'left'] },
      { from: 'impl', to: 'verify', sides: ['right', 'left'] },
      { from: 'verify', to: 'doc', sides: ['bottom', 'top'] },
      { from: 'you', to: 'prd', dashed: true, sides: ['top', 'bottom'] },
      { from: 'you', to: 'spec', dashed: true, sides: ['top', 'bottom'] },
    ],
  },
];
