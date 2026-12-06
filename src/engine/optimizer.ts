import { INSTANCE_CATALOG, REGIONS, lookupInstanceSpec, lookupRegion } from './catalog';
import type { ParseOutput } from './parser';
import type {
  AnalysisResult,
  BenchmarkSummary,
  NecessityVerdict,
  OffsetPortfolio,
  OptimizationMode,
  ParsedResource,
  Recommendation,
  RegionAlternative,
  RegionInfo,
  ResourceAnalysis,
} from './types';

const HOURS_PER_MONTH = 730;
const BENCHMARK_TARGET_CPU = 68;
const BENCHMARK_TARGET_MEM = 72;

function estimateBaseMonthlyCost(res: ParsedResource, region: RegionInfo): number {
  if (res.monthlyCostOverride !== undefined) {
    return res.monthlyCostOverride;
  }
  const spec = lookupInstanceSpec(res.instanceSpec);

  if (res.category === 'storage') {
    const ratePerGb = res.instanceSpec === 'gp3' ? 0.08 : res.instanceSpec === 's3-standard' ? 0.023 : 0.1;
    return res.storageGb * ratePerGb * res.count * region.priceIndex;
  }

  if (res.category === 'network') {
    // AWS NAT Gateway ~$32.85/mo + ~$18 avg data processing; ALB ~$22/mo
    const base = res.instanceSpec.includes('nat') ? 48.5 : 24.0;
    return base * res.count * region.priceIndex;
  }

  const unitCost = spec ? spec.monthlyCost : Math.max(30, res.vcpu * 35);
  const multiAzMultiplier = res.category === 'database' && res.multiAz ? 1.92 : 1.0;
  const storageAddon = res.category === 'database' ? res.storageGb * (res.instanceSpec.includes('gp3') ? 0.115 : 0.125) : 0;
  const dutyFactor = res.hoursPerDay / 24;

  return (unitCost * res.count * multiAzMultiplier * dutyFactor + storageAddon) * region.priceIndex;
}

function estimateMonthlyKwh(
  specName: string,
  count: number,
  cpuPct: number,
  hoursPerDay: number,
  category: ParsedResource['category'],
  storageGb: number,
  region: RegionInfo
): number {
  if (category === 'storage') {
    // Cloud SSD power density with 3x replication ~1.5 W per provisioned TB
    return ((storageGb / 1000) * 1.5 * HOURS_PER_MONTH * region.pue * count) / 1000;
  }
  if (category === 'network') {
    return 18 * 0.001 * HOURS_PER_MONTH * region.pue * count;
  }

  const spec = lookupInstanceSpec(specName);
  const tdpWatts = spec?.tdpWatts ?? 65;
  // Server power curve: ~32% idle base + 68% dynamic proportional to CPU utilization
  const activeFactor = 0.32 + 0.68 * Math.min(1, Math.max(0.04, cpuPct / 100));
  const avgWatts = tdpWatts * activeFactor * count;
  const monthlyHours = HOURS_PER_MONTH * (hoursPerDay / 24);
  return (avgWatts * monthlyHours * region.pue) / 1000;
}

function findSmallerSameOrArmSpec(
  currentSpec: string,
  requiredVcpu: number,
  requiredMemGb: number,
  provider: ParsedResource['provider'],
  category: ParsedResource['category'],
  preferArm: boolean
): string {
  const candidates = Object.values(INSTANCE_CATALOG).filter((item) => {
    if (item.provider !== provider) return false;
    if (category === 'database') return item.category === 'database';
    if (category === 'gpu') return item.category === 'gpu';
    return item.category === 'compute';
  });

  // Sort by monthlyCost ascending
  const sorted = [...candidates].sort((a, b) => a.monthlyCost - b.monthlyCost);

  const fitting = sorted.filter((c) => {
    if (c.vcpu < requiredVcpu || c.memoryGb < requiredMemGb) return false;
    if (preferArm && category !== 'gpu') {
      return c.arch === 'arm64' || c.name.startsWith('e2-');
    }
    return true;
  });

  if (fitting.length > 0) return fitting[0].name;

  const fallbackFitting = sorted.filter((c) => c.vcpu >= requiredVcpu && c.memoryGb >= requiredMemGb);
  if (fallbackFitting.length > 0) return fallbackFitting[0].name;

  return lookupInstanceSpec(currentSpec)?.recommendedGraviton ?? currentSpec;
}

