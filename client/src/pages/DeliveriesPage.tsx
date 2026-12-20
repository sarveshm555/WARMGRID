import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileCheck2,
  PackageCheck,
  Truck,
  Upload,
} from 'lucide-react';
import {
  AlertBanner,
  Card,
  PageFrame,
  StatusBadge,
} from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { apiRequest, getApiBaseUrl, getStoredToken } from '../lib/api';
import {
  formatCategory,
  formatDateTime,
  statusBadgeTone,
} from '../lib/format';
import type { DeliveryAssignment } from '../types';

const STAGES = [
  'ASSIGNED',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'ACKNOWLEDGED',
] as const;

export function DeliveriesPage() {
  const { user, hasRole } = useAuth();
  const [deliveries, setDeliveries] = useState<DeliveryAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadDeliveries = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ deliveries: DeliveryAssignment[] }>(
        '/deliveries'
      );
      setDeliveries(res.deliveries);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load deliveries'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDeliveries();
  }, []);

  const runAction = async (
    deliveryId: string,
    endpoint: string,
    successMsg: string,
    body?: Record<string, unknown>
  ) => {
    setError(null);
    setNotice(null);
    setBusyId(deliveryId);
    try {
      await apiRequest(`/deliveries/${deliveryId}${endpoint}`, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      });
      setNotice(successMsg);
      await loadDeliveries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const uploadEvidenceFile = async (deliveryId: string, file: File) => {
    setError(null);
    setNotice(null);
    setBusyId(deliveryId);
    try {
      // 1. Request presigned S3 upload URL or local verified upload URL
      const target = await apiRequest<{
        storageMode: 'aws-s3-presigned' | 'local-verified-store';
        uploadUrl: string;
        objectKey: string;
        retrievalUrl: string;
      }>(`/deliveries/${deliveryId}/evidence-url`, {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type || 'image/png',
          sizeBytes: file.size,
        }),
      });

      // 2. Upload binary directly to S3 or local signed endpoint
      let finalRetrievalUrl = target.retrievalUrl;
      if (target.storageMode === 'aws-s3-presigned') {
        const s3Res = await fetch(target.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type || 'image/png' },
          body: file,
        });
        if (!s3Res.ok) {
          throw new Error(`S3 upload failed (${s3Res.status})`);
        }
      } else {
        const baseUrl = getApiBaseUrl();
        const urlPath = target.uploadUrl.startsWith('/api')
          ? `${baseUrl}${target.uploadUrl.slice(4)}`
          : target.uploadUrl;
        const putRes = await fetch(urlPath, {
          method: 'PUT',
          headers: {
            'Content-Type': file.type || 'image/png',
            Authorization: `Bearer ${getStoredToken()}`,
          },
          body: file,
        });
        if (!putRes.ok) {
          throw new Error(`Local evidence upload failed (${putRes.status})`);
        }
        const saved = await putRes.json();
        finalRetrievalUrl = saved.retrievalUrl ?? finalRetrievalUrl;
      }

      // 3. Record verified metadata on delivery
      await apiRequest(`/deliveries/${deliveryId}/evidence`, {
        method: 'POST',
        body: JSON.stringify({
          objectKey: target.objectKey,
          fileName: file.name,
          contentType: file.type || 'image/png',
          sizeBytes: file.size,
          url: finalRetrievalUrl,
          notes: notesById[deliveryId] || 'Handover photo verified',
        }),
      });

      setNotice(
        `Evidence "${file.name}" uploaded (${target.storageMode}) and attached to ${deliveryId}.`
      );
      await loadDeliveries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evidence upload failed');
    } finally {
      setBusyId(null);
    }
  };

  const inspectEvidence = async (deliveryId: string) => {
    setError(null);
    try {
      const access = await apiRequest<{
        mode: string;
        url: string;
        requiresAuthHeader: boolean;
      }>(`/deliveries/${deliveryId}/evidence-access`);

      if (!access.requiresAuthHeader) {
        window.open(access.url, '_blank', 'noopener,noreferrer');
        return;
      }

      const baseUrl = getApiBaseUrl();
      const targetUrl = access.url.startsWith('/api')
        ? `${baseUrl}${access.url.slice(4)}`
        : access.url;
      const resp = await fetch(targetUrl, {
        headers: { Authorization: `Bearer ${getStoredToken()}` },
      });
      if (!resp.ok) {
        throw new Error(`Unable to fetch evidence (${resp.status})`);
      }
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect proof');
    }
  };

  const uploadGeneratedSampleProof = async (deliveryId: string) => {
    // Generate a valid minimal PNG image in-browser for quick demo testing
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 480, 240);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('WARMGRID DELIVERY PROOF', 28, 48);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '15px sans-serif';
      ctx.fillText(`Delivery ID: ${deliveryId}`, 28, 92);
      ctx.fillText(`Timestamp: ${new Date().toISOString()}`, 28, 124);
      ctx.fillStyle = '#10b981';
      ctx.fillText('VERIFIED HANDOVER EVIDENCE', 28, 174);
    }
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    const file = new File(
      [blob ?? new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])],
      `handover-${deliveryId}.png`,
      { type: 'image/png' }
    );
    await uploadEvidenceFile(deliveryId, file);
  };

  return (
    <PageFrame
      title="Delivery Tracking & Custody Verification"
      subtitle="End-to-end delivery lifecycle from pickup confirmation and S3 evidence upload to shelter receipt acknowledgement."
    >
      {error && (
        <AlertBanner
          tone="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}
      {notice && (
        <AlertBanner
          tone="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      )}

      {loading ? (
        <Card className="p-6 text-sm text-slate-500">Loading deliveries...</Card>
      ) : (
        <div className="space-y-4">
          {deliveries.map((d) => {
            const canActVolunteer =
              user?.role === 'ADMIN' ||
              (user?.role === 'VOLUNTEER' && d.volunteerId === user?.id);
            const canAcknowledge = hasRole('ADMIN', 'SHELTER_COORDINATOR');
            const stageIdx = STAGES.indexOf(
              d.status as (typeof STAGES)[number]
            );

            return (
              <Card key={d.id} className="p-5">
                <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-700">
                        {d.id}
                      </span>
                      <StatusBadge tone={statusBadgeTone(d.status)}>
                        {d.status}
                      </StatusBadge>
                      {d.isSimulated && (
                        <StatusBadge tone="amber">SIMULATED</StatusBadge>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-900">
                      {d.quantity} {formatCategory(d.category)} · {d.centreName}{' '}
                      → {d.shelterName}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Courier: {d.volunteerName ?? 'Unclaimed'} · Distance:{' '}
                      {d.distanceKm} km · Updated {formatDateTime(d.updatedAt)}
                    </p>
                  </div>
                </div>

                {/* Stage Stepper */}
                <div className="my-4 grid grid-cols-5 gap-2">
                  {STAGES.map((stage, i) => {
                    const done = stageIdx >= i;
                    return (
                      <div
                        key={stage}
                        className={`rounded-lg border px-2 py-2 text-center text-[11px] font-semibold ${
                          done
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-slate-50 text-slate-400'
                        }`}
                      >
                        {stage.replace('_', ' ')}
                      </div>
                    );
                  })}
                </div>

                {/* Evidence Box */}
                {d.evidence && (
                  <div className="mb-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <FileCheck2 className="h-5 w-5 text-emerald-600" />
                      <div className="text-xs">
                        <p className="font-semibold text-slate-900">
                          Verified Evidence: {d.evidence.fileName}
                        </p>
                        <p className="text-slate-500">
                          {d.evidence.contentType} ·{' '}
                          {Math.round(d.evidence.sizeBytes / 1024)} KB ·
                          Uploaded {formatDateTime(d.evidence.uploadedAt)}
                        </p>
                        {d.evidence.notes && (
                          <p className="mt-0.5 text-slate-600">
                            “{d.evidence.notes}”
                          </p>
                        )}
                      </div>
                    </div>
                    {d.evidence.url && (
                      <button
                        type="button"
                        onClick={() => inspectEvidence(d.id)}
                        className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-slate-50"
                      >
                        Inspect Proof
                      </button>
                    )}
                  </div>
                )}

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {d.status === 'ASSIGNED' && canActVolunteer && (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() =>
                        runAction(
                          d.id,
                          '/pickup',
                          `Confirmed pickup for ${d.id}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      Confirm Pickup
                    </button>
                  )}

                  {d.status === 'PICKED_UP' && canActVolunteer && (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() =>
                        runAction(
                          d.id,
                          '/in-transit',
                          `Marked ${d.id} in transit`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Mark In Transit
                    </button>
                  )}

                  {(d.status === 'PICKED_UP' || d.status === 'IN_TRANSIT') &&
                    canActVolunteer && (
                      <>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3.5 py-2 text-xs font-semibold text-brand-800 hover:bg-brand-100">
                          <Upload className="h-3.5 w-3.5" />
                          Upload Evidence Photo/PDF
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,application/pdf"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) uploadEvidenceFile(d.id, file);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => uploadGeneratedSampleProof(d.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Generate & Attach Demo Proof PNG
                        </button>
                        <button
                          type="button"
                          disabled={busyId === d.id || !d.evidence}
                          onClick={() =>
                            runAction(
                              d.id,
                              '/deliver',
                              `Confirmed delivery at ${d.shelterName}!`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirm Delivery
                        </button>
                      </>
                    )}

                  {d.status === 'DELIVERED' && canAcknowledge && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Shelter receipt note (optional)"
                        value={notesById[d.id] ?? ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({
                            ...prev,
                            [d.id]: e.target.value,
                          }))
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() =>
                          runAction(
                            d.id,
                            '/acknowledge',
                            `Shelter receipt acknowledged! Inventory & demand counts finalized.`,
                            { notes: notesById[d.id] || undefined }
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Acknowledge Receipt (Shelter)
                      </button>
                    </div>
                  )}

                  {d.status === 'ACKNOWLEDGED' && (
                    <span className="text-xs font-medium text-emerald-700">
                      Completed & Verified on {formatDateTime(d.acknowledgedAt)}
                      {d.acknowledgementNotes
                        ? ` — “${d.acknowledgementNotes}”`
                        : ''}
                    </span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </PageFrame>
  );
}
