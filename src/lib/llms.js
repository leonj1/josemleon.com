/**
 * Source data and renderer for https://josemleon.com/llms.txt.
 * Keep this file personal-work only. GitHub links must be approved public repos.
 * `npm run build` regenerates public/llms.txt from this module. No network access.
 */

export const llmsSummary = 'Jose M. Leon builds reliable systems in TypeScript, Rust, and Go, with a background in AI engineering, cloud architecture, DevOps, and developer platforms.';

export const llmsSite = Object.freeze([
  {
    title: 'Home',
    href: 'https://josemleon.com/',
    description: "Dark builder's lab lobby for projects, writing, and resume.",
  },
  {
    title: 'Articles',
    href: 'https://josemleon.com/articles',
    description: 'Writing index.',
  },
  {
    title: 'Projects',
    href: 'https://josemleon.com/projects',
    description: 'Project index.',
  },
  {
    title: 'Resume',
    href: 'https://josemleon.com/resume',
    description: 'Experience and background.',
  },
]);

/** Newest published Substack posts first. Add a row here when a new post ships. */
export const llmsWriting = Object.freeze([
  {
    title: 'Let the Event Pick the Destination',
    href: 'https://leonj1.substack.com/p/let-the-event-pick-the-destination',
    description: 'A comedy show becomes a trip to Atlanta.',
  },
  {
    title: 'Git Ten Commandments',
    href: 'https://leonj1.substack.com/p/git-ten-commandments',
    description: 'Ten rules for using Git effectively.',
  },
  {
    title: 'My Home Setup: Reusing the Hardware I Already Have',
    href: 'https://leonj1.substack.com/p/my-home-setup-reusing-the-hardware',
    description: 'A tour of the devices, self-built machines, and cloud services I use, and how connecting three 8GB GPUs across the network lets me try larger AI models before buying anything new.',
  },
  {
    title: 'What determined Taught Me About Goals and Gherkin Tests',
    href: 'https://leonj1.substack.com/p/what-determined-taught-me-about-goals',
    description: 'I built determined to review the goal, the BDD tests, and a quiz on the changes. After a few dozen runs, the goal was not enough, and the Gherkin tests deserved my attention.',
  },
  {
    title: 'Why I Let AI Coding Agents Work Without Me Watching',
    href: 'https://leonj1.substack.com/p/why-i-let-ai-coding-agents-work-without',
    description: 'Running Claude Code, Codex, and Pi in parallel on my own machines through T3 Code, with my own standards and Gherkin BDD tests keeping the work honest.',
  },
  {
    title: 'I Got Tired of AI Coding Tools Writing Code in Any Style',
    href: 'https://leonj1.substack.com/p/i-got-tired-of-ai-coding-tools-writing',
    description: 'I pointed Claude Code at the Open Knowledge Format and wrote down the coding preferences I actually hold. Then I seeded AGENTS.md to point there.',
  },
  {
    title: 'One Personal ID, No Matter Which Identity Provider I Use',
    href: 'https://leonj1.substack.com/p/one-personal-id-no-matter-which-identity',
    description: "Switching between Okta, Auth0, WorkOS, and Clerk kept breaking my user records. So I built identity-store, which maps every provider's subject to one stable ID that I own.",
  },
  {
    title: 'Why I Built My Own Identity Provider in Rust (with an AI Assistant and an MCP Server)',
    href: 'https://leonj1.substack.com/p/why-i-built-my-own-identity-provider',
    description: "Hitting Auth0's free-tier limits across personal experiments pushed me to build a small, Auth0-inspired OAuth 2.0 / OIDC server—and make it manageable through an approval-gated AI assistant and MCP.",
  },
]);

export const llmsWritingFeed = 'https://leonj1.substack.com/feed';

export const llmsProjects = Object.freeze([
  {
    title: 'determined',
    href: 'https://github.com/leonj1/determined',
    description: 'Go CLI that runs AI coding tools through a plan and independently verifies each step. Project site: https://determined.sh.',
  },
  {
    title: 'nighthawk',
    href: 'https://github.com/leonj1/nighthawk',
    description: 'Platform status page that checks HTTP(S) health endpoints and tracks rolling uptime.',
  },
  {
    title: 'LinkTote',
    href: 'https://linktote.com',
    description: "One fast page that holds all of a user's links.",
  },
  {
    title: 'InboxTidy',
    href: 'https://inboxtidy.com',
    description: "Connects to Gmail and clears out emails the user doesn't want.",
  },
  {
    title: 'api-generator',
    href: 'https://josemleon.com/projects/api-generator',
    description: 'Typed TypeScript API client from an OpenAPI 3.0 spec.',
  },
]);

export const llmsElsewhere = Object.freeze([
  {
    title: 'GitHub',
    href: 'https://github.com/leonj1',
    description: 'Code and projects.',
  },
  {
    title: 'Substack',
    href: 'https://leonj1.substack.com',
    description: 'Writing.',
  },
  {
    title: 'Medium',
    href: 'https://medium.com/@leonj1',
    description: 'Writing.',
  },
  {
    title: 'X',
    href: 'https://x.com/leonj1',
    description: 'Posts.',
  },
  {
    title: 'LinkedIn',
    href: 'https://www.linkedin.com/in/josemleon/',
    description: 'Profile.',
  },
  {
    title: 'Email',
    href: 'mailto:leonj1@gmail.com',
    description: 'leonj1@gmail.com',
  },
]);

/**
 * @param {{ title: string, href: string, description: string }} item
 */
function renderItem(item) {
  return `- [${item.title}](${item.href}): ${item.description}`;
}

/**
 * @param {string} heading
 * @param {ReadonlyArray<{ title: string, href: string, description: string }>} items
 */
function renderSection(heading, items) {
  return [`## ${heading}`, '', ...items.map(renderItem)].join('\n');
}

export function renderLlmsTxt() {
  return [
    '# Jose M. Leon',
    '',
    `> ${llmsSummary}`,
    '',
    renderSection('Site', llmsSite),
    '',
    renderSection('Writing', llmsWriting),
    '',
    `RSS: ${llmsWritingFeed}`,
    '',
    renderSection('Projects', llmsProjects),
    '',
    renderSection('Elsewhere', llmsElsewhere),
    '',
  ].join('\n');
}
