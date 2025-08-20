const express = require('express');
const axios = require('axios');
const { Pool } = require('pg');
const Redis = require('redis');
const winston = require('winston');
const cron = require('node-cron');
const nodemailer = require('nodemailer');
const client = require('prom-client');

// Create Express app
const app = express();
const PORT = process.env.PORT || 3001;

// Environment configuration
const config = {
  checkInterval: parseInt(process.env.CHECK_INTERVAL) || 60,
  slackWebhookUrl: process.env.SLACK_WEBHOOK_URL,
  pagerDutyKey: process.env.PAGERDUTY_INTEGRATION_KEY,
  emailAlertsEnabled: process.env.EMAIL_ALERTS_ENABLED === 'true',
  smtpHost: process.env.SMTP_HOST,
  smtpPort: parseInt(process.env.SMTP_PORT) || 587,
  smtpUser: process.env.SMTP_USER,
  smtpPassword: process.env.SMTP_PASSWORD,
  alertEmailTo: process.env.ALERT_EMAIL_TO,
  services: {
    backend: process.env.BACKEND_URL || 'http://backend:3000',
    evolutionApi: process.env.EVOLUTION_API_URL || 'http://evolution-api:8080',
    grafana: process.env.GRAFANA_URL || 'http://grafana:3000',
    postgres: {
      host: process.env.POSTGRES_HOST || 'postgres-primary',
      port: parseInt(process.env.POSTGRES_PORT) || 5432,
      database: process.env.POSTGRES_DB || 'whatsapp_crm_prod',
      user: process.env.POSTGRES_USER || 'whatsapp_user',
      password: process.env.POSTGRES_PASSWORD
    },
    redis: {
      host: process.env.REDIS_HOST || 'redis-master',
      port: parseInt(process.env.REDIS_PORT) || 6379,
      password: process.env.REDIS_PASSWORD
    }
  }
};

// Configure logging
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'healthcheck' },
  transports: [
    new winston.transports.File({ filename: '/var/log/healthcheck/error.log', level: 'error' }),
    new winston.transports.File({ filename: '/var/log/healthcheck/combined.log' }),
    new winston.transports.Console({
      format: winston.format.simple()
    })
  ]
});

// Configure Prometheus metrics
const register = new client.Registry();
client.collectDefaultMetrics({ register });

// Custom metrics
const serviceHealthGauge = new client.Gauge({
  name: 'service_health_status',
  help: 'Health status of services (1 = healthy, 0 = unhealthy)',
  labelNames: ['service', 'endpoint']
});

const responseTimeGauge = new client.Gauge({
  name: 'service_response_time_seconds',
  help: 'Response time of service health checks in seconds',
  labelNames: ['service', 'endpoint']
});

const alertCounter = new client.Counter({
  name: 'health_check_alerts_total',
  help: 'Total number of health check alerts sent',
  labelNames: ['service', 'severity', 'channel']
});

register.registerMetric(serviceHealthGauge);
register.registerMetric(responseTimeGauge);
register.registerMetric(alertCounter);

// Database connections
let dbPool;
let redisClient;

// Email transporter
let emailTransporter;

// Initialize connections
async function initializeConnections() {
  try {
    // PostgreSQL connection
    dbPool = new Pool(config.services.postgres);
    
    // Redis connection
    redisClient = Redis.createClient({
      host: config.services.redis.host,
      port: config.services.redis.port,
      password: config.services.redis.password
    });
    
    await redisClient.connect();
    
    // Email transporter
    if (config.emailAlertsEnabled) {
      emailTransporter = nodemailer.createTransporter({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpPort === 465,
        auth: {
          user: config.smtpUser,
          pass: config.smtpPassword
        }
      });
    }
    
    logger.info('Health check service initialized successfully');
  } catch (error) {
    logger.error('Failed to initialize connections:', error);
    process.exit(1);
  }
}

