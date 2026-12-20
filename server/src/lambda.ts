import serverless from 'serverless-http';
import { createApp } from './app.js';
import { getInitializedRepository } from './db/index.js';

let cachedHandler: ReturnType<typeof serverless> | null = null;

export const handler = async (event: unknown, context: unknown) => {
  if (!cachedHandler) {
    const repo = await getInitializedRepository();
    const app = createApp(repo);
    cachedHandler = serverless(app);
  }
  return cachedHandler(event as Record<string, unknown>, context as Record<string, unknown>);
};
