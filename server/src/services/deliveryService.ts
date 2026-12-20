import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../config/env.js';
import type { IRepository } from '../db/repository.js';
import { AppError } from '../middleware/validate.js';
import type { DeliveryEvidence, UserRole } from '../types/domain.js';

export const ALLOWED_EVIDENCE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB

export function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 80) || 'evidence.png';
}

export class DeliveryService {
  private s3Client: S3Client | null = null;

  constructor(private readonly repo: IRepository) {}

  private getS3Client(): S3Client | null {
    if (config.mode === 'aws' && config.s3EvidenceBucket) {
      if (!this.s3Client) {
        this.s3Client = new S3Client({ region: config.awsRegion });
      }
      return this.s3Client;
    }
    return null;
  }

  async createEvidenceUploadTarget(input: {
    deliveryId: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    actorUserId: string;
    actorRole: UserRole;
  }): Promise<{
    storageMode: 'aws-s3-presigned' | 'local-verified-store';
    uploadMethod: 'PUT';
    uploadUrl: string;
    objectKey: string;
    expiresInSeconds: number;
    retrievalUrl: string;
  }> {
    if (!ALLOWED_EVIDENCE_MIME_TYPES.has(input.contentType)) {
      throw new AppError(
        400,
        'INVALID_FILE_TYPE',
        `Unsupported file type ${input.contentType}. Allowed: JPEG, PNG, WEBP, PDF.`
      );
    }
    if (input.sizeBytes <= 0 || input.sizeBytes > MAX_EVIDENCE_BYTES) {
      throw new AppError(
        400,
        'INVALID_FILE_SIZE',
        `Evidence file size must be between 1 byte and ${MAX_EVIDENCE_BYTES} bytes (5 MB).`
      );
    }

    const delivery = await this.repo.getDeliveryById(input.deliveryId);
    if (!delivery) {
      throw new AppError(404, 'DELIVERY_NOT_FOUND', 'Delivery not found');
    }
    if (
      input.actorRole !== 'ADMIN' &&
      delivery.volunteerId !== input.actorUserId
    ) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only the assigned volunteer or an admin may upload delivery evidence'
      );
    }
    if (
      delivery.status !== 'PICKED_UP' &&
      delivery.status !== 'IN_TRANSIT' &&
      delivery.status !== 'DELIVERED'
    ) {
      throw new AppError(
        409,
        'INVALID_DELIVERY_STATE',
        `Pickup must be confirmed before uploading evidence (current status: ${delivery.status})`
      );
    }

    const safeName = sanitizeFileName(input.fileName);
    const objectKey = `evidence/${delivery.id}/${crypto.randomUUID().slice(0, 8)}-${safeName}`;
    const s3 = this.getS3Client();

    if (s3 && config.s3EvidenceBucket) {
      const putCmd = new PutObjectCommand({
        Bucket: config.s3EvidenceBucket,
        Key: objectKey,
        ContentType: input.contentType,
      });
      const uploadUrl = await getSignedUrl(s3, putCmd, { expiresIn: 300 });
      const retrievalUrl = `/api/deliveries/${delivery.id}/evidence-file?key=${encodeURIComponent(objectKey)}`;

      return {
        storageMode: 'aws-s3-presigned',
        uploadMethod: 'PUT',
        uploadUrl,
        objectKey,
        expiresInSeconds: 300,
        retrievalUrl,
      };
    }

    return {
      storageMode: 'local-verified-store',
      uploadMethod: 'PUT',
      uploadUrl: `/api/deliveries/${delivery.id}/evidence-upload?key=${encodeURIComponent(objectKey)}`,
      objectKey,
      expiresInSeconds: 300,
      retrievalUrl: `/api/deliveries/${delivery.id}/evidence-file?key=${encodeURIComponent(objectKey)}`,
    };
  }

  async saveLocalEvidenceBytes(input: {
    deliveryId: string;
    objectKey: string;
    contentType: string;
    data: Buffer;
    actorUserId: string;
    actorRole: UserRole;
  }): Promise<{ objectKey: string; sizeBytes: number; retrievalUrl: string }> {
    if (!ALLOWED_EVIDENCE_MIME_TYPES.has(input.contentType)) {
      throw new AppError(
        400,
        'INVALID_FILE_TYPE',
        `Unsupported file type ${input.contentType}`
      );
    }
    if (input.data.byteLength <= 0 || input.data.byteLength > MAX_EVIDENCE_BYTES) {
      throw new AppError(400, 'INVALID_FILE_SIZE', 'File exceeds 5 MB limit');
    }

    const delivery = await this.repo.getDeliveryById(input.deliveryId);
    if (!delivery) {
      throw new AppError(404, 'DELIVERY_NOT_FOUND', 'Delivery not found');
    }
    if (
      input.actorRole !== 'ADMIN' &&
      delivery.volunteerId !== input.actorUserId
    ) {
      throw new AppError(403, 'FORBIDDEN', 'Not assigned to this delivery');
    }

    const safeFileName = sanitizeFileName(path.basename(input.objectKey));
    const targetDir = path.join(config.localUploadDir, delivery.id);
    await fs.mkdir(targetDir, { recursive: true });
    const targetPath = path.join(targetDir, safeFileName);
    await fs.writeFile(targetPath, input.data);

    return {
      objectKey: input.objectKey,
      sizeBytes: input.data.byteLength,
      retrievalUrl: `/api/deliveries/${delivery.id}/evidence-file?key=${encodeURIComponent(safeFileName)}`,
    };
  }

  async getEvidenceAccess(deliveryId: string): Promise<{
    mode: 'aws-s3-presigned' | 'local-verified-store';
    url: string;
    requiresAuthHeader: boolean;
  }> {
    const delivery = await this.repo.getDeliveryById(deliveryId);
    if (!delivery || !delivery.evidence) {
      throw new AppError(404, 'EVIDENCE_NOT_FOUND', 'Delivery evidence not found');
    }
    const s3 = this.getS3Client();
    if (
      s3 &&
      config.s3EvidenceBucket &&
      !delivery.evidence.url.includes('simulated-receipt')
    ) {
      const getCmd = new GetObjectCommand({
        Bucket: config.s3EvidenceBucket,
        Key: delivery.evidence.key,
      });
      const signedGetUrl = await getSignedUrl(s3, getCmd, { expiresIn: 300 });
      return {
        mode: 'aws-s3-presigned',
        url: signedGetUrl,
        requiresAuthHeader: false,
      };
    }
    return {
      mode: 'local-verified-store',
      url: delivery.evidence.url,
      requiresAuthHeader: true,
    };
  }

  async readLocalEvidenceBytes(
    deliveryId: string,
    keyParam: string
  ): Promise<{ filePath: string; fileName: string }> {
    const safeFileName = sanitizeFileName(path.basename(keyParam));
    const filePath = path.join(config.localUploadDir, deliveryId, safeFileName);
    try {
      await fs.access(filePath);
      return { filePath, fileName: safeFileName };
    } catch {
      throw new AppError(404, 'EVIDENCE_NOT_FOUND', 'Evidence file not found');
    }
  }

  async recordEvidenceMetadata(input: {
    deliveryId: string;
    objectKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    url: string;
    notes?: string;
    actorUserId: string;
    actorRole: UserRole;
  }) {
    if (!ALLOWED_EVIDENCE_MIME_TYPES.has(input.contentType)) {
      throw new AppError(
        400,
        'INVALID_FILE_TYPE',
        `Unsupported file type ${input.contentType}`
      );
    }
    if (input.sizeBytes <= 0 || input.sizeBytes > MAX_EVIDENCE_BYTES) {
      throw new AppError(400, 'INVALID_FILE_SIZE', 'Invalid evidence file size');
    }
    const evidence: DeliveryEvidence = {
      key: input.objectKey,
      url: input.url,
      fileName: sanitizeFileName(input.fileName),
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      uploadedAt: new Date().toISOString(),
      uploadedByUserId: input.actorUserId,
      notes: input.notes,
    };

    return this.repo.attachDeliveryEvidence({
      deliveryId: input.deliveryId,
      evidence,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
    });
  }
}