// Health check functions
async function checkService(url, timeout = 10000) {
  const startTime = Date.now();
  try {
    const response = await axios.get(url, { timeout });
    const responseTime = (Date.now() - startTime) / 1000;
    
    return {
      healthy: response.status === 200,
      responseTime,
      status: response.status,
      message: 'OK'
    };
  } catch (error) {
    const responseTime = (Date.now() - startTime) / 1000;
    return {
      healthy: false,
      responseTime,
      status: error.response?.status || 0,
      message: error.message
    };
  }
}

async function checkDatabase() {
  const startTime = Date.now();
  try {
    const client = await dbPool.connect();
    await client.query('SELECT 1');
    client.release();
    
    const responseTime = (Date.now() - startTime) / 1000;
    return {
      healthy: true,
      responseTime,
      message: 'Database connection successful'
    };
  } catch (error) {
    const responseTime = (Date.now() - startTime) / 1000;
    return {
      healthy: false,
      responseTime,
      message: error.message
    };
  }
}

async function checkRedis() {
  const startTime = Date.now();
  try {
    await redisClient.ping();
    const responseTime = (Date.now() - startTime) / 1000;
    return {
      healthy: true,
      responseTime,
      message: 'Redis connection successful'
    };
  } catch (error) {
    const responseTime = (Date.now() - startTime) / 1000;
    return {
      healthy: false,
      responseTime,
      message: error.message
    };
  }
}

// Notification functions
async function sendSlackNotification(message, severity = 'warning') {
  if (!config.slackWebhookUrl) return;
  
  try {
    const color = severity === 'critical' ? '#ff0000' : severity === 'warning' ? '#ffaa00' : '#00ff00';
    const emoji = severity === 'critical' ? '🚨' : severity === 'warning' ? '⚠️' : '✅';
    
    await axios.post(config.slackWebhookUrl, {
      text: `${emoji} WhatsApp CRM Health Alert`,
      attachments: [{
        color,
        fields: [{
          title: 'Alert',
          value: message,
          short: false
        }, {
          title: 'Severity',
          value: severity.toUpperCase(),
          short: true
        }, {
          title: 'Time',
          value: new Date().toISOString(),
          short: true
        }]
      }]
    });
    
    alertCounter.labels('slack', severity, 'slack').inc();
    logger.info(`Slack notification sent: ${message}`);
  } catch (error) {
    logger.error('Failed to send Slack notification:', error);
  }
}

async function sendEmailAlert(subject, message, severity = 'warning') {
  if (!config.emailAlertsEnabled || !emailTransporter) return;
  
  try {
    await emailTransporter.sendMail({
      from: config.smtpUser,
      to: config.alertEmailTo,
      subject: `[${severity.toUpperCase()}] ${subject}`,
      html: `
        <h2>WhatsApp CRM Health Alert</h2>
        <p><strong>Severity:</strong> ${severity.toUpperCase()}</p>
        <p><strong>Time:</strong> ${new Date().toISOString()}</p>
        <p><strong>Message:</strong></p>
        <p>${message}</p>
        <hr>
        <p><em>This is an automated alert from the WhatsApp CRM health monitoring system.</em></p>
      `
    });
    
    alertCounter.labels('email', severity, 'email').inc();
    logger.info(`Email alert sent: ${subject}`);
  } catch (error) {
    logger.error('Failed to send email alert:', error);
  }
}

async function sendPagerDutyAlert(message, severity = 'warning') {
  if (!config.pagerDutyKey) return;
  
  try {
    const eventAction = severity === 'critical' ? 'trigger' : 'acknowledge';
    
    await axios.post('https://events.pagerduty.com/v2/enqueue', {
      routing_key: config.pagerDutyKey,
      event_action: eventAction,
      payload: {
        summary: message,
        severity: severity,
        source: 'whatsapp-crm-healthcheck',
        component: 'health-monitoring',
        group: 'infrastructure',
        class: 'system-health'
      }
    });
    
    alertCounter.labels('pagerduty', severity, 'pagerduty').inc();
    logger.info(`PagerDuty alert sent: ${message}`);
  } catch (error) {
    logger.error('Failed to send PagerDuty alert:', error);
  }
}

