import {
  CloudWatchClient,
  PutMetricDataCommand,
  type StandardUnit,
} from '@aws-sdk/client-cloudwatch';
import { config } from '../config/env.js';

export interface StructuredLogEntry {
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  event: string;
  message: string;
  mode: string;
  meta?: Record<string, unknown>;
}

class TelemetryService {
  private cwClient: CloudWatchClient | null = null;
  private recentLogs: StructuredLogEntry[] = [];

  private getClient(): CloudWatchClient | null {
    if (config.mode !== 'aws') return null;
    if (!this.cwClient) {
      this.cwClient = new CloudWatchClient({ region: config.awsRegion });
    }
    return this.cwClient;
  }

  private record(entry: StructuredLogEntry) {
    this.recentLogs.unshift(entry);
    if (this.recentLogs.length > 100) {
      this.recentLogs.length = 100;
    }
    // Suppress noisy logs during Vitest unit runs unless explicitly enabled
    if (process.env.VITEST && entry.level === 'INFO') return;
    if (entry.level === 'ERROR') {
      console.error(JSON.stringify(entry));
    } else if (entry.level === 'WARN') {
      console.warn(JSON.stringify(entry));
    } else {
      console.log(JSON.stringify(entry));
    }
  }

  logInfo(event: string, message: string, meta?: Record<string, unknown>) {
    this.record({
      timestamp: new Date().toISOString(),
      level: 'INFO',
      event,
      message,
      mode: config.mode,
      meta,
    });
  }

  logWarn(event: string, message: string, meta?: Record<string, unknown>) {
    this.record({
      timestamp: new Date().toISOString(),
      level: 'WARN',
      event,
      message,
      mode: config.mode,
      meta,
    });
  }

  logError(event: string, message: string, meta?: Record<string, unknown>) {
    this.record({
      timestamp: new Date().toISOString(),
      level: 'ERROR',
      event,
      message,
      mode: config.mode,
      meta,
    });
  }

  async putMetric(
    metricName: string,
    value: number,
    unit: StandardUnit = 'Count',
    dimensions: Record<string, string> = {}
  ): Promise<boolean> {
    const client = this.getClient();
    if (!client) return false;
    try {
      await client.send(
        new PutMetricDataCommand({
          Namespace: config.cloudWatchNamespace,
          MetricData: [
            {
              MetricName: metricName,
              Timestamp: new Date(),
              Value: value,
              Unit: unit,
              Dimensions: Object.entries(dimensions).map(([Name, Value]) => ({
                Name,
                Value,
              })),
            },
          ],
        })
      );
      return true;
    } catch (err) {
      this.logWarn('CLOUDWATCH_METRIC_FAILED', 'CloudWatch metric publish failed', {
        metricName,
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  getRecentLogs(limit = 30): StructuredLogEntry[] {
    return this.recentLogs.slice(0, limit);
  }
}

export const telemetryService = new TelemetryService();
