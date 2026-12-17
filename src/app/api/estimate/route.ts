import { NextRequest, NextResponse } from 'next/server';
import { getPilotLimit } from '@/data/pilot-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface EstimateParams {
  serviceType: string;
  jurisdiction: string;
  pageCount: number;
  urgency: 'standard' | 'expedited';
  currency: 'USD' | 'CAD' | 'GBP';
}

const SERVICE_RATES: Record<string, { basePageRateUSD: number; name: string; standardTurnaround: string }> = {
  'Litigation Support': {
    basePageRateUSD: 28,
    name: 'Litigation Support',
    standardTurnaround: '3–5 Business Days',
  },
  'Contract Review': {
    basePageRateUSD: 24,
    name: 'Contract Review',
    standardTurnaround: '3–5 Business Days',
  },
  'Legal Research & Writing': {
    basePageRateUSD: 26,
    name: 'Legal Research & Writing',
    standardTurnaround: '3–5 Business Days',
  },
  'eDiscovery & Document Review': {
    basePageRateUSD: 18,
    name: 'eDiscovery & Document Review',
    standardTurnaround: '3–5 Business Days',
  },
  'Contract Lifecycle Management (CLM)': {
    basePageRateUSD: 25,
    name: 'Contract Lifecycle Management (CLM)',
    standardTurnaround: '3–5 Business Days',
  },
  'Compliance & Regulatory Support': {
    basePageRateUSD: 28,
    name: 'Compliance & Regulatory Support',
    standardTurnaround: '3–5 Business Days',
  },
  'Paralegal & Virtual Legal Assistance': {
    basePageRateUSD: 20,
    name: 'Paralegal & Virtual Legal Assistance',
    standardTurnaround: '3–5 Business Days',
  },
  'Legal Operations Support': {
    basePageRateUSD: 25,
    name: 'Legal Operations Support',
    standardTurnaround: '3–5 Business Days',
  },
  // Legacy aliases
  'litigation-brief': { basePageRateUSD: 28, name: 'Litigation Support', standardTurnaround: '3–5 Business Days' },
  'contract-review': { basePageRateUSD: 24, name: 'Contract Review', standardTurnaround: '3–5 Business Days' },
  'legal-research': { basePageRateUSD: 26, name: 'Legal Research & Writing', standardTurnaround: '3–5 Business Days' },
  'ediscovery': { basePageRateUSD: 18, name: 'eDiscovery & Document Review', standardTurnaround: '3–5 Business Days' },
};

const CURRENCY_MULTIPLIERS: Record<string, { rate: number; symbol: string }> = {
  USD: { rate: 1.0, symbol: '$' },
  CAD: { rate: 1.38, symbol: 'CA$' },
  GBP: { rate: 0.79, symbol: '£' },
};

function calculateEstimate(params: EstimateParams) {
  const service = SERVICE_RATES[params.serviceType] || SERVICE_RATES['Litigation Support'];
  const currencyInfo = CURRENCY_MULTIPLIERS[params.currency] || CURRENCY_MULTIPLIERS['CAD'];
  const thresholdObj = getPilotLimit(params.currency);

  const pages = Math.max(1, Math.min(params.pageCount || 10, 500));
  const urgencyMultiplier =
    params.urgency === 'expedited'
      ? 1.25
      : 1.0;

  // Volume discount tiers for larger matters
  let volumeDiscount = 1.0;
  if (pages > 50) volumeDiscount = 0.85;
  else if (pages > 20) volumeDiscount = 0.92;

  // Document pricing calculation with flexible floor for trial scopes
  const calculatedUSD = pages * service.basePageRateUSD * urgencyMultiplier * volumeDiscount;
  const basePriceUSD = Math.max(25, Math.round(calculatedUSD));
  const finalPrice = Math.round(basePriceUSD * currencyInfo.rate);

  // Compute CAD equivalent and currency trial qualification (CA$200 / US$150 / £120)
  const usdToCad = CURRENCY_MULTIPLIERS['CAD'].rate;
  const finalPriceCad = params.currency === 'CAD'
    ? finalPrice
    : Math.round(basePriceUSD * usdToCad);
  const isTrialEligible = finalPrice <= thresholdObj.amount;

  const turnaround =
    params.urgency === 'expedited'
      ? '2–3 Business Days (Subject to Confirmation)'
      : '3–5 Business Days (Standard)';

  const complexity = pages > 30 ? 'Complex Multi-Issue' : pages > 12 ? 'Moderate' : 'Standard';
  const estimatedHours = Number((pages * 0.45 * (urgencyMultiplier > 1 ? 0.9 : 1)).toFixed(1));

  return {
    success: true,
    source: 'estimator_engine',
    estimateId: `EST-LEX-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
    serviceType: service.name,
    jurisdiction: params.jurisdiction,
    currency: params.currency,
    currencySymbol: currencyInfo.symbol,
    pageCount: pages,
    wordCount: pages * 280, // Approx 280 words/page legal standard
    estimatedHours: Math.max(1.5, estimatedHours),
    estimatedPrice: finalPrice,
    finalPriceCad,
    isTrialEligible,
    isPilotEligible: isTrialEligible,
    pilotValueLimit: thresholdObj.formatted,
    pilotValueLimitAmount: thresholdObj.amount,
    trialLimitAmount: thresholdObj.amount,
    trialLimitFormatted: thresholdObj.formatted,
    trialLimitCad: 200,
    priceAmount: `${currencyInfo.symbol}${finalPrice.toLocaleString()}`,
    turnaround,
    complexity,
    oversightTier: 'Senior Advocate Review + Multi-Tier QA',
    summary: `${service.name} scope for ${pages} pages with ${turnaround.toLowerCase()} delivery. Timeline confirmed prior to commencement.`,
  };
}

export async function POST(req: NextRequest) {
  const reject = (status = 400) =>
    NextResponse.json({ success: false, error: 'Provide service, page count, urgency and currency only.' }, { status });
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return reject(415);
  const size = Number(req.headers.get('content-length'));
  if (!Number.isSafeInteger(size) || size < 1 || size > 1024) return reject(413);
  let data;
  try {
    data = await req.json();
  } catch {
    return reject();
  }
  if (!data || typeof data !== 'object' ||
      Object.keys(data).some(k => !['serviceType', 'pageCount', 'urgency', 'currency'].includes(k)) ||
      typeof data.serviceType !== 'string' || !Object.prototype.hasOwnProperty.call(SERVICE_RATES, data.serviceType) ||
      !['CAD', 'GBP', 'USD'].includes(data.currency) || !['standard', 'expedited'].includes(data.urgency) ||
      !Number.isSafeInteger(data.pageCount) || data.pageCount < 1 || data.pageCount > 500) return reject();

  return NextResponse.json(calculateEstimate({ ...data, jurisdiction: 'Unspecified' }),
    { headers: { 'Cache-Control': 'no-store' } });
}
