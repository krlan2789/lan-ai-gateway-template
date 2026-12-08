/**
 * AI Gateway Health Types - Interfaces for health check responses
 */

export interface HealthCheckResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  version: string;
  providers: ProviderHealthSummary[];
}

export interface ProviderHealthSummary {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  priority: number;
  circuitBreakerState: string;
  modelsCount: number;
  activeModelsCount: number;
  lastCheckAt: string | null;
  latencyMs: number | null;
}

export interface DetailedHealthResponse extends HealthCheckResponse {
  checks: {
    database: { status: 'up' | 'down'; latencyMs: number };
    redis: { status: 'up' | 'down'; latencyMs: number };
    providers: ProviderHealthSummary[];
  };
}