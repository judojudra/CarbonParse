import { lookupInstanceSpec } from './catalog';
import type { CloudProvider, InputFormat, ParsedResource, ResourceCategory } from './types';

export interface ParseOutput {
  format: InputFormat;
  provider: CloudProvider;
  region: string;
  resources: ParsedResource[];
  warnings: string[];
}

function detectEnv(text: string, fallback: ParsedResource['environment'] = 'prod'): ParsedResource['environment'] {
  const lower = text.toLowerCase();
  if (lower.includes('dev') || lower.includes('sandbox')) return 'dev';
  if (lower.includes('staging') || lower.includes('qa') || lower.includes('preview')) return 'staging';
  if (lower.includes('prod')) return 'prod';
  return fallback;
}

function parseTelemetryLine(commentBlock: string): {
  cpu?: number;
  mem?: number;
  hours?: number;
  env?: ParsedResource['environment'];
  attached?: boolean;
  spot?: boolean;
} {
  const result: {
    cpu?: number;
    mem?: number;
    hours?: number;
    env?: ParsedResource['environment'];
    attached?: boolean;
    spot?: boolean;
  } = {};

  const cpuMatch = commentBlock.match(/cpu\s*=\s*(\d+(?:\.\d+)?)/i);
  if (cpuMatch) result.cpu = Math.min(100, Math.max(0, Number(cpuMatch[1])));

  const memMatch = commentBlock.match(/mem\s*=\s*(\d+(?:\.\d+)?)/i);
  if (memMatch) result.mem = Math.min(100, Math.max(0, Number(memMatch[1])));

  const hoursMatch = commentBlock.match(/hours\s*=\s*(\d+(?:\.\d+)?)/i);
  if (hoursMatch) result.hours = Math.min(24, Math.max(0, Number(hoursMatch[1])));

  const envMatch = commentBlock.match(/env\s*=\s*(prod|staging|dev)/i);
  if (envMatch) result.env = envMatch[1].toLowerCase() as ParsedResource['environment'];

  const attachedMatch = commentBlock.match(/attached\s*=\s*(true|false)/i);
  if (attachedMatch) result.attached = attachedMatch[1].toLowerCase() === 'true';

  const spotMatch = commentBlock.match(/spot\s*=\s*(true|false)/i);
  if (spotMatch) result.spot = spotMatch[1].toLowerCase() === 'true';

  return result;
}

function inferCategory(tfType: string, spec: string): ResourceCategory {
  if (tfType.includes('eks') || tfType.includes('gke') || tfType.includes('aks') || tfType.includes('k8s')) {
    return 'kubernetes';
  }
  if (tfType.includes('db') || tfType.includes('rds') || tfType.includes('sql')) {
    return 'database';
  }
  if (tfType.includes('ebs') || tfType.includes('s3') || tfType.includes('disk') || tfType.includes('storage')) {
    return 'storage';
  }
  if (tfType.includes('nat') || tfType.includes('lb') || tfType.includes('elb')) {
    return 'network';
  }
  if (spec.startsWith('g5') || spec.startsWith('p4') || spec.startsWith('p3')) {
    return 'gpu';
  }
  return 'compute';
}

function inferProviderFromType(tfType: string): CloudProvider {
  if (tfType.startsWith('google_')) return 'gcp';
  if (tfType.startsWith('azurerm_')) return 'azure';
  if (tfType.startsWith('k8s_')) return 'kubernetes';
  return 'aws';
}

