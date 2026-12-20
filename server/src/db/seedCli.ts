import { createRepository } from './index.js';
import { buildSimulatedDemoSnapshot } from './seed.js';

async function main() {
  const repo = createRepository();
  await repo.init();
  await repo.resetAndSeed(buildSimulatedDemoSnapshot());
  console.log('WARMGRID database seeded with simulated winter-relief demonstration dataset.');
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
