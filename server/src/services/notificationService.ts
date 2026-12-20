import crypto from 'node:crypto';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { config } from '../config/env.js';
import type { OperationalNotification } from '../types/domain.js';
import { telemetryService } from './telemetryService.js';

export interface NotificationSink {
  saveNotification(notification: OperationalNotification): Promise<void>;
}

class NotificationService {
  private snsClient: SNSClient | null = null;

  private getSnsClient(): SNSClient | null {
    if (config.mode !== 'aws' || !config.snsAlertsTopicArn) return null;
    if (!this.snsClient) {
      this.snsClient = new SNSClient({ region: config.awsRegion });
    }
    return this.snsClient;
  }

  async dispatchAlert(
    sink: NotificationSink,
    input: {
      severity: 'CRITICAL' | 'WARNING' | 'INFO';
      channel: 'SNS' | 'EVENTBRIDGE' | 'SYSTEM';
      title: string;
      message: string;
      relatedEntityId?: string;
    }
  ): Promise<OperationalNotification> {
    let publishedToAwsSns = false;
    const sns = this.getSnsClient();
    if (sns && config.snsAlertsTopicArn) {
      try {
        await sns.send(
          new PublishCommand({
            TopicArn: config.snsAlertsTopicArn,
            Subject: `[WARMGRID ${input.severity}] ${input.title}`.slice(0, 100),
            Message: JSON.stringify({
              severity: input.severity,
              channel: input.channel,
              title: input.title,
              message: input.message,
              relatedEntityId: input.relatedEntityId,
              timestamp: new Date().toISOString(),
            }),
          })
        );
        publishedToAwsSns = true;
      } catch (err) {
        telemetryService.logWarn('SNS_PUBLISH_FAILED', 'SNS publish failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const notification: OperationalNotification = {
      id: `notif-${crypto.randomUUID().slice(0, 8)}`,
      severity: input.severity,
      channel: input.channel,
      title: input.title,
      message: input.message,
      relatedEntityId: input.relatedEntityId,
      publishedToAwsSns,
      createdAt: new Date().toISOString(),
    };

    await sink.saveNotification(notification);
    telemetryService.logInfo('OPERATIONAL_ALERT', input.title, {
      severity: input.severity,
      channel: input.channel,
      publishedToAwsSns,
    });
    return notification;
  }
}

export const notificationService = new NotificationService();
