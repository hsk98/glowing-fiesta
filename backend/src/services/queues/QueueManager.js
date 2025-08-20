/**
 * Queue Manager
 * Manages Redis-based queues using Bull for message processing
 */

const Bull = require('bull');
const Redis = require('ioredis');

class QueueManager {
  constructor(config = {}) {
    this.config = {
      redis: {
        host: config.redisHost || process.env.REDIS_HOST || 'localhost',
        port: config.redisPort || process.env.REDIS_PORT || 6379,
        password: config.redisPassword || process.env.REDIS_PASSWORD || null,
        db: config.redisDb || process.env.REDIS_DB || 0,
        maxRetriesPerRequest: 3,
        retryDelayOnFailover: 100,
        enableReadyCheck: false,
        maxLoadingTimeout: 1000,
        ...config.redis
      },
      defaultJobOptions: {
        removeOnComplete: 100,
        removeOnFail: 50,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000
        },
        ...config.defaultJobOptions
      },
      ...config
    };

    this.logger = config.logger || console;
    this.queues = new Map();
    this.isInitialized = false;
    
    // Initialize Redis connection
    this.redis = new Redis(this.config.redis);
    this._setupRedisEventHandlers();
  }

  /**
   * Initialize all queues
   */
  async initialize() {
    try {
      this.logger.info('[QueueManager] Initializing queues...');

      // Create queues
      await this._createQueues();
      
      // Setup queue event handlers
      this._setupQueueEventHandlers();
      
      this.isInitialized = true;
      this.logger.info('[QueueManager] All queues initialized successfully');
      
      return true;
    } catch (error) {
      this.logger.error('[QueueManager] Failed to initialize queues:', error.message);
      throw error;
    }
  }

  /**
   * Create all required queues
   * @private
   */
  async _createQueues() {
    const queueConfigs = [
      {
        name: 'incoming-messages',
        description: 'Process incoming WhatsApp messages',
        options: {
          defaultJobOptions: {
            ...this.config.defaultJobOptions,
            priority: 1, // High priority for incoming messages
            delay: 0
          }
        }
      },
      {
        name: 'outgoing-messages',
        description: 'Process outgoing WhatsApp messages',
        options: {
          defaultJobOptions: {
            ...this.config.defaultJobOptions,
            priority: 2,
            delay: 0
          }
        }
      },
      {
        name: 'bitrix24-sync',
        description: 'Sync data to Bitrix24 CRM',
        options: {
          defaultJobOptions: {
            ...this.config.defaultJobOptions,
            priority: 3,
            delay: 1000 // Small delay to batch operations
          }
        }
      },
      {
        name: 'contact-processing',
        description: 'Process contact creation and updates',
        options: {
          defaultJobOptions: {
            ...this.config.defaultJobOptions,
            priority: 4,
            delay: 500
          }
        }
      },
      {
        name: 'retry-failed',
        description: 'Retry failed operations',
        options: {
          defaultJobOptions: {
            ...this.config.defaultJobOptions,
            priority: 5,
            delay: 5000, // Wait before retrying
            attempts: 5
          }
        }
      },
      {
        name: 'webhook-processing',
        description: 'Process webhook payloads',
        options: {
          defaultJobOptions: {
            ...this.config.defaultJobOptions,
            priority: 1,
            delay: 0
          }
        }
      },
      {
        name: 'media-processing',
        description: 'Process media files and uploads',
        options: {
          defaultJobOptions: {
            ...this.config.defaultJobOptions,
            priority: 6,
            delay: 0,
            attempts: 2 // Media processing is less critical
          }
        }
      }
    ];

    for (const queueConfig of queueConfigs) {
      const queue = new Bull(queueConfig.name, {
        redis: this.config.redis,
        ...queueConfig.options
      });

      this.queues.set(queueConfig.name, {
        queue,
        description: queueConfig.description,
        stats: {
          processed: 0,
          failed: 0,
          active: 0,
          waiting: 0,
          completed: 0
        }
      });

      this.logger.info(`[QueueManager] Created queue: ${queueConfig.name}`);
    }
  }

  /**
   * Get queue by name
   */
  getQueue(name) {
    const queueData = this.queues.get(name);
    return queueData ? queueData.queue : null;
  }

  /**
   * Add job to queue
   */
  async addJob(queueName, jobType, data, options = {}) {
    try {
      if (!this.isInitialized) {
        throw new Error('QueueManager not initialized');
      }

      const queue = this.getQueue(queueName);
      if (!queue) {
        throw new Error(`Queue '${queueName}' not found`);
      }

      const jobOptions = {
        ...this.config.defaultJobOptions,
        ...options
      };

      // Add job metadata
      const jobData = {
        ...data,
        jobType,
        queueName,
        createdAt: new Date().toISOString(),
        jobId: this._generateJobId(queueName, jobType)
      };

      const job = await queue.add(jobType, jobData, jobOptions);
      
      this.logger.debug(`[QueueManager] Added job ${job.id} to queue ${queueName}:${jobType}`);
      
      return job;
    } catch (error) {
      this.logger.error(`[QueueManager] Failed to add job to ${queueName}:`, error.message);
      throw error;
    }
  }

  /**
   * Process jobs in a queue
   */
  async processQueue(queueName, jobType, processor, concurrency = 1) {
    try {
      const queue = this.getQueue(queueName);
      if (!queue) {
        throw new Error(`Queue '${queueName}' not found`);
      }

      // Wrap processor with error handling and logging
      const wrappedProcessor = async (job) => {
        const startTime = Date.now();
        const { jobType: type, jobId } = job.data;
        
        this.logger.info(`[QueueManager] Processing job ${job.id} (${queueName}:${type})`);
        
        try {
          // Update job progress
          await job.progress(0);
          
          // Process the job
          const result = await processor(job);
          
          // Update final progress
          await job.progress(100);
          
          const duration = Date.now() - startTime;
          this.logger.info(`[QueueManager] Completed job ${job.id} in ${duration}ms`);
          
          // Update stats
          this._updateQueueStats(queueName, 'processed');
          
          return result;
        } catch (error) {
          const duration = Date.now() - startTime;
          this.logger.error(`[QueueManager] Failed job ${job.id} after ${duration}ms:`, error.message);
          
          // Update stats
          this._updateQueueStats(queueName, 'failed');
          
          // Add to retry queue if retryable
          if (this._isRetryableError(error) && job.attemptsMade < job.opts.attempts) {
            await this.addJob('retry-failed', 'retry-job', {
              originalQueue: queueName,
              originalJobType: type,
              originalData: job.data,
              error: error.message,
              attempt: job.attemptsMade + 1
            }, {
              delay: this._calculateRetryDelay(job.attemptsMade)
            });
          }
          
          throw error;
        }
      };

      queue.process(jobType, concurrency, wrappedProcessor);
      
      this.logger.info(`[QueueManager] Registered processor for ${queueName}:${jobType} (concurrency: ${concurrency})`);
    } catch (error) {
      this.logger.error(`[QueueManager] Failed to register processor for ${queueName}:`, error.message);
      throw error;
    }
  }

  /**
   * Get queue statistics
   */
  async getQueueStats(queueName) {
    try {
      const queueData = this.queues.get(queueName);
      if (!queueData) {
        throw new Error(`Queue '${queueName}' not found`);
      }

      const queue = queueData.queue;
      const [waiting, active, completed, failed] = await Promise.all([
        queue.getWaiting(),
        queue.getActive(),
        queue.getCompleted(),
        queue.getFailed()
      ]);

      return {
        name: queueName,
        description: queueData.description,
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        processed: queueData.stats.processed,
        isPaused: await queue.isPaused()
      };
    } catch (error) {
      this.logger.error(`[QueueManager] Failed to get stats for ${queueName}:`, error.message);
      throw error;
    }
  }

  /**
   * Get all queue statistics
   */
  async getAllQueueStats() {
    const stats = {};
    
    for (const queueName of this.queues.keys()) {
      try {
        stats[queueName] = await this.getQueueStats(queueName);
      } catch (error) {
        stats[queueName] = { error: error.message };
      }
    }
    
    return stats;
  }

  /**
   * Pause queue
   */
  async pauseQueue(queueName) {
    const queue = this.getQueue(queueName);
    if (!queue) {
      throw new Error(`Queue '${queueName}' not found`);
    }

    await queue.pause();
    this.logger.info(`[QueueManager] Paused queue: ${queueName}`);
  }

  /**
   * Resume queue
   */
  async resumeQueue(queueName) {
    const queue = this.getQueue(queueName);
    if (!queue) {
      throw new Error(`Queue '${queueName}' not found`);
    }

    await queue.resume();
    this.logger.info(`[QueueManager] Resumed queue: ${queueName}`);
  }

  /**
   * Clean queue (remove completed/failed jobs)
   */
  async cleanQueue(queueName, grace = 24 * 60 * 60 * 1000) {
    const queue = this.getQueue(queueName);
    if (!queue) {
      throw new Error(`Queue '${queueName}' not found`);
    }

    const [cleanedCompleted, cleanedFailed] = await Promise.all([
      queue.clean(grace, 'completed'),
      queue.clean(grace, 'failed')
    ]);

    this.logger.info(`[QueueManager] Cleaned queue ${queueName}: ${cleanedCompleted} completed, ${cleanedFailed} failed jobs removed`);
    
    return {
      completed: cleanedCompleted,
      failed: cleanedFailed
    };
  }

  /**
   * Graceful shutdown
   */
  async shutdown() {
    try {
      this.logger.info('[QueueManager] Shutting down queues...');

      // Close all queues
      const closePromises = Array.from(this.queues.values()).map(queueData => 
        queueData.queue.close()
      );

      await Promise.all(closePromises);

      // Close Redis connection
      await this.redis.quit();

      this.logger.info('[QueueManager] All queues closed successfully');
    } catch (error) {
      this.logger.error('[QueueManager] Error during shutdown:', error.message);
      throw error;
    }
  }

  /**
   * Setup Redis event handlers
   * @private
   */
  _setupRedisEventHandlers() {
    this.redis.on('connect', () => {
      this.logger.info('[QueueManager] Redis connected');
    });

    this.redis.on('ready', () => {
      this.logger.info('[QueueManager] Redis ready');
    });

    this.redis.on('error', (error) => {
      this.logger.error('[QueueManager] Redis error:', error.message);
    });

    this.redis.on('close', () => {
      this.logger.info('[QueueManager] Redis connection closed');
    });

    this.redis.on('reconnecting', () => {
      this.logger.info('[QueueManager] Redis reconnecting...');
    });
  }

  /**
   * Setup queue event handlers
   * @private
   */
  _setupQueueEventHandlers() {
    for (const [queueName, queueData] of this.queues) {
      const queue = queueData.queue;

      queue.on('error', (error) => {
        this.logger.error(`[QueueManager] Queue ${queueName} error:`, error.message);
      });

      queue.on('waiting', (jobId) => {
        this.logger.debug(`[QueueManager] Job ${jobId} waiting in ${queueName}`);
        this._updateQueueStats(queueName, 'waiting');
      });

      queue.on('active', (job, jobPromise) => {
        this.logger.debug(`[QueueManager] Job ${job.id} active in ${queueName}`);
        this._updateQueueStats(queueName, 'active');
      });

      queue.on('completed', (job, result) => {
        this.logger.debug(`[QueueManager] Job ${job.id} completed in ${queueName}`);
        this._updateQueueStats(queueName, 'completed');
      });

      queue.on('failed', (job, error) => {
        this.logger.warn(`[QueueManager] Job ${job.id} failed in ${queueName}:`, error.message);
        this._updateQueueStats(queueName, 'failed');
      });

      queue.on('progress', (job, progress) => {
        this.logger.debug(`[QueueManager] Job ${job.id} progress: ${progress}%`);
      });

      queue.on('stalled', (job) => {
        this.logger.warn(`[QueueManager] Job ${job.id} stalled in ${queueName}`);
      });
    }
  }

  /**
   * Update queue statistics
   * @private
   */
  _updateQueueStats(queueName, type) {
    const queueData = this.queues.get(queueName);
    if (queueData && queueData.stats[type] !== undefined) {
      queueData.stats[type]++;
    }
  }

  /**
   * Generate unique job ID
   * @private
   */
  _generateJobId(queueName, jobType) {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substr(2, 9);
    return `${queueName}_${jobType}_${timestamp}_${random}`;
  }

  /**
   * Calculate retry delay with exponential backoff
   * @private
   */
  _calculateRetryDelay(attemptsMade) {
    const baseDelay = 2000; // 2 seconds
    const maxDelay = 60000; // 1 minute
    const delay = Math.min(baseDelay * Math.pow(2, attemptsMade), maxDelay);
    
    // Add jitter
    const jitter = delay * 0.1 * Math.random();
    return Math.round(delay + jitter);
  }

  /**
   * Check if error is retryable
   * @private
   */
  _isRetryableError(error) {
    const retryableErrors = [
      'ECONNRESET',
      'ENOTFOUND',
      'ECONNREFUSED',
      'ETIMEDOUT',
      'NETWORK_ERROR',
      'RATE_LIMITED',
      'SERVER_ERROR'
    ];

    return retryableErrors.some(errorType => 
      error.message.includes(errorType) || 
      error.code === errorType ||
      error.status >= 500
    );
  }
}

module.exports = QueueManager;