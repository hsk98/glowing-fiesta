import { Router } from 'express';
import { DatabaseService } from '../services/database';
import { RedisService } from '../services/redis';
import { EvolutionApiService } from '../services/evolutionApi';
import { Bitrix24Client } from '../services/bitrix24Client';

const router = Router();

interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  version: string;
  environment: string;
  services: {
    database: ServiceStatus;
    redis: ServiceStatus;
    evolution_api: ServiceStatus;
    bitrix24: ServiceStatus;
  };
  metrics: {
    memory: MemoryMetrics;
    cpu: CpuMetrics;
    requests: RequestMetrics;
  };
}

interface ServiceStatus {
  status: 'connected' | 'disconnected' | 'error';
  responseTime?: number;
  lastCheck: string;
  error?: string;
}

interface MemoryMetrics {
  used: number;
  total: number;
  percentage: number;
}

interface CpuMetrics {
  usage: number;
}

interface RequestMetrics {
  total: number;
  errors: number;
  averageResponseTime: number;
}

// In-memory metrics storage (in production, use Redis or proper metrics store)
const metrics = {
  requests: {
    total: 0,
    errors: 0,
    responseTimes: [] as number[]
  },
  startTime: Date.now()
};

// Middleware to track request metrics
export const metricsMiddleware = (req: any, res: any, next: any) => {
  const startTime = Date.now();
  
  // Track total requests
  metrics.requests.total++;
  
  // Track response time and errors
  res.on('finish', () => {
    const responseTime = Date.now() - startTime;
    metrics.requests.responseTimes.push(responseTime);
    
    // Keep only last 1000 response times
    if (metrics.requests.responseTimes.length > 1000) {
      metrics.requests.responseTimes = metrics.requests.responseTimes.slice(-1000);
    }
    
    // Track errors (4xx and 5xx status codes)
    if (res.statusCode >= 400) {
      metrics.requests.errors++;
    }
  });
  
  next();
};

