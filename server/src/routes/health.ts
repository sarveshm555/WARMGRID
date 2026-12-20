import { Router } from 'express';
import { config } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'warmgrid-api',
    mode: config.mode,
    awsServicesConfigured: {
      dynamodb: config.mode === 'aws' && Boolean(config.dynamoTableName),
      s3: config.mode === 'aws' && Boolean(config.s3EvidenceBucket),
      cognito:
        config.mode === 'aws' &&
        Boolean(config.cognitoUserPoolId && config.cognitoClientId),
      sns: config.mode === 'aws' && Boolean(config.snsAlertsTopicArn),
      bedrock: config.enableBedrockAi,
    },
    timestamp: new Date().toISOString(),
  });
});