function extractBalancedBlocks(input: string): Array<{ header: string; body: string; precedingComments: string }> {
  const results: Array<{ header: string; body: string; precedingComments: string }> = [];
  const regex = /(?:^|\n)((?:[ \t]*#[^\n]*\n)*)[ \t]*(resource\s+"([^"]+)"\s+"([^"]+)"|provider\s+"([^"]+)")\s*\{/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    const precedingComments = match[1] ?? '';
    const header = match[2];
    const openBraceIdx = regex.lastIndex - 1;
    let depth = 1;
    let idx = openBraceIdx + 1;

    while (idx < input.length && depth > 0) {
      if (input[idx] === '{') depth++;
      else if (input[idx] === '}') depth--;
      idx++;
    }

    if (depth === 0) {
      const body = input.slice(openBraceIdx + 1, idx - 1);
      results.push({ header, body, precedingComments });
      regex.lastIndex = idx;
    }
  }
  return results;
}

function parseTerraform(input: string): ParseOutput {
  const warnings: string[] = [];
  let provider: CloudProvider = 'aws';
  let region = 'us-east-1';
  const resources: ParsedResource[] = [];

  const blocks = extractBalancedBlocks(input);

  for (const block of blocks) {
    if (block.header.startsWith('provider')) {
      const pMatch = block.header.match(/provider\s+"([^"]+)"/);
      if (pMatch) {
        if (pMatch[1] === 'google') provider = 'gcp';
        else if (pMatch[1] === 'azurerm') provider = 'azure';
        else provider = 'aws';
      }
      const rMatch = block.body.match(/(?:region|location)\s*=\s*"([^"]+)"/);
      if (rMatch) region = rMatch[1];
      continue;
    }

    const resMatch = block.header.match(/resource\s+"([^"]+)"\s+"([^"]+)"/);
    if (!resMatch) continue;

    const [, tfType, tfName] = resMatch;
    const resProvider = inferProviderFromType(tfType);
    if (resources.length === 0 && resProvider !== 'aws') {
      provider = resProvider;
    }

    const telemetry = parseTelemetryLine(block.precedingComments + '\n' + block.body);

    const instanceTypeMatch =
      block.body.match(/instance_type\s*=\s*"([^"]+)"/) ||
      block.body.match(/instance_class\s*=\s*"([^"]+)"/) ||
      block.body.match(/machine_type\s*=\s*"([^"]+)"/) ||
      block.body.match(/vm_size\s*=\s*"([^"]+)"/) ||
      block.body.match(/instance_types\s*=\s*\[\s*"([^"]+)"/);

    const storageTypeMatch = block.body.match(/(?:storage_type|type)\s*=\s*"([^"]+)"/);
    const countMatch =
      block.body.match(/count\s*=\s*(\d+)/) ||
      block.body.match(/desired_size\s*=\s*(\d+)/) ||
      block.body.match(/node_count\s*=\s*(\d+)/);

    const storageSizeMatch =
      block.body.match(/allocated_storage\s*=\s*(\d+)/) ||
      block.body.match(/size\s*=\s*(\d+)/);

    const multiAzMatch = block.body.match(/multi_az\s*=\s*(true|false)/);
    const attachedTagMatch = block.body.match(/Attached\s*=\s*"(true|false)"/i);

    let instanceSpec = instanceTypeMatch?.[1] ?? '';
    if (!instanceSpec) {
      if (tfType.includes('ebs_volume')) instanceSpec = storageTypeMatch?.[1] ?? 'gp2';
      else if (tfType.includes('nat_gateway')) instanceSpec = 'nat-gateway';
      else if (tfType.includes('lb') || tfType.includes('alb')) instanceSpec = 'application-lb';
      else if (tfType.includes('s3')) instanceSpec = 's3-standard';
      else instanceSpec = 'm5.large';
    }

    const category = inferCategory(tfType, instanceSpec);
    const catalogSpec = lookupInstanceSpec(instanceSpec);
    const count = countMatch ? Math.max(1, Number(countMatch[1])) : 1;
    const storageGb = storageSizeMatch ? Number(storageSizeMatch[1]) : category === 'storage' ? 500 : 0;

    const env = telemetry.env ?? detectEnv(block.body + ' ' + tfName, 'prod');
    const defaultCpu = env === 'dev' ? 5 : env === 'staging' ? 11 : 19;
    const defaultMem = env === 'dev' ? 14 : env === 'staging' ? 24 : 34;

    const attached =
      telemetry.attached ??
      (attachedTagMatch ? attachedTagMatch[1].toLowerCase() === 'true' : !tfName.toLowerCase().includes('unattached'));

    const spotEligible =
      telemetry.spot ??
      (env !== 'prod' ||
        tfName.toLowerCase().includes('batch') ||
        tfName.toLowerCase().includes('etl') ||
        tfName.toLowerCase().includes('worker') ||
        tfName.toLowerCase().includes('inference'));

    resources.push({
      id: `${tfType}.${tfName}`,
      tfType,
      tfName,
      provider: resProvider,
      category,
      region,
      instanceSpec,
      count,
      vcpu: catalogSpec?.vcpu ?? (category === 'compute' ? 4 : 0),
      memoryGb: catalogSpec?.memoryGb ?? (category === 'compute' ? 16 : 0),
      storageGb,
      environment: env,
      cpuUtilization: telemetry.cpu ?? defaultCpu,
      memUtilization: telemetry.mem ?? defaultMem,
      hoursPerDay: telemetry.hours ?? 24,
      attached,
      multiAz: multiAzMatch ? multiAzMatch[1] === 'true' : false,
      spotEligible,
      rawBlock: `resource "${tfType}" "${tfName}" {\n${block.body.trim()}\n}`,
    });
  }

  if (resources.length === 0) {
    warnings.push('No complete Terraform resource blocks detected. Try adding `resource "aws_instance" ...` or load a preset.');
  }

  return { format: 'terraform', provider, region, resources, warnings };
}

