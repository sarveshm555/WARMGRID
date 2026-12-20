import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env if present (never overrides explicit environment variables)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

export type WarmGridMode = 'local' | 'aws';

export interface AppConfig {
  mode: WarmGridMode;
  nodeEnv: string;
  port: number;
  jwtSecret: string;
  corsOrigin: string;
  localDataDir: string;
  localUploadDir: string;
  autoSeedDemo: boolean;
  awsRegion: string;
  dynamoTableName: string;
  s3EvidenceBucket: string;
  cognitoUserPoolId: string;
  cognitoClientId: string;
  snsAlertsTopicArn: string;
  cloudWatchNamespace: string;
  enableBedrockAi: boolean;
  bedrockModelId: string;
  useStrandsAgent: boolean;
}

export function loadConfig(): AppConfig {
  const mode: WarmGridMode =
    process.env.WARMGRID_MODE === 'aws' ? 'aws' : 'local';
  const nodeEnv = process.env.NODE_ENV ?? 'development';

  const jwtSecret =
    process.env.JWT_SECRET ?? 'warmgrid-local-dev-secret-change-in-production-2026';

  if (mode === 'aws' && !process.env.DYNAMODB_TABLE_NAME) {
    throw new Error('DYNAMODB_TABLE_NAME is required when WARMGRID_MODE=aws');
  }

  return {
    mode,
    nodeEnv,
    port: Number(process.env.PORT ?? 4000),
    jwtSecret,
    corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    localDataDir: path.resolve(
      process.cwd(),
      process.env.LOCAL_DATA_DIR ?? './server/data'
    ),
    localUploadDir: path.resolve(
      process.cwd(),
      process.env.LOCAL_UPLOAD_DIR ?? './server/uploads'
    ),
    autoSeedDemo: process.env.AUTO_SEED_DEMO !== 'false',
    awsRegion: process.env.AWS_REGION ?? 'ap-south-1',
    dynamoTableName: process.env.DYNAMODB_TABLE_NAME ?? 'WarmGridTable',
    s3EvidenceBucket: process.env.S3_EVIDENCE_BUCKET ?? '',
    cognitoUserPoolId: process.env.COGNITO_USER_POOL_ID ?? '',
    cognitoClientId: process.env.COGNITO_CLIENT_ID ?? '',
    snsAlertsTopicArn: process.env.SNS_ALERTS_TOPIC_ARN ?? '',
    cloudWatchNamespace:
      process.env.CLOUDWATCH_NAMESPACE ?? 'WARMGRID/Operations',
    enableBedrockAi: process.env.ENABLE_BEDROCK_AI === 'true',
    bedrockModelId:
      process.env.BEDROCK_MODEL_ID ??
      'apac.anthropic.claude-3-5-sonnet-20241022-v2:0',
    useStrandsAgent: process.env.USE_STRANDS_AGENT === 'true',
  };
}

export const config = loadConfig();