function renderOriginalBlock(res: ParsedResource): string {
  if (res.rawBlock) return res.rawBlock;
  if (res.category === 'database') {
    return `resource "${res.tfType}" "${res.tfName}" {
  instance_class    = "${res.instanceSpec}"
  allocated_storage = ${res.storageGb || 100}
  multi_az          = ${res.multiAz}
}`;
  }
  if (res.category === 'kubernetes') {
    return `resource "${res.tfType}" "${res.tfName}" {
  instance_types = ["${res.instanceSpec}"]
  desired_size   = ${res.count}
}`;
  }
  return `resource "${res.tfType}" "${res.tfName}" {
  count         = ${res.count}
  instance_type = "${res.instanceSpec}"
}`;
}

function renderOptimizedBlock(
  res: ParsedResource,
  verdict: NecessityVerdict,
  recSpec: string,
  recCount: number,
  recHours: number,
  monthlySavings: number,
  co2ReductionPct: number,
  spotDiscountApplied: boolean
): string {
  const headerComment = `# [CarbonParse] ${verdict}: saves $${monthlySavings.toFixed(0)}/mo & -${co2ReductionPct.toFixed(0)}% CO2e`;

  if (verdict === 'Eliminate') {
    return `${headerComment}
# ACTION: Decommission unused resource (not needed: ${res.attached ? 'near-zero utilization' : 'unattached/zombie volume'})
# Removed resource "${res.tfType}" "${res.tfName}"`;
  }

  if (res.category === 'storage') {
    return `${headerComment}
resource "${res.tfType}" "${res.tfName}" {
  availability_zone = "${res.region}a"
  size              = ${Math.round(res.storageGb * 0.7)} # Trimmed 30% unused headroom
  type              = "gp3"
  iops              = 3000
  throughput        = 125

  tags = {
    Environment = "${res.environment}"
    ManagedBy   = "CarbonParse"
  }
}`;
  }

  if (res.category === 'network') {
    return `${headerComment}
resource "${res.tfType}" "${res.tfName}" {
  count         = ${recCount} # Consolidated redundant multi-AZ NAT gateways for ${res.environment}
  allocation_id = "eipalloc-0a1b2c3d"
  subnet_id     = "subnet-09f8e7d6"

  tags = {
    Environment = "${res.environment}"
    ManagedBy   = "CarbonParse"
  }
}`;
  }

  if (res.category === 'database') {
    const newStorage = res.storageGb > 300 ? Math.round(res.storageGb * 0.75) : res.storageGb || 100;
    const scheduleTag = recHours < 24 ? `\n    AutoSchedule = "weekdays-10h"` : '';
    return `${headerComment}
resource "${res.tfType}" "${res.tfName}" {
  identifier        = "${res.tfName.replace(/_/g, '-')}"
  instance_class    = "${recSpec}"
  engine            = "postgres"
  allocated_storage = ${newStorage}
  storage_type      = "gp3"
  multi_az          = ${res.environment === 'prod' ? res.multiAz : false}

  tags = {
    Environment = "${res.environment}"${scheduleTag}
    ManagedBy   = "CarbonParse"
  }
}`;
  }

  if (res.category === 'kubernetes') {
    const capacityType = spotDiscountApplied ? 'SPOT' : 'ON_DEMAND';
    return `${headerComment}
resource "${res.tfType}" "${res.tfName}" {
  cluster_name   = "${res.tfName.replace(/_/g, '-')}"
  instance_types = ["${recSpec}"]
  capacity_type  = "${capacityType}"
  desired_size   = ${recCount}
  min_size       = ${Math.max(1, Math.floor(recCount / 2))}
  max_size       = ${Math.max(recCount + 2, recCount * 2)}

  tags = {
    Environment  = "${res.environment}"
    Architecture = "arm64-graviton3"
    ManagedBy    = "CarbonParse"
  }
}`;
  }

  if (res.provider === 'gcp') {
    const preemptible = spotDiscountApplied ? '\n  scheduling {\n    preemptible       = true\n    automatic_restart = false\n  }' : '';
    return `${headerComment}
resource "${res.tfType}" "${res.tfName}" {
  count        = ${recCount}
  name         = "${res.tfName.replace(/_/g, '-')}-\${count.index}"
  machine_type = "${recSpec}"
  zone         = "${res.region}-a"${preemptible}

  labels = {
    environment = "${res.environment}"
    managed_by  = "carbonparse"
  }
}`;
  }

  const spotBlock = spotDiscountApplied
    ? `\n  instance_market_options {\n    market_type = "spot"\n  }`
    : '';
  const scheduleTag = recHours < 24 ? `\n    AutoStop    = "20:00-UTC"` : '';

  return `${headerComment}
resource "${res.tfType}" "${res.tfName}" {
  count         = ${recCount}
  instance_type = "${recSpec}"
  ami           = "${recSpec.includes('g.') || recSpec.includes('t4g') ? 'ami-0graviton3-arm64' : 'ami-0c55b159cbfafe1f0'}"${spotBlock}

  tags = {
    Environment = "${res.environment}"${scheduleTag}
    ManagedBy   = "CarbonParse"
  }
}`;
}

