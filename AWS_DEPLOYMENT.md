# AWS Deployment Guide (AWS SAM)

WARMGRID provisions its full serverless AWS backend via **AWS SAM** using [infrastructure/template.yaml](./infrastructure/template.yaml).

---

## 1. Provisioned AWS Resources

- **API Gateway HTTP API (`WarmGridHttpApi`)**: Routes `/api/{proxy+}` to Lambda with strict CORS origin controls.
- **AWS Lambda (`WarmGridApiFunction`, `nodejs22.x`)**: Runs the compiled Express backend (`server/dist/lambda.handler`) with least-privilege IAM policies.
- **AWS Lambda + EventBridge (`ShortageMonitorFunction`)**: Runs every 15 minutes (`rate(15 minutes)`) to scan open deficits and publish CloudWatch metrics + SNS alerts.
- **Amazon DynamoDB (`WarmGridTable`)**: Single-table design (`PK`, `SK`, `GSI1`, `GSI2`), on-demand billing, SSE encryption, and Point-in-Time Recovery enabled.
- **Amazon S3 (`EvidenceBucket`)**: AES-256 encrypted, all public access blocked, CORS rules allowing browser presigned `PUT`/`GET` evidence uploads.
- **Amazon Cognito (`WarmGridUserPool` + `WarmGridUserPoolClient`)**: Email-verified user pool with `custom:role` attribute.
- **Amazon SNS (`WarmGridAlertsTopic`)**: Operational alerts & CloudWatch error alarm target.
- **Amazon CloudWatch**: 14-day retention log groups + Lambda Error Alarm (`ApiLambdaErrorsAlarm`).
- **Amazon Bedrock**: Scoped `bedrock:InvokeModel` IAM access for grounded operational summaries.

---

## 2. Current Account Status Note

Before deploying, authenticate your AWS CLI session:
```bash
aws login
aws sts get-caller-identity
```
> **Honesty Note:** On this build workstation, `aws sts get-caller-identity` returned `Your session has expired. Please reauthenticate using 'aws login'`. Live stack deployment has **not** been executed against an AWS account in this session; `sam validate` is used to verify template syntax locally.

---

## 3. Build & Deploy Backend Stack

1. **Compile TypeScript backend (`server/dist`):**
   ```bash
   npm --workspace server run build
   ```
   *(Make sure `server/node_modules` or workspace dependencies are packaged cleanly inside `server/` or bundled via esbuild before `sam build` if deploying standalone; for SAM packaging from workspace root, run `npm install --omit=dev --prefix server` or use `sam build` with a self-contained manifest.)*

2. **Validate and Build SAM Application:**
   ```bash
   sam validate --template-file infrastructure/template.yaml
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

## 5. Post-Deployment Smoke Verification

1. Verify health endpoint:
   ```bash
   curl https://<api-id>.execute-api.ap-south-1.amazonaws.com/api/health
   ```
   Confirm `mode: "aws"` and all expected `awsServicesConfigured` flags are `true`.
2. Register users via `/auth` (creates Cognito + DynamoDB profile), submit a shelter requirement, log stock, run `/allocations/reserve`, and confirm S3 presigned upload URL returns `storageMode: "aws-s3-presigned"`.
