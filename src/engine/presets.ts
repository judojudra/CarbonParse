export interface InfraPreset {
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  format: 'terraform' | 'json' | 'kubernetes';
  code: string;
}

export const INFRA_PRESETS: InfraPreset[] = [
  {
    id: 'fintech-aws',
    name: 'Series-B FinTech API',
    subtitle: 'AWS us-east-1 · Over-provisioned EC2, legacy RDS, gp2 & zombie dev DB',
    badge: 'Terraform HCL',
    format: 'terraform',
    code: `provider "aws" {
  region = "us-east-1"
}

# Core payment gateway fleet (over-provisioned x86)
# @telemetry cpu=14 mem=29 hours=24 env=prod
resource "aws_instance" "payment_api" {
  count         = 4
  instance_type = "m5.4xlarge"
  ami           = "ami-0c55b159cbfafe1f0"

  tags = {
    Name        = "payment-api-prod"
    Environment = "prod"
  }
}

# Primary ledger database (low CPU, legacy r5 family)
# @telemetry cpu=18 mem=38 hours=24 env=prod
resource "aws_db_instance" "ledger_primary" {
  identifier        = "ledger-prod-pg"
  instance_class    = "db.r5.2xlarge"
  engine            = "postgres"
  allocated_storage = 1000
  storage_type      = "gp2"
  multi_az          = true

  tags = {
    Environment = "prod"
  }
}

# Idle staging database running 24/7
# @telemetry cpu=2 mem=11 hours=24 env=dev
resource "aws_db_instance" "staging_sandbox_db" {
  identifier        = "staging-sandbox-pg"
  instance_class    = "db.m5.xlarge"
  engine            = "postgres"
  allocated_storage = 400
  storage_type      = "gp2"
  multi_az          = false

  tags = {
    Environment = "dev"
    Owner       = "legacy-qa"
  }
}

# Unattached legacy EBS volume left from old migration
# @telemetry cpu=0 mem=0 hours=24 env=staging attached=false
resource "aws_ebs_volume" "unattached_snapshot_vol" {
  availability_zone = "us-east-1a"
  size              = 2000
  type              = "gp2"

  tags = {
    Environment = "staging"
    Attached    = "false"
  }
}

# Redundant NAT Gateways across 3 AZs for low-egress dev VPC
# @telemetry cpu=4 mem=5 hours=24 env=staging
resource "aws_nat_gateway" "staging_nat" {
  count         = 3
  allocation_id = "eipalloc-0a1b2c3d"
  subnet_id     = "subnet-09f8e7d6"

  tags = {
    Environment = "staging"
  }
}`,
  },
  {
    id: 'ai-inference',
    name: 'AI Inference & Batch Cluster',
    subtitle: 'AWS us-east-2 · Always-on GPUs at 21% duty cycle & oversized ETL nodes',
    badge: 'Terraform HCL',
    format: 'terraform',
    code: `provider "aws" {
  region = "us-east-2"
}

# LLM & embedding inference pool running 24/7 on-demand
# @telemetry cpu=21 mem=34 hours=24 env=prod spot=true
resource "aws_instance" "gpu_inference_pool" {
  count         = 3
  instance_type = "g5.4xlarge"
  ami           = "ami-0deep-learning-x86"

  tags = {
    Name        = "ml-inference-gpu"
    Environment = "prod"
    Workload    = "stateless-inference"
  }
}

# Batch feature engineering workers (bursty 6h/day workload)
# @telemetry cpu=16 mem=24 hours=24 env=prod spot=true
resource "aws_eks_node_group" "etl_batch_workers" {
  cluster_name   = "ml-platform-eks"
  instance_types = ["c5.9xlarge"]
  desired_size   = 4
  min_size       = 4
  max_size       = 8

  tags = {
    Environment = "prod"
    Workload    = "batch-etl"
  }
}

# Oversized model artifact cache EBS
# @telemetry cpu=5 mem=18 hours=24 env=prod
resource "aws_ebs_volume" "model_cache_gp2" {
  availability_zone = "us-east-2a"
  size              = 4000
  type              = "gp2"

  tags = {
    Environment = "prod"
  }
}`,
  },
  {
    id: 'saas-eu',
    name: 'Global SaaS & EKS Fleet',
    subtitle: 'AWS eu-west-2 · x86 EKS nodes, 24/7 staging & high-carbon grid',
    badge: 'Terraform HCL',
    format: 'terraform',
    code: `provider "aws" {
  region = "eu-west-2"
}

# Production Kubernetes worker fleet
# @telemetry cpu=23 mem=39 hours=24 env=prod
resource "aws_eks_node_group" "saas_core_nodes" {
  cluster_name   = "saas-prod-uk"
  instance_types = ["m5.2xlarge"]
  desired_size   = 6
  min_size       = 6
  max_size       = 12

  tags = {
    Environment = "prod"
  }
}

# Staging EKS cluster running nights & weekends
# @telemetry cpu=7 mem=19 hours=24 env=staging spot=true
resource "aws_eks_node_group" "saas_staging_nodes" {
  cluster_name   = "saas-staging-uk"
  instance_types = ["t3.xlarge"]
  desired_size   = 4
  min_size       = 4
  max_size       = 6

  tags = {
    Environment = "staging"
  }
}

# Customer analytics Postgres
# @telemetry cpu=27 mem=44 hours=24 env=prod
resource "aws_db_instance" "analytics_pg" {
  identifier        = "saas-analytics"
  instance_class    = "db.m5.2xlarge"
  engine            = "postgres"
  allocated_storage = 800
  storage_type      = "gp2"
  multi_az          = true

  tags = {
    Environment = "prod"
  }
}`,
  },
  {
    id: 'k8s-workload',
    name: 'Kubernetes Workload Manifest',
    subtitle: 'K8s YAML · Over-requested CPU/Memory pods mapped to cloud nodes',
    badge: 'K8s YAML',
    format: 'kubernetes',
    code: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: checkout-service
  namespace: prod
spec:
  replicas: 10
  # @telemetry cpu=15 mem=26 hours=24 env=prod
  template:
    spec:
      containers:
        - name: checkout-api
          resources:
            requests:
              cpu: "2000m"
              memory: "8Gi"
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: pdf-invoice-worker
  namespace: prod
spec:
  replicas: 6
  # @telemetry cpu=9 mem=18 hours=24 env=prod spot=true
  template:
    spec:
      containers:
        - name: worker
          resources:
            requests:
              cpu: "4000m"
              memory: "8Gi"
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: preview-cache
  namespace: staging
spec:
  replicas: 3
  # @telemetry cpu=3 mem=12 hours=24 env=staging
  template:
    spec:
      containers:
        - name: redis
          resources:
            requests:
              cpu: "1000m"
              memory: "4Gi"`,
  },
  {
    id: 'multicloud-json',
    name: 'Cloud Cost & Inventory JSON',
    subtitle: 'GCP us-central1 · FinOps export with VMs, idle nodes & disks',
    badge: 'JSON Export',
    format: 'json',
    code: `{
  "provider": "gcp",
  "region": "us-central1",
  "resources": [
    {
      "name": "data_warehouse_workers",
      "type": "google_compute_instance",
      "instanceType": "n2-standard-16",
      "count": 4,
      "environment": "prod",
      "cpuUtilization": 16,
      "memUtilization": 31,
      "hoursPerDay": 24,
      "spotEligible": true
    },
    {
      "name": "api_gateway_vms",
      "type": "google_compute_instance",
      "instanceType": "n2-standard-8",
      "count": 3,
      "environment": "prod",
      "cpuUtilization": 28,
      "memUtilization": 42,
      "hoursPerDay": 24
    },
    {
      "name": "qa_ephemeral_runner",
      "type": "google_compute_instance",
      "instanceType": "n2-standard-4",
      "count": 2,
      "environment": "dev",
      "cpuUtilization": 3,
      "memUtilization": 9,
      "hoursPerDay": 24
    }
  ]
}`,
  },
];
