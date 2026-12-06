export type CloudProvider = 'aws' | 'gcp' | 'azure' | 'kubernetes';

export type ResourceCategory =
  | 'compute'
  | 'database'
  | 'kubernetes'
  | 'storage'
  | 'network'
  | 'gpu';

export type NecessityVerdict =
  | 'Eliminate'
  | 'Rightsize'
  | 'Rearchitect'
  | 'Schedule'
  | 'Optimal';

export type OptimizationMode = 'conservative' | 'balanced' | 'aggressive';

export type InputFormat = 'terraform' | 'json' | 'kubernetes';

export interface ParsedResource {
  id: string;
  tfType: string;
  tfName: string;
  provider: CloudProvider;
  category: ResourceCategory;
  region: string;
  instanceSpec: string;
  count: number;
  vcpu: number;
  memoryGb: number;
  storageGb: number;
  environment: 'prod' | 'staging' | 'dev' | 'unknown';
  cpuUtilization: number; // 0-100
  memUtilization: number; // 0-100
  hoursPerDay: number; // 0-24
  attached: boolean;
  multiAz: boolean;
  spotEligible: boolean;
  monthlyCostOverride?: number;
  rawBlock?: string;
}

export interface InstanceSpecInfo {
  name: string;
  provider: CloudProvider;
  category: ResourceCategory;
  vcpu: number;
  memoryGb: number;
  monthlyCost: number; // USD for 730 hours on-demand
  tdpWatts: number;
  arch: 'x86_64' | 'arm64' | 'gpu' | 'managed';
  recommendedGraviton?: string;
  recommendedSmaller?: string;
}

export interface RegionInfo {
  id: string;
  provider: CloudProvider;
  name: string;
  location: string;
  gco2PerKwh: number;
  renewablePct: number;
  carbonNeutral: boolean;
  pue: number;
  priceIndex: number; // 1.0 = us-east-1 baseline
  energyMix: string;
  latencyDeltaUsEastMs: number;
  latencyDeltaEuMs: number;
}

export interface ResourceAnalysis {
  resource: ParsedResource;
  verdict: NecessityVerdict;
  verdictReason: string;
  isNeeded: boolean;
  currentMonthlyCost: number;
  optimizedMonthlyCost: number;
  monthlySavings: number;
  savingsPct: number;
  currentMonthlyKwh: number;
  optimizedMonthlyKwh: number;
  currentMonthlyCo2Kg: number;
  optimizedMonthlyCo2Kg: number;
  co2ReductionKg: number;
  co2ReductionPct: number;
  recommendedSpec: string;
  recommendedCount: number;
  recommendedHoursPerDay: number;
  benchmarkTargetCpu: number;
  benchmarkTargetMem: number;
  efficiencyScore: number; // 0-100
  riskLevel: 'Low' | 'Medium' | 'High';
  actionSummary: string;
  enabled: boolean;
  terraformOriginal: string;
  terraformOptimized: string;
}

export interface Recommendation {
  id: string;
  resourceId: string;
  title: string;
  category: 'Elimination' | 'Rightsizing' | 'Architecture' | 'Scheduling' | 'Storage' | 'Carbon Shift';
  impactMonthlyUsd: number;
  impactMonthlyCo2Kg: number;
  risk: 'Low' | 'Medium' | 'High';
  effort: '5 min' | '30 min' | '2 hrs' | '1 day';
  confidence: number; // 0-100
  rationale: string;
  benchmarkComparison: string;
}

export interface RegionAlternative {
  region: RegionInfo;
  projectedMonthlyCost: number;
  costDeltaUsd: number;
  costDeltaPct: number;
  projectedMonthlyCo2Kg: number;
  co2SavedKg: number;
  co2SavedPct: number;
  fitScore: number; // 0-100
  tradeoffNote: string;
}

export interface OffsetPortfolio {
  id: string;
  name: string;
  provider: string;
  methodology: string;
  registry: string;
  pricePerTonUsd: number;
  permanenceYears: string;
  monthlyOffsetCostUsd: number;
  coBenefits: string;
}

export interface BenchmarkSummary {
  metric: string;
  yours: number;
  optimal: number;
  unit: string;
  status: 'Optimal' | 'Underutilized' | 'Wasteful';
}

export interface AnalysisResult {
  presetName: string;
  detectedFormat: InputFormat;
  primaryRegion: RegionInfo;
  targetRegion: RegionInfo;
  resources: ResourceAnalysis[];
  recommendations: Recommendation[];
  regionAlternatives: RegionAlternative[];
  offsetPortfolios: OffsetPortfolio[];
  benchmarks: BenchmarkSummary[];
  totals: {
    currentMonthlyCost: number;
    optimizedMonthlyCost: number;
    monthlySavings: number;
    annualSavings: number;
    savingsPct: number;
    currentMonthlyCo2Kg: number;
    optimizedMonthlyCo2Kg: number;
    withRegionShiftCo2Kg: number;
    co2SavedKg: number;
    co2SavedPct: number;
    necessityScore: number; // % of spend that is actually needed
    wasteMonthlyUsd: number;
    totalVcpuBefore: number;
    totalVcpuAfter: number;
    eliminatedCount: number;
    rightsizedCount: number;
  };
  terraformOutput: string;
  terraformOriginal: string;
  parseWarnings: string[];
}
