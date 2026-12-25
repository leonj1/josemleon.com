/** Verified public links and site copy. Do not invent titles, dates, or credentials. */

export const links = Object.freeze({
  github: 'https://github.com/leonj1',
  substack: 'https://substack.com/@leonj1',
  x: 'https://x.com/leonj1',
  linkedin: 'https://www.linkedin.com/in/josemleon/',
  email: 'mailto:leonj1@gmail.com',
});

export const socialLinks = Object.freeze([
  { id: 'github', label: 'GitHub', href: links.github },
  { id: 'substack', label: 'Substack', href: links.substack },
  { id: 'x', label: 'X', href: links.x },
  { id: 'linkedin', label: 'LinkedIn', href: links.linkedin },
  { id: 'email', label: 'Email', href: links.email },
]);

export const zones = Object.freeze([
  {
    id: 'projects',
    n: '01',
    label: 'GitHub & Projects',
    href: '/projects',
    x: 12.4,
    y: 42.8,
    place: 'se',
    kicker: 'Selected work',
    title: 'GitHub & Projects',
    blurb: 'TypeScript, Rust, and Go. Featured: highwall, identity-provider-rs, policy-server, VoiceStudio.',
    cta: 'Browse @leonj1 →',
  },
  {
    id: 'resume',
    n: '02',
    label: 'Resume',
    href: '/resume',
    x: 50.6,
    y: 24.6,
    place: 'resume',
    kicker: 'Experience',
    title: 'Resume',
    blurb: 'Senior Vice President, AI Engineering at Blackstone. Earlier engineering work at Google, Goldman Sachs, and Bloomberg.',
    cta: 'Read the resume →',
  },
  {
    id: 'articles',
    n: '03',
    label: 'Articles',
    href: '/articles',
    x: 51.2,
    y: 55.2,
    place: 'sw',
    kicker: 'Writing',
    title: 'Articles',
    blurb: 'Notes on Git, shipping, and travel. Also on Substack.',
    cta: 'Read the articles →',
  },
  {
    id: 'maker',
    n: '04',
    label: 'Maker Lab',
    href: '/maker-lab',
    x: 85.0,
    y: 33.5,
    place: 'nw',
    kicker: 'Workshop',
    title: 'Maker Lab',
    blurb: 'Nights-and-weekends experiments with agents, tools, and the craft of software.',
    cta: 'Enter the lab →',
  },
]);

export const articles = Object.freeze([
  {
    slug: 'git-ten-commandments',
    title: 'Git Ten Commandments',
    category: 'Technical',
    date: 'August 10, 2026',
    isoDate: '2026-08-10',
    excerpt: 'Ten rules for using Git effectively.',
    original: 'https://josemleon.com/Blog/git-ten-commandments',
    commandments: [
      'Commit and push often and daily.',
      'Never merge broken code.',
      'Write meaningful commit messages for future maintainers.',
      'Never rewrite public history.',
      'Always pull before you push.',
      'Use branches for everything.',
      'Never commit secrets or credentials.',
      'Review your changes before merging.',
      'Never overwrite a commit on a pull request that has already been reviewed.',
      'Tag releases.',
    ],
  },
  {
    slug: 'let-the-event-pick-the-destination',
    title: 'Let the Event Pick the Destination',
    category: 'Travel',
    date: 'April 15, 2024',
    isoDate: '2024-04-15',
    excerpt: 'A comedy show becomes a trip to Atlanta.',
    paragraphs: [
      'I found Andrew Schulz the way most people find comedians now: through a YouTube rabbit hole. A clip turned into a special, and by the end I wanted to see him live. The obvious move was New York—it’s my city, and he tours it constantly. I pulled up his tour dates expecting to grab tickets for a local show.',
      'That’s when I noticed Atlanta.',
      'Atlanta had been on my list for a while. It’s a beautiful, bustling city with a serious concentration of the tech industry—exactly the kind of place I wanted to see for myself. It was a destination I’d get around to eventually. But “eventually” is a trap. A city on a someday list tends to stay there.',
      'Andrew Schulz, though, was going to be in Atlanta. Suddenly the destination and the event lined up. I skipped the New York show and made Atlanta the trip.',
      'The show was excellent—I’m glad I went, and seeing a comedian you actually like live is a different thing from watching clips. But the trip worked because the event anchored it. I stayed at the Waldorf Astoria, explored the city, and did something I’d never done: my first indoor skydiving. Atlanta lived up to the idea I had of it, and I got a show I wanted to see anyway.',
      'The takeaway is simple: when you pick a destination alone, you’re gambling. The city might deliver or it might not—roughly a coin flip. But when you pick an event you already want to see, and then pick the city around it, you stack the deck. The event is a sure thing. The city becomes the bonus. Even if the city falls flat, the event still made the trip worth it. You’re far less likely to walk away disappointed.',
      'Next time you’re deciding where to go, don’t start with the map. Start with the calendar. Find the thing you’d buy a ticket to anyway, and let it pick the destination.',
    ],
  },
]);

