# WhatsApp CRM Disaster Recovery Plan

## Overview

This document outlines the disaster recovery procedures for the WhatsApp-Bitrix24 Integration System. It provides step-by-step instructions for recovering from various failure scenarios.

## Recovery Time Objectives (RTO) and Recovery Point Objectives (RPO)

- **RTO (Recovery Time Objective)**: 4 hours maximum downtime
- **RPO (Recovery Point Objective)**: 1 hour maximum data loss
- **Backup Frequency**: Daily full backups, continuous transaction log backups

## Emergency Contact Information

### Technical Team
- **Primary Admin**: [Your Name] - [Your Phone] - [Your Email]
- **Backup Admin**: [Backup Admin] - [Phone] - [Email]
- **Database Admin**: [DBA Name] - [Phone] - [Email]

### Service Providers
- **Cloud Provider**: AWS - [Support Number]
- **Hosting Provider**: [Provider] - [Support Number]
- **Domain Registrar**: [Registrar] - [Support Number]

## Backup Locations

### Primary Backup Storage
- **Location**: `/backups` on production server
- **Retention**: 90 days local storage
- **Encryption**: AES-256-CBC with rotating keys

### Secondary Backup Storage (S3)
- **Bucket**: `whatsapp-crm-backups`
- **Region**: `us-east-1`
- **Storage Classes**: Standard → Standard-IA → Glacier → Deep Archive
- **Retention**: 7 years with automatic lifecycle management

### Tertiary Backup (Off-site)
- **Location**: [Secondary cloud provider or physical location]
- **Frequency**: Weekly
- **Method**: Cross-region replication

## Disaster Scenarios and Recovery Procedures

### Scenario 1: Database Server Failure

#### Symptoms
- Application cannot connect to database
- Database connection errors in logs
- Health checks failing for database service

#### Recovery Steps

1. **Assessment** (5 minutes)
   ```bash
   # Check database service status
   docker ps | grep postgres
   docker logs postgres-primary
   
   # Check system resources
   df -h
   free -h
   top
   ```

2. **Attempt Service Recovery** (10 minutes)
   ```bash
   # Try restarting database service
   docker-compose -f docker-compose.prod.yml restart postgres-primary
   
   # Check logs for errors
   docker logs postgres-primary --tail 50
   ```

3. **Full Database Recovery** (30-60 minutes)
   ```bash
   # Stop all services
   docker-compose -f docker-compose.prod.yml down
   
   # Restore from latest backup
   ./scripts/backup-restore.sh restore-db /backups/database/latest_backup.sql.enc
   
   # Start services
   docker-compose -f docker-compose.prod.yml up -d
   
   # Verify recovery
   ./scripts/backup-restore.sh list
   ```

4. **Verification** (10 minutes)
   ```bash
   # Test database connectivity
   docker exec -it whatsapp-backend npm run db:test
   
   # Run health checks
   curl http://localhost:3001/status
   
   # Check application functionality
   curl http://localhost:3000/health
   ```

### Scenario 2: Complete Server Failure

#### Symptoms
- Server unreachable
- All services down
- No response from monitoring

#### Recovery Steps

1. **Infrastructure Setup** (30 minutes)
   ```bash
   # Provision new server
   # Install Docker and Docker Compose
   # Configure firewall and security groups
   # Set up SSL certificates
   ```

2. **Application Deployment** (20 minutes)
   ```bash
   # Clone repository
   git clone [repository-url]
   cd whatsapp-bitrix-integration
   
   # Set up environment
   cp .env.production.example .env.production
   # Edit .env.production with correct values
   
   # Deploy services
   docker-compose -f docker-compose.prod.yml up -d
   ```

3. **Data Restoration** (60-120 minutes)
   ```bash
   # Download latest backups from S3
   aws s3 sync s3://whatsapp-crm-backups/latest /tmp/recovery/
   
   # Restore database
   ./scripts/backup-restore.sh restore-db /tmp/recovery/database/latest.sql.enc
   
   # Restore Redis data
   ./scripts/backup-restore.sh restore-redis /tmp/recovery/redis/latest.rdb.enc
   
   # Restore application files
   ./scripts/backup-restore.sh restore-files /tmp/recovery/files/latest.tar.gz.enc
   ```

4. **DNS and SSL Update** (15 minutes)
   ```bash
   # Update DNS records to point to new server
   # Update SSL certificates
   ./scripts/ssl-setup.sh
   
   # Verify SSL configuration
   openssl s_client -connect yourdomain.com:443
   ```

### Scenario 3: Data Corruption

#### Symptoms
- Application errors related to data integrity
- Inconsistent data in reports
- Database consistency check failures

#### Recovery Steps

1. **Stop Services** (5 minutes)
   ```bash
   # Stop application services (keep database running)
   docker-compose -f docker-compose.prod.yml stop backend frontend evolution-api
   ```

2. **Data Assessment** (15 minutes)
   ```bash
   # Check database integrity
   docker exec -it postgres-primary psql -U whatsapp_user -d whatsapp_crm_prod -c "
   SELECT pg_database.datname, pg_size_pretty(pg_database_size(pg_database.datname)) AS size 
   FROM pg_database;"
   
   # Check for corruption
   docker exec -it postgres-primary psql -U whatsapp_user -d whatsapp_crm_prod -c "
   REINDEX DATABASE whatsapp_crm_prod;"
   ```