function analyzeSingleResource(
  res: ParsedResource,
  primaryRegion: RegionInfo,
  mode: OptimizationMode,
  isExcluded: boolean
): { analysis: ResourceAnalysis; recommendation?: Recommendation } {
  const currentMonthlyCost = estimateBaseMonthlyCost(res, primaryRegion);
  const currentMonthlyKwh = estimateMonthlyKwh(
    res.instanceSpec,
    res.count,
    res.cpuUtilization,
    res.hoursPerDay,
    res.category,
    res.storageGb,
    primaryRegion
  );
  const currentMonthlyCo2Kg = (currentMonthlyKwh * primaryRegion.gco2PerKwh) / 1000;

  // Determine benchmark headroom target based on mode
  const targetCpu = mode === 'conservative' ? 55 : mode === 'balanced' ? BENCHMARK_TARGET_CPU : 78;
  const targetMem = mode === 'conservative' ? 60 : mode === 'balanced' ? BENCHMARK_TARGET_MEM : 82;
  const preferArm = mode !== 'conservative';

  let verdict: NecessityVerdict = 'Optimal';
  let verdictReason = 'Utilization aligns with optimal cost & carbon benchmarks.';
  let isNeeded = true;
  let recSpec = res.instanceSpec;
  let recCount = res.count;
  let recHours = res.hoursPerDay;
  let optimizedMonthlyCost = currentMonthlyCost;
  let spotDiscountApplied = false;
  let riskLevel: 'Low' | 'Medium' | 'High' = 'Low';
  let recCategory: Recommendation['category'] = 'Rightsizing';
  let actionSummary = 'Maintain current sizing';

  // 1. Check Elimination / Zombie resources
  if (!res.attached || (res.cpuUtilization <= 3 && res.memUtilization <= 15 && res.environment !== 'prod')) {
    verdict = 'Eliminate';
    isNeeded = false;
    verdictReason = !res.attached
      ? 'Unattached storage volume incurring 100% waste with zero active attachment.'
      : `Non-prod ${res.environment} resource averaging ${res.cpuUtilization}% CPU — zombie workload.`;
    optimizedMonthlyCost = 0;
    recCount = 0;
    recHours = 0;
    riskLevel = 'Low';
    recCategory = 'Elimination';
    actionSummary = !res.attached ? 'Snapshot & delete unattached volume' : 'Decommission idle non-prod resource';
  } else if (res.category === 'network' && res.instanceSpec.includes('nat') && res.environment !== 'prod' && res.count > 1) {
    verdict = 'Eliminate';
    isNeeded = res.count > 1;
    verdictReason = `${res.count} NAT Gateways in ${res.environment} environment; single gateway or VPC endpoint suffices.`;
    recCount = 1;
    optimizedMonthlyCost = (currentMonthlyCost / res.count) * 1;
    riskLevel = 'Low';
    recCategory = 'Elimination';
    actionSummary = `Consolidate ${res.count} NAT Gateways → 1`;
  } else if (res.category === 'storage') {
    // gp2 -> gp3 migration + 30% unused volume trim
    verdict = 'Rearchitect';
    recSpec = 'gp3';
    verdictReason = `Legacy ${res.instanceSpec} volume pays 20% premium over gp3 & holds excess provisioned GB.`;
    optimizedMonthlyCost = currentMonthlyCost * 0.56;
    riskLevel = 'Low';
    recCategory = 'Storage';
    actionSummary = 'Migrate gp2 → gp3 & trim 30% excess capacity';
  } else if (res.category === 'gpu') {
    // GPU workload optimization
    const dutyFactor = res.cpuUtilization / targetCpu;
    const neededCount = Math.max(1, Math.ceil(res.count * Math.max(0.35, dutyFactor)));
    const spec = lookupInstanceSpec(res.instanceSpec);
    recSpec = res.cpuUtilization < 25 && spec?.recommendedSmaller ? spec.recommendedSmaller : res.instanceSpec;
    recCount = neededCount;
    const newSpecInfo = lookupInstanceSpec(recSpec);

    if (res.spotEligible || mode === 'aggressive') {
      spotDiscountApplied = true;
      verdict = 'Rearchitect';
      recCategory = 'Architecture';
      riskLevel = 'Medium';
      verdictReason = `GPUs active at ${res.cpuUtilization}% duty cycle; scale-to-zero + Spot capacity cuts idle GPU burn.`;
      actionSummary = `Scale ${res.count}×${res.instanceSpec} → ${recCount}×${recSpec} Spot`;
    } else {
      verdict = 'Rightsize';
      recCategory = 'Rightsizing';
      riskLevel = 'Low';
      verdictReason = `GPU utilization (${res.cpuUtilization}%) well below ${targetCpu}% benchmark target.`;
      actionSummary = `Downsize to ${recCount}×${recSpec}`;
    }

    const baseNewCost = (newSpecInfo?.monthlyCost ?? currentMonthlyCost / res.count) * recCount * primaryRegion.priceIndex;
    optimizedMonthlyCost = spotDiscountApplied ? baseNewCost * 0.38 : baseNewCost;
  } else {
    // Compute, Kubernetes, Database
    const effectiveUtilRatio = Math.max(res.cpuUtilization / targetCpu, res.memUtilization / targetMem, 0.16);
    const totalCurrentVcpu = res.vcpu * res.count;
    const totalCurrentMem = res.memoryGb * res.count;

    // Target capacity needed to hit benchmark utilization
    const targetTotalVcpu = Math.max(1, Math.ceil(totalCurrentVcpu * effectiveUtilRatio));
    const targetTotalMem = Math.max(2, Math.ceil(totalCurrentMem * effectiveUtilRatio));

    // Decide optimal count (keep at least 2 for prod HA if originally >=2)
    const minHaCount = res.environment === 'prod' && res.count >= 2 ? 2 : 1;
    let candidateCount = res.count > 2 ? Math.max(minHaCount, Math.ceil(res.count * Math.min(1, effectiveUtilRatio + 0.12))) : res.count;

    // For single database instance, count stays 1
    if (res.category === 'database') candidateCount = 1;

    const perNodeReqVcpu = Math.max(1, Math.ceil(targetTotalVcpu / candidateCount));
    const perNodeReqMem = Math.max(1, Math.ceil(targetTotalMem / candidateCount));

    recSpec = findSmallerSameOrArmSpec(
      res.instanceSpec,
      perNodeReqVcpu,
      perNodeReqMem,
      res.provider,
      res.category,
      preferArm
    );
    recCount = candidateCount;

    // Schedule non-prod workloads to 10h/day weekdays (~50h/168h = 30% duty cycle)
    if (res.environment !== 'prod' && res.hoursPerDay > 12) {
      recHours = 8; // ~50h/week avg ~ 7.1-8h/day equivalent
    }

    // Spot / Karpenter eligibility for k8s/batch/non-prod
    if ((res.spotEligible || res.environment !== 'prod') && res.category !== 'database') {
      spotDiscountApplied = true;
    }

    const tempRes: ParsedResource = {
      ...res,
      instanceSpec: recSpec,
      count: recCount,
      hoursPerDay: recHours,
      multiAz: res.environment === 'prod' ? res.multiAz : false,
    };

    const baseOptCost = estimateBaseMonthlyCost(tempRes, primaryRegion);
    optimizedMonthlyCost = spotDiscountApplied ? baseOptCost * 0.42 : baseOptCost;

    // Ensure we don't accidentally recommend a more expensive config
    if (optimizedMonthlyCost >= currentMonthlyCost * 0.96) {
      optimizedMonthlyCost = currentMonthlyCost;
      recSpec = res.instanceSpec;
      recCount = res.count;
      recHours = res.hoursPerDay;
      spotDiscountApplied = false;
      verdict = 'Optimal';
      verdictReason = `Resource operates near optimal benchmark (${res.cpuUtilization}% CPU / ${res.memUtilization}% Mem).`;
      actionSummary = 'No changes needed';
    } else if (recHours < res.hoursPerDay && recSpec === res.instanceSpec) {
      verdict = 'Schedule';
      recCategory = 'Scheduling';
      verdictReason = `${res.environment} workload runs 24/7 despite business-hour usage pattern.`;
      actionSummary = 'Auto-stop nights & weekends (50h/wk)';
    } else if (spotDiscountApplied || recSpec.includes('g.') || recSpec.includes('t4g') || recSpec.includes('t2a')) {
      verdict = 'Rearchitect';
      recCategory = 'Architecture';
      riskLevel = res.category === 'database' ? 'Medium' : 'Low';
      verdictReason = `CPU at ${res.cpuUtilization}% vs ${targetCpu}% benchmark; Graviton/ARM + ${spotDiscountApplied ? 'Spot autoscaling' : 'rightsizing'} slashes compute cost & energy.`;
      actionSummary = `${res.count}×${res.instanceSpec} → ${recCount}×${recSpec}${spotDiscountApplied ? ' (Spot)' : ' (ARM64)'}`;
    } else {
      verdict = 'Rightsize';
      recCategory = 'Rightsizing';
      riskLevel = 'Low';
      verdictReason = `Over-provisioned at ${res.cpuUtilization}% CPU / ${res.memUtilization}% Mem against ${targetCpu}% benchmark.`;
      actionSummary = `${res.count}×${res.instanceSpec} → ${recCount}×${recSpec}`;
    }
  }

  let optimizedMonthlyKwh =
    verdict === 'Eliminate'
      ? 0
      : estimateMonthlyKwh(
          recSpec,
          recCount,
          Math.min(82, res.cpuUtilization * (res.vcpu * res.count / Math.max(1, (lookupInstanceSpec(recSpec)?.vcpu ?? res.vcpu) * recCount))),
          recHours,
          res.category,
          res.category === 'storage' ? Math.round(res.storageGb * 0.7) : res.storageGb,
          primaryRegion
        );
  let optimizedMonthlyCo2Kg = (optimizedMonthlyKwh * primaryRegion.gco2PerKwh) / 1000;

  const terraformOriginal = renderOriginalBlock(res);

  if (isExcluded) {
    optimizedMonthlyCost = currentMonthlyCost;
    optimizedMonthlyKwh = currentMonthlyKwh;
    optimizedMonthlyCo2Kg = currentMonthlyCo2Kg;
  }

  const monthlySavings = Math.max(0, currentMonthlyCost - optimizedMonthlyCost);
  const savingsPct = currentMonthlyCost > 0 ? (monthlySavings / currentMonthlyCost) * 100 : 0;
  const co2ReductionKg = Math.max(0, currentMonthlyCo2Kg - optimizedMonthlyCo2Kg);
  const co2ReductionPct = currentMonthlyCo2Kg > 0 ? (co2ReductionKg / currentMonthlyCo2Kg) * 100 : 0;

  const terraformOptimized = isExcluded
    ? `# [CarbonParse] Optimization skipped by user — keeping original configuration\n${terraformOriginal}`
    : renderOptimizedBlock(
        res,
        verdict,
        recSpec,
        recCount,
        recHours,
        monthlySavings,
        co2ReductionPct,
        spotDiscountApplied
      );

  const efficiencyScore = Math.round(
    !res.attached
      ? 0
      : res.category === 'storage'
        ? res.instanceSpec === 'gp3'
          ? 88
          : 44
        : res.category === 'network'
          ? verdict === 'Eliminate'
            ? 28
            : 85
          : Math.min(
              100,
              Math.max(
                5,
                (res.cpuUtilization / targetCpu) * 55 +
                  (res.memUtilization / targetMem) * 35 +
                  (res.instanceSpec.includes('g.') || res.instanceSpec.includes('t4g') ? 10 : 0)
              )
            )
  );

  const analysis: ResourceAnalysis = {
    resource: res,
    verdict,
    verdictReason,
    isNeeded,
    currentMonthlyCost,
    optimizedMonthlyCost,
    monthlySavings,
    savingsPct,
    currentMonthlyKwh,
    optimizedMonthlyKwh,
    currentMonthlyCo2Kg,
    optimizedMonthlyCo2Kg,
    co2ReductionKg,
    co2ReductionPct,
    recommendedSpec: recSpec,
    recommendedCount: recCount,
    recommendedHoursPerDay: recHours,
    benchmarkTargetCpu: targetCpu,
    benchmarkTargetMem: targetMem,
    efficiencyScore,
    riskLevel,
    actionSummary,
    enabled: !isExcluded,
    terraformOriginal,
    terraformOptimized,
  };

  let recommendation: Recommendation | undefined;
  if (monthlySavings > 5 || co2ReductionKg > 2) {
    recommendation = {
      id: `rec-${res.id}`,
      resourceId: res.id,
      title: `${res.tfName}: ${actionSummary}`,
      category: recCategory,
      impactMonthlyUsd: monthlySavings,
      impactMonthlyCo2Kg: co2ReductionKg,
      risk: riskLevel,
      effort: verdict === 'Eliminate' ? '5 min' : verdict === 'Rearchitect' ? '2 hrs' : '30 min',
      confidence: verdict === 'Eliminate' ? 98 : verdict === 'Rightsize' ? 94 : 88,
      rationale: verdictReason,
      benchmarkComparison: `Current ${res.cpuUtilization}% CPU / ${res.memUtilization}% Mem vs Optimal ${targetCpu}% / ${targetMem}% target`,
    };
  }

  return { analysis, recommendation };
}