export const featuredWork = Object.freeze([
  {
    name: 'highwall',
    language: 'Rust',
    summary: 'Rust project on GitHub.',
    href: links.github,
    visibility: 'Listed on GitHub',
  },
  {
    name: 'identity-provider-rs',
    language: 'Rust',
    summary: 'Identity provider written in Rust.',
    href: links.github,
    visibility: 'Listed on GitHub',
  },
  {
    name: 'policy-server',
    language: 'TypeScript',
    summary: 'TypeScript project on GitHub.',
    href: links.github,
    visibility: 'Listed on GitHub',
  },
  {
    name: 'VoiceStudio',
    language: 'Python',
    summary: 'VoiceStudio is the open-source, fully-local ElevenLabs alternative — voice cloning, voice design, video dubbing, dictation, transcription & audiobook creation in 646 languages.',
    href: 'https://github.com/leonj1/VoiceStudio',
    visibility: 'Public repository',
  },
  {
    name: 'api-generator',
    language: 'TypeScript',
    summary: 'Generates a self-contained, typed TypeScript API client from an OpenAPI 3.0 spec over HTTP.',
    href: '/projects/api-generator',
    visibility: 'Project notes',
    internal: true,
  },
  {
    name: 'determined',
    language: 'Go',
    summary: 'Go orchestrator that loops an AI coding tool until the work is done.',
    href: 'https://github.com/leonj1/determined',
    visibility: 'Public repository',
  },
]);

export const apiGenerator = Object.freeze({
  slug: 'api-generator',
  title: 'api-generator',
  tagline: 'OpenAPI 3.0 → typed TypeScript API client',
  summary: 'A Node.js service that turns an OpenAPI 3.0 specification into a self-contained, typed TypeScript API client. You provide the spec; it returns the client.',
  generateExample: `POST /generate
Content-Type: application/json

Body: OpenAPI 3.0 specification
Response: { "typescript": "..." }`,
  useExample: `import { ApiClient } from './api/client';

const client = new ApiClient('https://api.example.com');
const pet = await client.getPet('42');`,
  notes: [
    'The generated client has no runtime dependency and uses the global fetch API.',
    'It creates methods from operationId, includes typed parameters, and throws on non-success responses.',
  ],
  endpoints: [
    ['GET', '/health', 'Service health'],
    ['POST', '/generate', 'Generate a TypeScript client'],
    ['POST', '/validate', 'Validate an OpenAPI specification'],
  ],
});

export const resume = Object.freeze({
  name: 'Jose M. Leon',
  headline: 'Senior Vice President, AI Engineering · Blackstone · New York City',
  about: [
    'I’m a Senior Vice President at Blackstone, where I lead the AI engineering organization and security foundational services.',
    'Before Blackstone, I spent time at Google, Bloomberg, and nearly a decade at Goldman Sachs, building and leading teams that solve hard distributed systems problems.',
    'By night, I’m deep in the AI agent space—experimenting with multi-agent frameworks, building tools for autonomous software development, and exploring how we make AI systems that learn and improve.',
  ],
  quote: 'I believe in making small changes and iterating quickly. The best systems—and teams—are built that way.',
  education: 'RPI Computer Science · New York City',
  career: [
    { org: 'Blackstone', detail: 'Senior Vice President, AI Engineering · Current' },
    { org: 'Google', detail: 'Engineering' },
    { org: 'Goldman Sachs', detail: 'Nearly a decade' },
    { org: 'Bloomberg', detail: 'Engineering' },
  ],
  platform: {
    title: 'Systems at institutional scale',
    body: 'Over four years, I scaled our platform from 1,000 to 250,000 requests per second while maintaining 99.99% availability.',
    facts: [
      ['Throughput', '250,000 requests per second'],
      ['Starting throughput', '1,000 requests per second'],
      ['Availability', '99.99%'],
      ['Period', 'Four years'],
    ],
  },
});

export const makerLab = Object.freeze({
  title: 'The nights-and-weekends workshop',
  paragraphs: [
    'I experiment with agent training systems, episodic memory for coding agents, and frameworks for agentic quality engineering.',
    'My GitHub is a workshop of projects exploring how AI systems can learn, improve, and contribute to software development.',
    'Another area of exploration is agentic quality engineering: tools and frameworks that help agents produce better software.',
  ],
});

export function articleBySlug(slug) {
  return articles.find((article) => article.slug === slug);
}