function parseJsonInventory(input: string): ParseOutput {
  const warnings: string[] = [];
  try {
    const parsed = JSON.parse(input);
    const provider: CloudProvider = parsed.provider ?? 'gcp';
    const region: string = parsed.region ?? (provider === 'gcp' ? 'us-central1' : 'us-east-1');
    const list = Array.isArray(parsed) ? parsed : parsed.resources ?? [];
    const resources: ParsedResource[] = [];

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const specName = item.instanceType || item.instance_type || item.machine_type || 'n2-standard-8';
      const catalogSpec = lookupInstanceSpec(specName);
      const tfType = item.type || (provider === 'gcp' ? 'google_compute_instance' : 'aws_instance');
      const tfName = String(item.name || `resource_${i + 1}`).replace(/[^a-zA-Z0-9_]/g, '_');
      const env = detectEnv(String(item.environment || tfName), 'prod');

      resources.push({
        id: `${tfType}.${tfName}`,
        tfType,
        tfName,
        provider: catalogSpec?.provider ?? provider,
        category: catalogSpec?.category ?? inferCategory(tfType, specName),
        region: item.region || region,
        instanceSpec: specName,
        count: Number(item.count || 1),
        vcpu: Number(item.vcpu || catalogSpec?.vcpu || 4),
        memoryGb: Number(item.memoryGb || catalogSpec?.memoryGb || 16),
        storageGb: Number(item.storageGb || 0),
        environment: env,
        cpuUtilization: Number(item.cpuUtilization ?? 20),
        memUtilization: Number(item.memUtilization ?? 35),
        hoursPerDay: Number(item.hoursPerDay ?? 24),
        attached: item.attached !== false,
        multiAz: Boolean(item.multiAz),
        spotEligible: Boolean(item.spotEligible ?? env !== 'prod'),
        monthlyCostOverride: item.monthlyCost ? Number(item.monthlyCost) : undefined,
      });
    }

    if (resources.length === 0) {
      warnings.push('JSON parsed successfully, but `resources` array was empty.');
    }
    return { format: 'json', provider, region, resources, warnings };
  } catch (err) {
    return {
      format: 'json',
      provider: 'aws',
      region: 'us-east-1',
      resources: [],
      warnings: [`Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse'}`],
    };
  }
}

