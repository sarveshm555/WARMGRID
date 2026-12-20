import { config } from '../config/env.js';
import { DynamoRepository } from './dynamoRepository.js';
import { LocalRepository } from './localRepository.js';
import type { IRepository } from './repository.js';
import { ensureSeeded } from './seed.js';

export function createRepository(): IRepository {
  if (config.mode === 'aws') {
    return new DynamoRepository(config.dynamoTableName, config.awsRegion);
  }
  return new LocalRepository({
    dataDir: config.localDataDir,
    persistToDisk: true,
  });
}

let singletonRepo: IRepository | null = null;
let initPromise: Promise<IRepository> | null = null;

export async function getInitializedRepository(): Promise<IRepository> {
  if (singletonRepo) return singletonRepo;
  if (!initPromise) {
    initPromise = (async () => {
      const repo = createRepository();
      await repo.init();
      if (config.autoSeedDemo) {
        await ensureSeeded(repo);
      }
      singletonRepo = repo;
      return repo;
    })();
  }
  return initPromise;
}