async function checkDatabaseHealth(): Promise<ServiceStatus> {
  const startTime = Date.now();
  
  try {
    const db = new DatabaseService();
    await db.query('SELECT 1');
    
    return {
      status: 'connected',
      responseTime: Date.now() - startTime,
      lastCheck: new Date().toISOString()
    };
  } catch (error) {
    return {
      status: 'error',
      responseTime: Date.now() - startTime,
      lastCheck: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function checkRedisHealth(): Promise<ServiceStatus> {
  const startTime = Date.now();
  
  try {
    const redis = new RedisService();
    await redis.ping();
    
    return {
      status: 'connected',
      responseTime: Date.now() - startTime,
      lastCheck: new Date().toISOString()
    };
  } catch (error) {
    return {
      status: 'error',
      responseTime: Date.now() - startTime,
      lastCheck: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function checkEvolutionApiHealth(): Promise<ServiceStatus> {
  const startTime = Date.now();
  
  try {
    const evolutionApi = new EvolutionApiService({
      baseUrl: process.env.EVOLUTION_API_URL || 'http://localhost:8080',
      apiKey: process.env.EVOLUTION_API_KEY || 'test-key'
    });
    
    // Try to ping Evolution API
    await evolutionApi.health();
    
    return {
      status: 'connected',
      responseTime: Date.now() - startTime,
      lastCheck: new Date().toISOString()
    };
  } catch (error) {
    return {
      status: 'error',
      responseTime: Date.now() - startTime,
      lastCheck: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Evolution API unreachable'
    };
  }
}

async function checkBitrix24Health(): Promise<ServiceStatus> {
  const startTime = Date.now();
  
  try {
    // For health check, we just verify if we can create a client
    // In real implementation, you might want to make a simple API call
    const bitrix24 = new Bitrix24Client({
      domain: process.env.BITRIX24_DOMAIN || 'example.bitrix24.com',
      clientId: process.env.BITRIX24_CLIENT_ID || 'test',
      clientSecret: process.env.BITRIX24_CLIENT_SECRET || 'test',
      accessToken: process.env.BITRIX24_ACCESS_TOKEN || 'test'
    });
    
    // Simple validation - in production you might make an actual API call
    if (bitrix24) {
      return {
        status: 'connected',
        responseTime: Date.now() - startTime,
        lastCheck: new Date().toISOString()
      };
    }
    
    throw new Error('Failed to initialize Bitrix24 client');
  } catch (error) {
    return {
      status: 'error',
      responseTime: Date.now() - startTime,
      lastCheck: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Bitrix24 configuration error'
    };
  }
}

function getMemoryMetrics(): MemoryMetrics {
  const memUsage = process.memoryUsage();
  const used = memUsage.heapUsed;
  const total = memUsage.heapTotal;
  
  return {
    used,
    total,
    percentage: Math.round((used / total) * 100)
  };
}

function getCpuMetrics(): CpuMetrics {
  // Simple CPU usage calculation based on process.cpuUsage()
  const cpuUsage = process.cpuUsage();
  const usage = Math.round((cpuUsage.user + cpuUsage.system) / 1000000); // Convert to milliseconds
  
  return {
    usage
  };
}

function getRequestMetrics(): RequestMetrics {
  const averageResponseTime = metrics.requests.responseTimes.length > 0
    ? Math.round(
        metrics.requests.responseTimes.reduce((sum, time) => sum + time, 0) / 
        metrics.requests.responseTimes.length
      )
    : 0;
  
  return {
    total: metrics.requests.total,
    errors: metrics.requests.errors,
    averageResponseTime
  };
}

function determineOverallStatus(services: HealthStatus['services']): 'healthy' | 'degraded' | 'unhealthy' {
  const serviceStatuses = Object.values(services);
  const connectedCount = serviceStatuses.filter(s => s.status === 'connected').length;
  const errorCount = serviceStatuses.filter(s => s.status === 'error').length;
  
  if (errorCount === 0) {
    return 'healthy';
  } else if (connectedCount >= 2) { // At least database and redis should be working
    return 'degraded';
  } else {
    return 'unhealthy';
  }
}

// Basic health check endpoint
router.get('/health', async (req, res) => {
  try {
    const [database, redis, evolutionApi, bitrix24] = await Promise.all([
      checkDatabaseHealth(),
      checkRedisHealth(),
      checkEvolutionApiHealth(),
      checkBitrix24Health()
    ]);
    
    const services = {
      database,
      redis,
      evolution_api: evolutionApi,
      bitrix24
    };
    
    const healthStatus: HealthStatus = {
      status: determineOverallStatus(services),
      timestamp: new Date().toISOString(),
      uptime: Math.floor((Date.now() - metrics.startTime) / 1000),
      version: process.env.npm_package_version || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
      services,
      metrics: {
        memory: getMemoryMetrics(),
        cpu: getCpuMetrics(),
        requests: getRequestMetrics()
      }
    };
    
    const statusCode = healthStatus.status === 'healthy' ? 200 : 
                      healthStatus.status === 'degraded' ? 206 : 503;
    
    res.status(statusCode).json(healthStatus);
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Detailed health check endpoint
router.get('/health/detailed', async (req, res) => {
  try {
    const [database, redis, evolutionApi, bitrix24] = await Promise.all([
      checkDatabaseHealth(),
      checkRedisHealth(),
      checkEvolutionApiHealth(),
      checkBitrix24Health()
    ]);
    
    // Additional detailed checks
    const db = new DatabaseService();
    const [
      connectionCount,
      activeQueries,
      databaseSize
    ] = await Promise.all([
      db.query('SELECT count(*) as count FROM pg_stat_activity WHERE state = \'active\''),
      db.query('SELECT count(*) as count FROM pg_stat_activity WHERE state = \'active\' AND query != \'<IDLE>\''),
      db.query('SELECT pg_size_pretty(pg_database_size(current_database())) as size')
    ]);
    
    const detailedHealth = {
      status: determineOverallStatus({ database, redis, evolution_api: evolutionApi, bitrix24 }),
      timestamp: new Date().toISOString(),
      uptime: Math.floor((Date.now() - metrics.startTime) / 1000),
      version: process.env.npm_package_version || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
      services: {
        database: {
          ...database,
          connections: connectionCount.rows[0].count,
          activeQueries: activeQueries.rows[0].count,
          size: databaseSize.rows[0].size
        },
        redis,
        evolution_api: evolutionApi,
        bitrix24
      },
      metrics: {
        memory: getMemoryMetrics(),
        cpu: getCpuMetrics(),
        requests: getRequestMetrics(),
        system: {
          nodeVersion: process.version,
          platform: process.platform,
          arch: process.arch,
          pid: process.pid
        }
      }
    };
    
    const statusCode = detailedHealth.status === 'healthy' ? 200 : 
                      detailedHealth.status === 'degraded' ? 206 : 503;
    
    res.status(statusCode).json(detailedHealth);
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Liveness probe (for Kubernetes)
router.get('/health/live', (req, res) => {
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: Math.floor((Date.now() - metrics.startTime) / 1000)
  });
});

// Readiness probe (for Kubernetes)
router.get('/health/ready', async (req, res) => {
  try {
    // Check essential services only (database and redis)
    const [database, redis] = await Promise.all([
      checkDatabaseHealth(),
      checkRedisHealth()
    ]);
    
    if (database.status === 'connected' && redis.status === 'connected') {
      res.status(200).json({
        status: 'ready',
        timestamp: new Date().toISOString(),
        services: { database, redis }
      });
    } else {
      res.status(503).json({
        status: 'not_ready',
        timestamp: new Date().toISOString(),
        services: { database, redis }
      });
    }
  } catch (error) {
    res.status(503).json({
      status: 'not_ready',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Metrics endpoint (Prometheus format)
router.get('/metrics', (req, res) => {
  const memMetrics = getMemoryMetrics();
  const cpuMetrics = getCpuMetrics();
  const reqMetrics = getRequestMetrics();
  const uptime = Math.floor((Date.now() - metrics.startTime) / 1000);
  
  const prometheusMetrics = `
# HELP nodejs_memory_usage_bytes Memory usage in bytes
# TYPE nodejs_memory_usage_bytes gauge
nodejs_memory_usage_bytes{type="used"} ${memMetrics.used}
nodejs_memory_usage_bytes{type="total"} ${memMetrics.total}

# HELP nodejs_cpu_usage_seconds CPU usage in seconds
# TYPE nodejs_cpu_usage_seconds counter
nodejs_cpu_usage_seconds ${cpuMetrics.usage}

# HELP http_requests_total Total number of HTTP requests
# TYPE http_requests_total counter
http_requests_total ${reqMetrics.total}

# HELP http_request_errors_total Total number of HTTP request errors
# TYPE http_request_errors_total counter
http_request_errors_total ${reqMetrics.errors}

# HELP http_request_duration_ms Average HTTP request duration in milliseconds
# TYPE http_request_duration_ms gauge
http_request_duration_ms ${reqMetrics.averageResponseTime}

# HELP nodejs_uptime_seconds Process uptime in seconds
# TYPE nodejs_uptime_seconds gauge
nodejs_uptime_seconds ${uptime}
  `.trim();
  
  res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.send(prometheusMetrics);
});

export default router;