function buildRegionAlternatives(
  primaryRegion: RegionInfo,
  optimizedCostInPrimary: number,
  optimizedKwh: number
): RegionAlternative[] {
  const providerRegions = Object.values(REGIONS).filter((r) => r.provider === primaryRegion.provider);
  const candidates = providerRegions.length > 1 ? providerRegions : Object.values(REGIONS).filter((r) => r.provider === 'aws');

  const currentCo2 = (optimizedKwh * primaryRegion.gco2PerKwh) / 1000;

  return candidates
    .filter((r) => r.id !== primaryRegion.id)
    .map((region) => {
      const priceRatio = region.priceIndex / primaryRegion.priceIndex;
      const projectedMonthlyCost = optimizedCostInPrimary * priceRatio;
      const costDeltaUsd = projectedMonthlyCost - optimizedCostInPrimary;
      const costDeltaPct = optimizedCostInPrimary > 0 ? (costDeltaUsd / optimizedCostInPrimary) * 100 : 0;

      const kwhRatio = region.pue / primaryRegion.pue;
      const projectedMonthlyCo2Kg = (optimizedKwh * kwhRatio * region.gco2PerKwh) / 1000;
      const co2SavedKg = Math.max(0, currentCo2 - projectedMonthlyCo2Kg);
      const co2SavedPct = currentCo2 > 0 ? (co2SavedKg / currentCo2) * 100 : 0;

      const isEuOrigin = primaryRegion.id.startsWith('eu-') || primaryRegion.id.startsWith('europe-');
      const latency = isEuOrigin ? region.latencyDeltaEuMs : region.latencyDeltaUsEastMs;

      let tradeoffNote = `~+${latency}ms RTT`;
      if (region.carbonNeutral && costDeltaPct <= 0) {
        tradeoffNote = `100% renewable & ${Math.abs(costDeltaPct).toFixed(0)}% cheaper · +${latency}ms RTT`;
      } else if (region.carbonNeutral) {
        tradeoffNote = `${region.renewablePct}% carbon-free grid · +${latency}ms RTT`;
      } else if (co2SavedPct > 50) {
        tradeoffNote = `Low-carbon hydro grid · +${latency}ms RTT`;
      }

      const fitScore = Math.round(
        Math.min(100, Math.max(10, co2SavedPct * 0.65 + (10 - Math.max(0, costDeltaPct)) * 2 + (region.carbonNeutral ? 20 : 0)))
      );

      return {
        region,
        projectedMonthlyCost,
        costDeltaUsd,
        costDeltaPct,
        projectedMonthlyCo2Kg,
        co2SavedKg,
        co2SavedPct,
        fitScore,
        tradeoffNote,
      };
    })
    .sort((a, b) => b.co2SavedPct - a.co2SavedPct);
}