function parseK8sCpuToCores(raw: string): number {
  const cleaned = raw.replace(/['"]/g, '').trim();
  if (cleaned.endsWith('m')) return Number(cleaned.slice(0, -1)) / 1000;
  return Number(cleaned) || 1;
}

function parseK8sMemToGb(raw: string): number {
  const cleaned = raw.replace(/['"]/g, '').trim();
  if (cleaned.endsWith('Gi')) return Number(cleaned.slice(0, -2)) || 2;
  if (cleaned.endsWith('Mi')) return (Number(cleaned.slice(0, -2)) || 512) / 1024;
  return Number(cleaned) || 2;
}

function mapPodNeedsToAwsInstance(totalCores: number, totalMemGb: number): { spec: string; count: number } {
  // Map cluster capacity requirement into AWS x86 node equivalents for cost/carbon baseline
  if (totalCores >= 20 || totalMemGb >= 64) {
    const count = Math.max(2, Math.ceil(Math.max(totalCores / 8, totalMemGb / 32)));
    return { spec: 'm5.2xlarge', count };
  }
  if (totalCores >= 6 || totalMemGb >= 16) {
    const count = Math.max(2, Math.ceil(Math.max(totalCores / 4, totalMemGb / 16)));
    return { spec: 'm5.xlarge', count };
  }
  const count = Math.max(1, Math.ceil(Math.max(totalCores / 2, totalMemGb / 8)));
  return { spec: 't3.large', count };
}

function parseKubernetesYaml(input: string): ParseOutput {
  const docs = input.split(/\n---\s*\n/);
  const resources: ParsedResource[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i].trim();
    if (!doc) continue;

    const kindMatch = doc.match(/kind:\s*(\w+)/);
    const nameMatch = doc.match(/name:\s*([a-zA-Z0-9_-]+)/);
    const nsMatch = doc.match(/namespace:\s*([a-zA-Z0-9_-]+)/);
    const replicasMatch = doc.match(/replicas:\s*(\d+)/);
    const cpuMatch = doc.match(/cpu:\s*["']?([0-9.]+m?)["']?/);
    const memMatch = doc.match(/memory:\s*["']?([0-9.]+(?:Gi|Mi))["']?/);

    const telemetry = parseTelemetryLine(doc);
    const name = (nameMatch?.[1] ?? `workload_${i + 1}`).replace(/-/g, '_');
    const namespace = nsMatch?.[1] ?? 'default';
    const replicas = replicasMatch ? Number(replicasMatch[1]) : 2;
    const podCores = cpuMatch ? parseK8sCpuToCores(cpuMatch[1]) : 1;
    const podMemGb = memMatch ? parseK8sMemToGb(memMatch[1]) : 4;

    const totalCores = podCores * replicas;
    const totalMemGb = podMemGb * replicas;
    const mapped = mapPodNeedsToAwsInstance(totalCores, totalMemGb);
    const catalogSpec = lookupInstanceSpec(mapped.spec);
    const env = telemetry.env ?? detectEnv(namespace + ' ' + name, 'prod');

    resources.push({
      id: `aws_eks_node_group.${name}`,
      tfType: 'aws_eks_node_group',
      tfName: `${name}_nodes`,
      provider: 'aws',
      category: 'kubernetes',
      region: 'us-east-1',
      instanceSpec: mapped.spec,
      count: mapped.count,
      vcpu: catalogSpec?.vcpu ?? 4,
      memoryGb: catalogSpec?.memoryGb ?? 16,
      storageGb: 0,
      environment: env,
      cpuUtilization: telemetry.cpu ?? (env === 'staging' ? 8 : 16),
      memUtilization: telemetry.mem ?? 26,
      hoursPerDay: telemetry.hours ?? 24,
      attached: true,
      multiAz: false,
      spotEligible: telemetry.spot ?? (kindMatch?.[1] !== 'StatefulSet' || env !== 'prod'),
    });
  }

  if (resources.length === 0) {
    warnings.push('No Kubernetes Deployment or StatefulSet manifests found.');
  }

  return {
    format: 'kubernetes',
    provider: 'aws',
    region: 'us-east-1',
    resources,
    warnings,
  };
}

export function parseInfrastructure(rawInput: string): ParseOutput {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      format: 'terraform',
      provider: 'aws',
      region: 'us-east-1',
      resources: [],
      warnings: ['Paste Terraform HCL, Kubernetes YAML, or JSON cloud inventory to begin analysis.'],
    };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseJsonInventory(trimmed);
  }
  if (trimmed.includes('apiVersion:') && trimmed.includes('kind:')) {
    return parseKubernetesYaml(trimmed);
  }
  return parseTerraform(trimmed);
}
