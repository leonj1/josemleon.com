import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderLlmsTxt } from '../src/lib/llms.js';

const output = fileURLToPath(new URL('../public/llms.txt', import.meta.url));
writeFileSync(output, renderLlmsTxt());