function buildOffsetPortfolios(residualCo2KgPerMonth: number): OffsetPortfolio[] {
  const tonsPerMonth = residualCo2KgPerMonth / 1000;
  return [
    {
      id: 'irec-wind',
      name: '24/7 Hourly Renewable Energy Certificates (I-RECs)',
      provider: 'CleanGrid PPA Registry',
      methodology: 'Grid-matched Wind & Solar PPAs',
      registry: 'I-TRACK / Green-e',
      pricePerTonUsd: 14,
      permanenceYears: 'Direct Scope 2 Abatement',
      monthlyOffsetCostUsd: Math.max(1, tonsPerMonth * 14),
      coBenefits: 'Matches cloud kWh consumption with local clean generation.',
    },
    {
      id: 'biochar-cdr',
      name: 'Biochar Carbon Removal + Soil Sequestration',
      provider: 'Puro.earth Verified',
      methodology: 'Pyrolysis Biomass Carbon Removal',
      registry: 'Puro.earth / Isometric',
      pricePerTonUsd: 135,
      permanenceYears: '100–500 yrs permanence',
      monthlyOffsetCostUsd: Math.max(2, tonsPerMonth * 135),
      coBenefits: 'High-integrity durable removal; eliminates Scope 3 & residual Scope 2.',
    },
    {
      id: 'dac-climeworks',
      name: 'Direct Air Capture & Mineralization (DAC+S)',
      provider: 'Frontier / Climeworks Portfolio',
      methodology: 'Geothermal Direct Air Capture + Basalt Storage',
      registry: 'Gold Standard / Isometric',
      pricePerTonUsd: 480,
      permanenceYears: '10,000+ yrs permanent',
      monthlyOffsetCostUsd: Math.max(4, tonsPerMonth * 480),
      coBenefits: 'Gold-standard permanent carbon removal for net-zero compliance.',
    },
  ];
}

