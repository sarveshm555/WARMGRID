import { createApp } from './app.js';
import { config } from './config/env.js';
import { getInitializedRepository } from './db/index.js';
import { telemetryService } from './services/telemetryService.js';

async function bootstrap() {
  const repo = await getInitializedRepository();
  const app = createApp(repo);

  app.listen(config.port, () => {
    telemetryService.logInfo(
      'SERVER_STARTED',
      `WARMGRID API listening on http://localhost:${config.port}`,
      {
        mode: config.mode,
        autoSeedDemo: config.autoSeedDemo,
        enableBedrockAi: config.enableBedrockAi,
      }
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start WARMGRID API:', err);
  process.exit(1);
});