3. **Point-in-Time Recovery** (45 minutes)
   ```bash
   # Find backup before corruption
   ./scripts/backup-restore.sh list
   
   # Restore from specific backup
   ./scripts/backup-restore.sh restore-db /backups/database/postgres_backup_YYYYMMDD_HHMMSS.sql.enc
   ```

4. **Data Verification** (20 minutes)
   ```bash
   # Verify data integrity
   docker exec -it whatsapp-backend npm run data:verify
   
   # Check record counts
   docker exec -it postgres-primary psql -U whatsapp_user -d whatsapp_crm_prod -c "
   SELECT 'users' as table, count(*) from users
   UNION ALL
   SELECT 'messages' as table, count(*) from messages
   UNION ALL
   SELECT 'conversations' as table, count(*) from conversations;"
   ```

### Scenario 4: Security Breach

#### Symptoms
- Unauthorized access detected
- Suspicious activity in logs
- Security alerts from monitoring

#### Immediate Actions (15 minutes)

1. **Isolate Systems**
   ```bash
   # Block external access
   sudo ufw deny in
   
   # Stop vulnerable services
   docker-compose -f docker-compose.prod.yml stop
   ```

2. **Change Credentials**
   ```bash
   # Generate new passwords
   openssl rand -base64 32
   
   # Update database passwords
   # Update API keys
   # Update SSL certificates
   ```

3. **Backup Current State**
   ```bash
   # Create forensic backup
   ./scripts/backup-restore.sh backup
   cp -r /var/log/app /tmp/forensic-logs-$(date +%Y%m%d)
   ```

#### Recovery Actions (60 minutes)

1. **Clean Recovery**
   ```bash
   # Restore from known good backup (pre-breach)
   ./scripts/backup-restore.sh restore-db /backups/database/clean_backup.sql.enc
   
   # Update all credentials
   # Patch security vulnerabilities
   # Implement additional security measures
   ```

2. **Security Hardening**
   ```bash
   # Update firewall rules
   # Enable additional monitoring
   # Implement rate limiting
   # Update SSL/TLS configuration
   ```

## Recovery Verification Checklist

### System Level
- [ ] All Docker containers running
- [ ] System resources within normal limits
- [ ] Disk space sufficient
- [ ] Network connectivity restored

### Application Level
- [ ] API endpoints responding
- [ ] Database queries executing
- [ ] Authentication working
- [ ] File uploads/downloads working

### Business Logic
- [ ] WhatsApp message sending/receiving
- [ ] Bitrix24 integration functional
- [ ] User management working
- [ ] Reporting features operational

### Monitoring and Alerts
- [ ] Prometheus metrics collecting
- [ ] Grafana dashboards displaying
- [ ] Health checks passing
- [ ] Alert notifications working

## Post-Recovery Actions

### Immediate (Within 1 hour)
1. Document the incident and recovery steps
2. Notify stakeholders of service restoration
3. Monitor system closely for any issues
4. Verify all backup processes are working

### Short-term (Within 24 hours)
1. Conduct post-incident review
2. Update monitoring and alerting
3. Test all backup and recovery procedures
4. Review and update security measures

### Long-term (Within 1 week)
1. Update disaster recovery plan based on lessons learned
2. Conduct team training on new procedures
3. Implement additional preventive measures
4. Schedule regular disaster recovery drills

## Regular Maintenance

### Daily
- [ ] Verify backup completion
- [ ] Review system logs
- [ ] Check monitoring alerts
- [ ] Monitor system performance

### Weekly
- [ ] Test backup restoration (sample)
- [ ] Review security logs
- [ ] Update system patches
- [ ] Verify SSL certificate validity

### Monthly
- [ ] Full disaster recovery drill
- [ ] Review and update documentation
- [ ] Capacity planning review
- [ ] Security audit

### Quarterly
- [ ] Update emergency contact information
- [ ] Review and test all recovery procedures
- [ ] Update RTO/RPO objectives
- [ ] Conduct business continuity planning

## Testing and Validation

### Backup Testing
```bash
# Test database backup restoration
./scripts/backup-restore.sh backup-db
./scripts/backup-restore.sh restore-db /backups/database/test_restore.sql

# Test file backup restoration
./scripts/backup-restore.sh backup-files
./scripts/backup-restore.sh restore-files /backups/files/test_restore.tar.gz

# Verify backup integrity
./scripts/backup-health-check.sh
```

### Recovery Testing
```bash
# Simulate failure scenarios in staging environment
# Test automated failover procedures
# Validate monitoring and alerting
# Measure actual RTO and RPO
```

## Automation and Scripts

### Available Scripts
- `./scripts/backup-restore.sh` - Main backup and recovery operations
- `./scripts/backup-scheduler.sh` - Automated backup scheduling
- `./scripts/backup-health-check.sh` - Backup system health monitoring
- `./scripts/disaster-recovery.sh` - Automated disaster recovery procedures
- `./scripts/ssl-setup.sh` - SSL certificate management

### Monitoring Dashboards
- Grafana: http://localhost:3001
- Prometheus: http://localhost:9090
- Health Check: http://localhost:3001/status

## Documentation Updates

This disaster recovery plan should be reviewed and updated:
- After any major system changes
- Following each disaster recovery incident
- At least quarterly during scheduled reviews
- When new team members join

**Last Updated**: [Current Date]
**Next Review Date**: [Date + 3 months]
**Document Version**: 1.0