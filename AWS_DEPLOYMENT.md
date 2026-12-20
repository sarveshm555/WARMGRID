# AWS Deployment Guide (AWS SAM)

WARMGRID provisions its full serverless AWS backend via **AWS SAM** using [infrastructure/template.yaml](./infrastructure/template.yaml).

---

## 1. Provisioned AWS Resources

- **API Gateway HTTP API (`WarmGridHttpApi`)**: Routes `/api/{proxy+}` to Lambda with strict CORS origin controls.
- **AWS Lambda (`WarmGridApiFunction`, `nodejs22.x`)**: Runs the compiled Express backend (`server/dist/lambda.handler`) with least-privilege IAM policies.
- **AWS Lambda + EventBridge (`ShortageMonitorFunction`)**: Runs every 15 minutes (`rate(15 minutes)`) to scan open deficits and publish CloudWatch metrics + SNS alerts.
- **Amazon DynamoDB (`WarmGridTable`)**: Single-table design (`PK`, `SK`, `GSI1`, `GSI2`), on-demand billing, SSE encryption, and Point-in-Time Recovery enabled.
- **Amazon S3 (`EvidenceBucket`)**: AES-256 encrypted, all public access blocked, CORS rules allowing browser presigned `PUT`/`GET` evidence uploads.
- **Amazon Cognito (`WarmGridUserPool` + `WarmGridUserPoolClient`)**: Email user pool with `custom:role` attribute; API calls `SignUp`, `AdminConfirmSignUp`, and `InitiateAuth` (`USER_PASSWORD_AUTH`) and verifies `IdToken` via `aws-jwt-verify`.
- **Amazon SNS (`WarmGridAlertsTopic`)**: Operational alerts & CloudWatch error alarm target.
- **Amazon CloudWatch**: 14-day retention log groups + Lambda Error Alarm (`ApiLambdaErrorsAlarm`).
- **Amazon Bedrock**: Scoped `bedrock:InvokeModel` IAM access for grounded operational summaries.

---

## 2. Current Implementation vs. Live Deployment Status

Before deploying, authenticate your AWS CLI session:
```bash
aws login
aws sts get-caller-identity
```
> **Honesty Note:** On this workstation, `aws sts get-caller-identity` returned `Your session has expired. Please reauthenticate using 'aws login'`. Therefore:
> - **Implemented & Verified:** All AWS SDK v3 integrations (`DynamoRepository`, S3 presigner, Cognito, SNS, CloudWatch, Bedrock `ConverseCommand`), `ShortageMonitorFunction`, `infrastructure/template.yaml` (validated via `sam validate --lint`), and the reproducible Local Demo Mode.
> - **Not Yet Executed Live:** CloudFormation stack provisioning (`sam deploy`), live DynamoDB/S3/Cognito/SNS/Bedrock network calls, and Amplify/CloudFront hosting.

---

## 3. Build & Deploy Backend Stack

1. **Compile TypeScript backend (`server/dist`) and stage production dependencies:**
   Because this repository uses npm workspaces, dependencies are hoisted to the root `node_modules/`. Before `sam build`, compile `server/dist` and install `server` production dependencies locally inside `server/`:
   ```bash
   npm --workspace server run build
   npm install --omit=dev --prefix server
   ```

2. **Validate and Build SAM Application:**
   ```bash
   sam validate --template-file infrastructure/template.yaml --lint --region ap-south-1
   sam build --template-file infrastructure/template.yaml
   ```

3. **Deploy to AWS:**
   ```bash
   sam deploy --guided --template-file .aws-sam/build/template.yaml
   ```
   Pass parameters:
   - `EnvironmentName`: `prod`
   - `CorsAllowedOrigin`: your deployed frontend origin (e.g., Amplify/CloudFront URL)
   - `EnableBedrockAi`: `true` (ensure target Bedrock model access is enabled in Amazon Bedrock console for your region, e.g., `ap-south-1`)
   - `BedrockModelId`: `apac.anthropic.claude-3-5-sonnet-20241022-v2:0`

4. **Capture SAM Outputs:**
   - `ApiEndpointUrl` -> set as `VITE_API_BASE_URL` when building `client/`
   - `DynamoTableName`, `EvidenceBucketName`, `CognitoUserPoolId`, `CognitoUserPoolClientId`, `SnsAlertsTopicArn`

---

## 4. Deploy Frontend (`client/`)

Host the static Vite bundle (`client/dist`) on **AWS Amplify Hosting** or **Amazon S3 + CloudFront**:
```bash
VITE_API_BASE_URL=https://<api-id>.execute-api.ap-south-1.amazonaws.com/api npm --workspace client run build
```

---

## 5. Production Deployment & Submission Checklist

- [ ] Authenticate AWS CLI (`aws login` and `aws sts get-caller-identity`).
- [ ] Run `npm run typecheck && npm test && npm run build`.
- [ ] Compile & stage backend (`npm --workspace server run build && npm install --omit=dev --prefix server`).
- [ ] Run `sam validate --template-file infrastructure/template.yaml --lint --region ap-south-1` and `sam build`.
- [ ] Run `sam deploy --guided` with exact production `CorsAllowedOrigin` and `EnableBedrockAi` settings.
- [ ] Confirm Bedrock model access (`apac.anthropic.claude-3-5-sonnet-20241022-v2:0` or regional profile) in AWS Console.
- [ ] Build & deploy `client/dist` with `VITE_API_BASE_URL=<ApiEndpointUrl>`.
- [ ] Verify `/api/health` reports `mode: "aws"` and all `awsServicesConfigured` flags `true`.
- [ ] Verify Cognito signup/login, DynamoDB `TransactWrite` reservation + `409 Conflict`, S3 presigned upload/retrieval, and Bedrock insights live.
- [ ] Push clean `main` branch to public GitHub repository and record/verify <3-minute YouTube demo video.
