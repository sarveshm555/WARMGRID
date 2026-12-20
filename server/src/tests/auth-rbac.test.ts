import request from 'supertest';
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { config } from '../config/env.js';
import { LocalRepository } from '../db/localRepository.js';
import { buildSimulatedDemoSnapshot } from '../db/seed.js';

describe('Authentication, RBAC & Validation Guardrails', () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    const repo = new LocalRepository({ persistToDisk: false });
    await repo.init();
    await repo.resetAndSeed(buildSimulatedDemoSnapshot());
    app = createApp(repo);
  });

  it('rejects unauthenticated requests cleanly with 401', async () => {
    const res = await request(app).get('/api/shelters');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');

    const unauthEvidence = await request(app).get(
      '/api/deliveries/del-seed-01/evidence-file?key=test.png'
    );
    expect(unauthEvidence.status).toBe(401);
  });

  it('registers, logs in, masks phone PII for peers, and enforces role permissions', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Neha Joshi',
      email: 'neha.vol@warmgrid.org',
      password: 'Password@2026',
      role: 'VOLUNTEER',
      city: 'Jaipur',
      phone: '+91-98111-99999',
      vehicleType: 'Sedan',
    });
    expect(regRes.status).toBe(201);
    const volToken = regRes.body.token;

    // Volunteer cannot create a collection centre or shelter requirement
    const forbiddenCentre = await request(app)
      .post('/api/inventory/centres')
      .set('Authorization', `Bearer ${volToken}`)
      .send({
        name: 'Unauthorized Hub',
        city: 'Jaipur',
        address: 'Main Road',
        latitude: 26.9,
        longitude: 75.8,
      });
    expect(forbiddenCentre.status).toBe(403);
    expect(forbiddenCentre.body.error.code).toBe('FORBIDDEN');

    // Volunteer cannot acknowledge shelter delivery
    const forbiddenAck = await request(app)
      .post('/api/deliveries/del-seed-01/acknowledge')
      .set('Authorization', `Bearer ${volToken}`)
      .send({});
    expect(forbiddenAck.status).toBe(403);

    // Volunteers list masks phone numbers for non-admin peers
    const volListRes = await request(app)
      .get('/api/volunteers')
      .set('Authorization', `Bearer ${volToken}`);
    expect(volListRes.status).toBe(200);
    const peer = volListRes.body.volunteers.find(
      (v: { email: string }) => v.email === 'volunteer@warmgrid.org'
    );
    expect(peer.phoneMasked).toMatch(/^\*+\d{4}$/);
    expect(peer.passwordHash).toBeUndefined();
  });

  it('validates invalid payloads and rejects unsafe evidence MIME types', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@warmgrid.org',
      password: 'Admin@2026',
    });
    expect(loginRes.status).toBe(200);
    const adminToken = loginRes.body.token;

    const badReq = await request(app)
      .post('/api/shelters/requirements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        shelterId: 'shl-yamuna-01',
        category: 'INVALID_CATEGORY',
        quantityRequested: -5,
        urgency: 'CRITICAL',
      });
    expect(badReq.status).toBe(400);
    expect(badReq.body.error.code).toBe('VALIDATION_ERROR');

    // Assign del-seed-02 and confirm pickup first so upload reaches MIME check
    await request(app)
      .post('/api/volunteers/assignments/del-seed-02/claim')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    await request(app)
      .post('/api/deliveries/del-seed-02/pickup')
      .set('Authorization', `Bearer ${adminToken}`);

    const badMime = await request(app)
      .post('/api/deliveries/del-seed-02/evidence-url')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fileName: 'malware.exe',
        contentType: 'application/x-msdownload',
        sizeBytes: 1024,
      });
    expect(badMime.status).toBe(400);
    expect(badMime.body.error.code).toBe('INVALID_FILE_TYPE');

    const accessRes = await request(app)
      .get('/api/deliveries/del-seed-01/evidence-access')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(accessRes.status).toBe(200);
    expect(accessRes.body.mode).toBe('local-verified-store');
    expect(accessRes.body.requiresAuthHeader).toBe(true);
  });

  it('maps AWS Cognito auth failures to proper 4xx responses instead of 500', async () => {
    const prevMode = config.mode;
    const prevClient = config.cognitoClientId;
    const prevPool = config.cognitoUserPoolId;
    config.mode = 'aws';
    config.cognitoClientId = 'test-client-id';
    config.cognitoUserPoolId = 'ap-south-1_testpool';

    const sendSpy = vi.spyOn(CognitoIdentityProviderClient.prototype, 'send');

    try {
      sendSpy.mockRejectedValueOnce(
        Object.assign(new Error('User does not exist.'), {
          name: 'UserNotFoundException',
        })
      );
      const notFoundLogin = await request(app).post('/api/auth/login').send({
        email: 'missing@warmgrid.org',
        password: 'WarmGrid@2026',
      });
      expect(notFoundLogin.status).toBe(401);
      expect(notFoundLogin.body.error.code).toBe('INVALID_CREDENTIALS');

      sendSpy.mockRejectedValueOnce(
        Object.assign(new Error('Incorrect username or password.'), {
          name: 'NotAuthorizedException',
        })
      );
      const badPassLogin = await request(app).post('/api/auth/login').send({
        email: 'existing@warmgrid.org',
        password: 'WrongPassword@1',
      });
      expect(badPassLogin.status).toBe(401);
      expect(badPassLogin.body.error.code).toBe('INVALID_CREDENTIALS');

      sendSpy.mockRejectedValueOnce(
        Object.assign(new Error('Password did not conform with policy'), {
          name: 'InvalidPasswordException',
        })
      );
      const weakPassReg = await request(app).post('/api/auth/register').send({
        name: 'Cloud User',
        email: 'cloud.user@warmgrid.org',
        password: 'weakpassword',
        role: 'VOLUNTEER',
        city: 'New Delhi',
      });
      expect(weakPassReg.status).toBe(400);
      expect(weakPassReg.body.error.code).toBe('INVALID_PASSWORD');

      sendSpy.mockRejectedValueOnce(
        Object.assign(new Error('User already exists'), {
          name: 'UsernameExistsException',
        })
      );
      const dupReg = await request(app).post('/api/auth/register').send({
        name: 'Dup User',
        email: 'dup.user@warmgrid.org',
        password: 'Strong@Password1',
        role: 'VOLUNTEER',
        city: 'New Delhi',
      });
      expect(dupReg.status).toBe(409);
      expect(dupReg.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    } finally {
      sendSpy.mockRestore();
      config.mode = prevMode;
      config.cognitoClientId = prevClient;
      config.cognitoUserPoolId = prevPool;
    }
  });
});
