import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  Cpu,
  Lock,
  Scale,
  ShieldCheck,
  Snowflake,
  Truck,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';

const CAPABILITIES = [
  {
    icon: Scale,
    title: 'Deterministic Resource Allocation',
    description:
      'Transparent 100-point scoring weights cold-wave urgency, Haversine distance, stock sufficiency, and volunteer readiness before reserving a single blanket.',
  },
  {
    icon: Lock,
    title: 'Atomic Concurrency Protection',
    description:
      'DynamoDB conditional transactions and optimistic locking guarantee competing coordinators or volunteers can never oversell or double-claim stock.',
  },
  {
    icon: Cpu,
    title: 'Grounded Bedrock Intelligence',
    description:
      'Amazon Bedrock summarizes shelter demand, forecasts category deficits, and explains allocations strictly from verified database records with offline fallback.',
  },
  {
    icon: Truck,
    title: 'Verified Last-Mile Custody',
    description:
      'Full delivery chain from pickup confirmation and presigned S3 handover evidence to final shelter coordinator receipt acknowledgement.',
  },
];

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-950 text-brand-300">
              <Snowflake className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-wider text-brand-950">
                WARMGRID
              </span>
              <span className="block text-[11px] text-slate-500">
                Winter Hacks 2026 · AWS Builder Center
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to={user ? '/dashboard' : '/auth'}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800"
            >
              {user ? 'Open Operations Hub' : 'Launch Platform'}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden bg-brand-950 py-20 text-white">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="max-w-3xl"
            >
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-500/20 px-3 py-1 text-xs font-semibold text-brand-200 ring-1 ring-brand-400/30">
                <ShieldCheck className="h-3.5 w-3.5" />
                AI-Powered Winter Relief Intelligence & Distribution Network
              </span>
              <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
                Every blanket should reach someone who needs it.
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-slate-300">
                WARMGRID turns fragmented winter donation drives into a
                coordinated, race-safe logistics workflow connecting collection
                centres, shelters, volunteers, and serverless AWS intelligence.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  to={user ? '/dashboard' : '/auth'}
                  className="inline-flex items-center gap-2 rounded-lg bg-ember-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-ember-400"
                >
                  {user ? 'Go to Live Dashboard' : 'Sign In / Try Guided Demo'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#architecture"
                  className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
                >
                  Explore Capabilities
                </a>
              </div>
            </motion.div>
          </div>
        </section>

        <section id="architecture" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-slate-900">
              Built for Real Winter Relief Logistics
            </h2>
            <p className="mt-2 text-slate-600">
              Engineered to prevent the four failures common in emergency supply
              coordination: invisible idle inventory, concurrent double-claims,
              unverified deliveries, and hallucinated AI forecasts.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {CAPABILITIES.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-900">
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-slate-200 bg-white py-14">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 md:grid-cols-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-brand-700">
                <Boxes className="h-4 w-4" />
                Serverless AWS Stack
              </div>
              <p className="mt-2 text-sm text-slate-600">
                API Gateway, AWS Lambda, DynamoDB single-table transactions, S3
                presigned evidence uploads, Cognito RBAC, SNS alerts,
                EventBridge shortage scans, CloudWatch, and Amazon Bedrock.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-brand-700">
                <CheckCircle2 className="h-4 w-4" />
                Four Operational Roles
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Dedicated role-guarded experiences for Administrators, Shelter
                Coordinators, Collection Centre Managers, and Last-Mile
                Volunteers.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-brand-700">
                <ShieldCheck className="h-4 w-4" />
                Zero-Setup Judge Mode
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Starts immediately with clearly labeled simulated winter-relief
                data while sharing 100% of domain logic with the AWS SAM cloud
                template.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