export function runAnalysis(
  parseOutput: ParseOutput,
  presetName: string,
  mode: OptimizationMode,
  excludedResourceIds: Set<string>,
  targetRegionId?: string
): AnalysisResult {
  const primaryRegion = lookupRegion(parseOutput.region);
  const targetRegion = targetRegionId ? lookupRegion(targetRegionId) : primaryRegion;

  const resourceAnalyses: ResourceAnalysis[] = [];
  const recommendations: Recommendation[] = [];

  for (const res of parseOutput.resources) {
    const isExcluded = excludedResourceIds.has(res.id);
    const { analysis, recommendation } = analyzeSingleResource(res, primaryRegion, mode, isExcluded);
    resourceAnalyses.push(analysis);
    if (recommendation && !isExcluded) {
      recommendations.push(recommendation);
    }
  }

  recommendations.sort((a, b) => b.impactMonthlyUsd - a.impactMonthlyUsd);

  const currentMonthlyCost = resourceAnalyses.reduce((s, r) => s + r.currentMonthlyCost, 0);
  const optimizedCostPrimary = resourceAnalyses.reduce((s, r) => s + r.optimizedMonthlyCost, 0);
  const regionCostMultiplier = targetRegion.priceIndex / primaryRegion.priceIndex;
  const optimizedMonthlyCost = optimizedCostPrimary * regionCostMultiplier;
  const monthlySavings = currentMonthlyCost - optimizedMonthlyCost;
  const annualSavings = monthlySavings * 12;
  const savingsPct = currentMonthlyCost > 0 ? (monthlySavings / currentMonthlyCost) * 100 : 0;

  const currentMonthlyCo2Kg = resourceAnalyses.reduce((s, r) => s + r.currentMonthlyCo2Kg, 0);
  const optimizedMonthlyCo2Kg = resourceAnalyses.reduce((s, r) => s + r.optimizedMonthlyCo2Kg, 0);
  const totalOptimizedKwh = resourceAnalyses.reduce((s, r) => s + r.optimizedMonthlyKwh, 0);
  const withRegionShiftCo2Kg =
    (totalOptimizedKwh * (targetRegion.pue / primaryRegion.pue) * targetRegion.gco2PerKwh) / 1000;

  const co2SavedKg = Math.max(0, currentMonthlyCo2Kg - withRegionShiftCo2Kg);
  const co2SavedPct = currentMonthlyCo2Kg > 0 ? (co2SavedKg / currentMonthlyCo2Kg) * 100 : 0;

  const totalVcpuBefore = resourceAnalyses.reduce((s, r) => s + r.resource.vcpu * r.resource.count, 0);
  const totalVcpuAfter = resourceAnalyses.reduce((s, r) => {
    if (r.verdict === 'Eliminate' && r.enabled) return s;
    const specVcpu = lookupInstanceSpec(r.recommendedSpec)?.vcpu ?? r.resource.vcpu;
    return s + specVcpu * (r.enabled ? r.recommendedCount : r.resource.count);
  }, 0);

  const eliminatedCount = resourceAnalyses.filter((r) => r.verdict === 'Eliminate' && r.enabled).length;
  const rightsizedCount = resourceAnalyses.filter(
    (r) => (r.verdict === 'Rightsize' || r.verdict === 'Rearchitect' || r.verdict === 'Schedule') && r.enabled
  ).length;

  const wasteMonthlyUsd = Math.max(0, monthlySavings);
  const necessityScore =
    currentMonthlyCost > 0 ? Math.round(Math.max(10, Math.min(100, (optimizedCostPrimary / currentMonthlyCost) * 100))) : 100;

  // Benchmarks summary
  const computeItems = resourceAnalyses.filter((r) => r.resource.vcpu > 0);
  const avgCpu =
    computeItems.length > 0
      ? Math.round(computeItems.reduce((s, r) => s + r.resource.cpuUtilization, 0) / computeItems.length)
      : 0;
  const avgMem =
    computeItems.length > 0
      ? Math.round(computeItems.reduce((s, r) => s + r.resource.memUtilization, 0) / computeItems.length)
      : 0;
  const armShareBefore =
    computeItems.length > 0
      ? Math.round(
          (computeItems.filter((r) => lookupInstanceSpec(r.resource.instanceSpec)?.arch === 'arm64').length /
            computeItems.length) *
            100
        )
      : 0;

  const benchmarks: BenchmarkSummary[] = [
    {
      metric: 'Avg Compute CPU Utilization',
      yours: avgCpu,
      optimal: BENCHMARK_TARGET_CPU,
      unit: '%',
      status: avgCpu < 30 ? 'Wasteful' : avgCpu < 55 ? 'Underutilized' : 'Optimal',
    },
    {
      metric: 'Avg Memory Utilization',
      yours: avgMem,
      optimal: BENCHMARK_TARGET_MEM,
      unit: '%',
      status: avgMem < 30 ? 'Wasteful' : avgMem < 55 ? 'Underutilized' : 'Optimal',
    },
    {
      metric: 'ARM64 / Graviton Adoption',
      yours: armShareBefore,
      optimal: 75,
      unit: '%',
      status: armShareBefore < 25 ? 'Wasteful' : armShareBefore < 60 ? 'Underutilized' : 'Optimal',
    },
    {
      metric: 'Grid Carbon Intensity',
      yours: primaryRegion.gco2PerKwh,
      optimal: 50,
      unit: 'gCO2/kWh',
      status: primaryRegion.gco2PerKwh > 250 ? 'Wasteful' : primaryRegion.gco2PerKwh > 100 ? 'Underutilized' : 'Optimal',
    },
  ];

  const regionAlternatives = buildRegionAlternatives(primaryRegion, optimizedCostPrimary, totalOptimizedKwh);
  const offsetPortfolios = buildOffsetPortfolios(withRegionShiftCo2Kg);

  const providerName = primaryRegion.provider === 'gcp' ? 'google' : primaryRegion.provider === 'azure' ? 'azurerm' : 'aws';
  const regionAttr = primaryRegion.provider === 'azure' ? 'location' : 'region';
  const regionComment =
    targetRegion.id !== primaryRegion.id
      ? ` # [CarbonParse] Migrated from ${primaryRegion.id} (${primaryRegion.gco2PerKwh} gCO2/kWh) -> ${targetRegion.id} (${targetRegion.gco2PerKwh} gCO2/kWh, ${targetRegion.renewablePct}% renewable)`
      : '';

  const providerBlock = `provider "${providerName}" {\n  ${regionAttr} = "${targetRegion.id}"${regionComment}\n}`;
  const originalProviderBlock = `provider "${providerName}" {\n  ${regionAttr} = "${primaryRegion.id}"\n}`;

  const terraformOutput = [
    `# ============================================================================`,
    `# CarbonParse Optimized Infrastructure Plan (https://carbonparse.com)`,
    `# Mode: ${mode.toUpperCase()} | Est. Monthly Savings: $${Math.max(0, monthlySavings).toFixed(0)}/mo (${savingsPct.toFixed(0)}%) | Carbon Reduction: -${co2SavedPct.toFixed(0)}%`,
    `# ============================================================================`,
    ``,
    providerBlock,
    ``,
    ...resourceAnalyses.map((r) => r.terraformOptimized),
  ].join('\n\n');

  const terraformOriginal = [originalProviderBlock, ...resourceAnalyses.map((r) => r.terraformOriginal)].join('\n\n');

  return {
    presetName,
    detectedFormat: parseOutput.format,
    primaryRegion,
    targetRegion,
    resources: resourceAnalyses,
    recommendations,
    regionAlternatives,
    offsetPortfolios,
    benchmarks,
    totals: {
      currentMonthlyCost,
      optimizedMonthlyCost,
      monthlySavings,
      annualSavings,
      savingsPct,
      currentMonthlyCo2Kg,
      optimizedMonthlyCo2Kg,
      withRegionShiftCo2Kg,
      co2SavedKg,
      co2SavedPct,
      necessityScore,
      wasteMonthlyUsd,
      totalVcpuBefore,
      totalVcpuAfter,
      eliminatedCount,
      rightsizedCount,
    },
    terraformOutput,
    terraformOriginal,
    parseWarnings: parseOutput.warnings,
  };
}