// Main health check function
async function performHealthChecks() {
  logger.info('Starting health checks...');
  
  const checks = [
    { name: 'backend', url: `${config.services.backend}/health` },
    { name: 'evolution-api', url: `${config.services.evolutionApi}/health` },
    { name: 'grafana', url: `${config.services.grafana}/api/health` }
  ];
  
  const results = {};
  
  // Check HTTP services
  for (const check of checks) {
    const result = await checkService(check.url);
    results[check.name] = result;
    
    // Update metrics
    serviceHealthGauge.labels(check.name, check.url).set(result.healthy ? 1 : 0);
    responseTimeGauge.labels(check.name, check.url).set(result.responseTime);
    
    // Send alerts if unhealthy
    if (!result.healthy) {
      const message = `Service ${check.name} is unhealthy: ${result.message}`;
      logger.error(message);
      
      await sendSlackNotification(message, 'critical');
      await sendEmailAlert(`Service Down: ${check.name}`, message, 'critical');
      await sendPagerDutyAlert(message, 'critical');
    } else {
      logger.info(`Service ${check.name} is healthy (${result.responseTime}s)`);
    }
  }
  
  // Check database
  const dbResult = await checkDatabase();
  results.database = dbResult;
  serviceHealthGauge.labels('postgresql', 'database').set(dbResult.healthy ? 1 : 0);
  responseTimeGauge.labels('postgresql', 'database').set(dbResult.responseTime);
  
  if (!dbResult.healthy) {
    const message = `Database is unhealthy: ${dbResult.message}`;
    logger.error(message);
    
    await sendSlackNotification(message, 'critical');
    await sendEmailAlert('Database Down', message, 'critical');
    await sendPagerDutyAlert(message, 'critical');
  }
  
  // Check Redis
  const redisResult = await checkRedis();
  results.redis = redisResult;
  serviceHealthGauge.labels('redis', 'cache').set(redisResult.healthy ? 1 : 0);
  responseTimeGauge.labels('redis', 'cache').set(redisResult.responseTime);
  
  if (!redisResult.healthy) {
    const message = `Redis is unhealthy: ${redisResult.message}`;
    logger.error(message);
    
    await sendSlackNotification(message, 'warning');
    await sendEmailAlert('Redis Issues', message, 'warning');
  }
  
  return results;
}

// Express routes
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (error) {
    res.status(500).end(error);
  }
});

app.get('/status', async (req, res) => {
  try {
    const results = await performHealthChecks();
    const overall = Object.values(results).every(r => r.healthy);
    
    res.json({
      overall: overall ? 'healthy' : 'unhealthy',
      timestamp: new Date().toISOString(),
      services: results
    });
  } catch (error) {
    logger.error('Error in status endpoint:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Start the health check service
async function start() {
  try {
    await initializeConnections();
    
    // Schedule regular health checks
    cron.schedule(`*/${config.checkInterval} * * * * *`, async () => {
      try {
        await performHealthChecks();
      } catch (error) {
        logger.error('Error during scheduled health check:', error);
      }
    });
    
    // Start Express server
    app.listen(PORT, () => {
      logger.info(`Health check service started on port ${PORT}`);
    });
    
    // Perform initial health check
    await performHealthChecks();
    
  } catch (error) {
    logger.error('Failed to start health check service:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('Received SIGTERM, shutting down gracefully...');
  
  if (dbPool) {
    await dbPool.end();
  }
  
  if (redisClient) {
    await redisClient.quit();
  }
  
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('Received SIGINT, shutting down gracefully...');
  
  if (dbPool) {
    await dbPool.end();
  }
  
  if (redisClient) {
    await redisClient.quit();
  }
  
  process.exit(0);
});

// Start the service
start();