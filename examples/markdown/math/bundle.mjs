// SPDX-License-Identifier: MIT
import { buildEquations } from './build.mjs';

const { notices, module } = await buildEquations(process.cwd());
process.stdout.write(process.argv.includes('--notices') ? notices : module);
