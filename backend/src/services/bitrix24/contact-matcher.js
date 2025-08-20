/**
 * Bitrix24 Contact Matching Service
 * Handles intelligent contact matching with multiple phone format support
 */

const { PHONE_TYPES, ERROR_CODES } = require('./types');

class ContactMatcher {
    constructor(bitrix24Client, options = {}) {
        this.client = bitrix24Client;
        this.config = {
            // Phone number matching options
            enableFuzzyMatching: options.enableFuzzyMatching !== false,
            countryCode: options.countryCode || '971', // Default to UAE
            maxSearchResults: options.maxSearchResults || 10,
            cacheTimeout: options.cacheTimeout || 300000, // 5 minutes
            enableCaching: options.enableCaching !== false,
            
            // Matching confidence levels
            exactMatchScore: 100,
            formatMatchScore: 90,
            partialMatchScore: 70,
            minMatchScore: options.minMatchScore || 80,
            
            ...options
        };

        // Cache for search results
        this.searchCache = new Map();
        this.logger = options.logger || console;
    }

    /**
     * Find contact by phone number with intelligent matching
     * @param {string} phoneNumber - Phone number to search
     * @param {Object} options - Search options
     * @returns {Promise<Object|null>} Found contact with match confidence
     */
    async findContactByPhone(phoneNumber, options = {}) {
        try {
            if (!phoneNumber) {
                throw new Error('Phone number is required');
            }

            this.logger.info(`[ContactMatcher] Searching for contact: ${phoneNumber}`);

            // Check cache first
            const cacheKey = this._getCacheKey(phoneNumber);
            if (this.config.enableCaching && this.searchCache.has(cacheKey)) {
                const cached = this.searchCache.get(cacheKey);
                if (Date.now() - cached.timestamp < this.config.cacheTimeout) {
                    this.logger.debug('[ContactMatcher] Returning cached result');
                    return cached.result;
                }
            }

            // Generate phone number variants
            const phoneVariants = this._generatePhoneVariants(phoneNumber);
            this.logger.debug(`[ContactMatcher] Generated ${phoneVariants.length} phone variants`);

            // Search with each variant
            const searchResults = [];
            for (const variant of phoneVariants) {
                const contacts = await this._searchContactsByPhoneVariant(variant.phone);
                
                if (contacts && contacts.length > 0) {
                    for (const contact of contacts) {
                        const matchResult = this._calculateMatchScore(phoneNumber, contact, variant);
                        if (matchResult.score >= this.config.minMatchScore) {
                            searchResults.push(matchResult);
                        }
                    }
                }
            }

            // Sort by match score and return best match
            searchResults.sort((a, b) => b.score - a.score);
            const bestMatch = searchResults.length > 0 ? searchResults[0] : null;

            // Cache the result
            if (this.config.enableCaching) {
                this.searchCache.set(cacheKey, {
                    result: bestMatch,
                    timestamp: Date.now()
                });
            }

            if (bestMatch) {
                this.logger.info(`[ContactMatcher] Contact found with ${bestMatch.score}% confidence: ${bestMatch.contact.ID}`);
                return bestMatch;
            } else {
                this.logger.info('[ContactMatcher] No matching contact found');
                return null;
            }

        } catch (error) {
            this.logger.error('[ContactMatcher] Search error:', error.message);
            throw error;
        }
    }

    /**
     * Find multiple contacts by phone number
     * @param {string} phoneNumber - Phone number to search
     * @param {Object} options - Search options
     * @returns {Promise<Array>} Array of contacts with match scores
     */
    async findMultipleContactsByPhone(phoneNumber, options = {}) {
        try {
            const maxResults = options.maxResults || this.config.maxSearchResults;
            
            // Generate phone number variants
            const phoneVariants = this._generatePhoneVariants(phoneNumber);
            const searchResults = [];

            // Search with each variant
            for (const variant of phoneVariants) {
                const contacts = await this._searchContactsByPhoneVariant(variant.phone);
                
                if (contacts && contacts.length > 0) {
                    for (const contact of contacts) {
                        const matchResult = this._calculateMatchScore(phoneNumber, contact, variant);
                        if (matchResult.score >= this.config.minMatchScore) {
                            searchResults.push(matchResult);
                        }
                    }
                }
            }

            // Remove duplicates and sort by score
            const uniqueResults = this._removeDuplicateContacts(searchResults);
            uniqueResults.sort((a, b) => b.score - a.score);

            return uniqueResults.slice(0, maxResults);

        } catch (error) {
            this.logger.error('[ContactMatcher] Multiple search error:', error.message);
            throw error;
        }
    }

    /**
     * Validate phone number format
     * @param {string} phoneNumber - Phone number to validate
     * @returns {Object} Validation result with normalized number
     */
    validatePhoneNumber(phoneNumber) {
        try {
            if (!phoneNumber) {
                return {
                    valid: false,
                    error: 'Phone number is required',
                    normalized: null
                };
            }

            // Clean the phone number
            const cleaned = this._cleanPhoneNumber(phoneNumber);
            
            if (cleaned.length < 7) {
                return {
                    valid: false,
                    error: 'Phone number too short',
                    normalized: null
                };
            }

            if (cleaned.length > 15) {
                return {
                    valid: false,
                    error: 'Phone number too long',
                    normalized: null
                };
            }

            // Normalize to international format
            const normalized = this._normalizePhoneNumber(cleaned);

            return {
                valid: true,
                normalized: normalized,
                original: phoneNumber,
                cleaned: cleaned
            };

        } catch (error) {
            return {
                valid: false,
                error: error.message,
                normalized: null
            };
        }
    }

    /**
     * Generate phone number variants for searching
     * @private
     */
    _generatePhoneVariants(phoneNumber) {
        const variants = [];
        const cleaned = this._cleanPhoneNumber(phoneNumber);
        
        // Priority levels: higher priority = more likely to match
        const addVariant = (phone, priority, format) => {
            if (phone && phone.length >= 7) {
                variants.push({
                    phone: phone,
                    priority: priority,
                    format: format,
                    original: phoneNumber
                });
            }
        };

        // Original number (highest priority)
        addVariant(phoneNumber, 100, 'original');
        addVariant(cleaned, 95, 'cleaned');

        // International format variations
        if (cleaned.startsWith('+')) {
            const withoutPlus = cleaned.substring(1);
            addVariant(withoutPlus, 90, 'without_plus');
            
            // Handle specific country codes
            if (withoutPlus.startsWith(this.config.countryCode)) {
                const localNumber = withoutPlus.substring(this.config.countryCode.length);
                addVariant(localNumber, 85, 'local');
                addVariant('0' + localNumber, 80, 'local_with_zero');
            }
        } else {
            // Add international prefix
            addVariant('+' + cleaned, 90, 'with_plus');
            
            // Handle numbers starting with 0 (local format)
            if (cleaned.startsWith('0')) {
                const withoutZero = cleaned.substring(1);
                addVariant(withoutZero, 85, 'without_zero');
                addVariant('+' + this.config.countryCode + withoutZero, 80, 'international');
                addVariant(this.config.countryCode + withoutZero, 75, 'country_code');
            } else {
                // Assume local number, add country code
                if (!cleaned.startsWith(this.config.countryCode)) {
                    addVariant('+' + this.config.countryCode + cleaned, 80, 'international');
                    addVariant(this.config.countryCode + cleaned, 75, 'country_code');
                    addVariant('0' + cleaned, 70, 'with_zero');
                }
            }
        }

        // Remove duplicates and sort by priority
        const uniqueVariants = [];
        const seen = new Set();
        
        for (const variant of variants) {
            if (!seen.has(variant.phone)) {
                seen.add(variant.phone);
                uniqueVariants.push(variant);
            }
        }

        uniqueVariants.sort((a, b) => b.priority - a.priority);
        
        this.logger.debug(`[ContactMatcher] Generated variants for ${phoneNumber}:`, 
            uniqueVariants.map(v => `${v.phone} (${v.format})`));

        return uniqueVariants;
    }

    /**
     * Search contacts by phone variant
     * @private
     */
    async _searchContactsByPhoneVariant(phoneNumber) {
        try {
            // Try exact phone match first
            let contacts = await this.client._searchContactsByPhone(phoneNumber);
            
            // If no exact match and fuzzy matching is enabled, try partial matches
            if ((!contacts || contacts.length === 0) && this.config.enableFuzzyMatching) {
                contacts = await this._searchContactsByPartialPhone(phoneNumber);
            }

            return contacts || [];

        } catch (error) {
            this.logger.warn(`[ContactMatcher] Search failed for ${phoneNumber}:`, error.message);
            return [];
        }
    }

    /**
     * Search contacts by partial phone number
     * @private
     */
    async _searchContactsByPartialPhone(phoneNumber) {
        try {
            // Get all contacts and filter by phone similarity
            // Note: This is a fallback approach and may be slow for large contact lists
            const response = await this.client._makeRequest('GET', '/crm.contact.list', {
                select: ['ID', 'NAME', 'LAST_NAME', 'PHONE', 'EMAIL', 'COMPANY_TITLE'],
                filter: {},
                start: 0
            });

            if (!response.result) {
                return [];
            }

            const contacts = response.result;
            const matchingContacts = [];

            for (const contact of contacts) {
                if (contact.PHONE && Array.isArray(contact.PHONE)) {
                    for (const phone of contact.PHONE) {
                        if (this._isPhoneSimilar(phoneNumber, phone.VALUE)) {
                            matchingContacts.push(contact);
                            break; // Don't add the same contact multiple times
                        }
                    }
                }
            }

            return matchingContacts;

        } catch (error) {
            this.logger.warn(`[ContactMatcher] Partial search failed for ${phoneNumber}:`, error.message);
            return [];
        }
    }

    /**
     * Calculate match score between search phone and contact
     * @private
     */
    _calculateMatchScore(searchPhone, contact, variant) {
        let maxScore = 0;
        let bestMatchPhone = null;
        let matchType = 'none';

        // Check all phone numbers in the contact
        if (contact.PHONE && Array.isArray(contact.PHONE)) {
            for (const phoneEntry of contact.PHONE) {
                const contactPhone = phoneEntry.VALUE;
                const score = this._comparePhoneNumbers(searchPhone, contactPhone, variant);
                
                if (score > maxScore) {
                    maxScore = score;
                    bestMatchPhone = contactPhone;
                    matchType = this._getMatchType(score);
                }
            }
        }

        // Single phone field (older API format)
        if (contact.PHONE && typeof contact.PHONE === 'string') {
            const score = this._comparePhoneNumbers(searchPhone, contact.PHONE, variant);
            if (score > maxScore) {
                maxScore = score;
                bestMatchPhone = contact.PHONE;
                matchType = this._getMatchType(score);
            }
        }

        return {
            contact: contact,
            score: maxScore,
            matchPhone: bestMatchPhone,
            searchPhone: searchPhone,
            variant: variant,
            matchType: matchType,
            confidence: this._getConfidenceLevel(maxScore)
        };
    }

    /**
     * Compare two phone numbers and return similarity score
     * @private
     */
    _comparePhoneNumbers(phone1, phone2, variant) {
        if (!phone1 || !phone2) return 0;

        const clean1 = this._cleanPhoneNumber(phone1);
        const clean2 = this._cleanPhoneNumber(phone2);

        // Exact match
        if (clean1 === clean2) {
            return this.config.exactMatchScore;
        }

        // Check if one is a substring of the other (accounting for country codes)
        if (clean1.includes(clean2) || clean2.includes(clean1)) {
            return this.config.formatMatchScore;
        }

        // Check suffix match (last 7+ digits)
        const suffix1 = clean1.slice(-7);
        const suffix2 = clean2.slice(-7);
        
        if (suffix1.length >= 7 && suffix1 === suffix2) {
            return this.config.partialMatchScore;
        }

        // Fuzzy matching for similar numbers
        if (this.config.enableFuzzyMatching) {
            const similarity = this._calculateStringSimilarity(clean1, clean2);
            return Math.round(similarity * this.config.partialMatchScore);
        }

        return 0;
    }

    /**
     * Check if two phone numbers are similar
     * @private
     */
    _isPhoneSimilar(phone1, phone2) {
        if (!phone1 || !phone2) return false;

        const clean1 = this._cleanPhoneNumber(phone1);
        const clean2 = this._cleanPhoneNumber(phone2);

        // Check if they share a common suffix of at least 7 digits
        const minLength = Math.min(clean1.length, clean2.length);
        if (minLength >= 7) {
            const suffix1 = clean1.slice(-7);
            const suffix2 = clean2.slice(-7);
            return suffix1 === suffix2;
        }

        return false;
    }

    /**
     * Calculate string similarity using Levenshtein distance
     * @private
     */
    _calculateStringSimilarity(str1, str2) {
        const matrix = [];
        const len1 = str1.length;
        const len2 = str2.length;

        if (len1 === 0) return len2 === 0 ? 1 : 0;
        if (len2 === 0) return 0;

        // Initialize matrix
        for (let i = 0; i <= len1; i++) {
            matrix[i] = [i];
        }
        for (let j = 0; j <= len2; j++) {
            matrix[0][j] = j;
        }

        // Fill matrix
        for (let i = 1; i <= len1; i++) {
            for (let j = 1; j <= len2; j++) {
                const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
                matrix[i][j] = Math.min(
                    matrix[i - 1][j] + 1,     // deletion
                    matrix[i][j - 1] + 1,     // insertion
                    matrix[i - 1][j - 1] + cost // substitution
                );
            }
        }

        const maxLength = Math.max(len1, len2);
        const distance = matrix[len1][len2];
        return (maxLength - distance) / maxLength;
    }

    /**
     * Remove duplicate contacts from search results
     * @private
     */
    _removeDuplicateContacts(results) {
        const uniqueResults = [];
        const seenIds = new Set();

        for (const result of results) {
            if (!seenIds.has(result.contact.ID)) {
                seenIds.add(result.contact.ID);
                uniqueResults.push(result);
            }
        }

        return uniqueResults;
    }

    /**
     * Clean phone number by removing all non-digit characters except +
     * @private
     */
    _cleanPhoneNumber(phoneNumber) {
        if (!phoneNumber) return '';
        return phoneNumber.replace(/[^\d+]/g, '');
    }

    /**
     * Normalize phone number to standard international format
     * @private
     */
    _normalizePhoneNumber(phoneNumber) {
        const cleaned = this._cleanPhoneNumber(phoneNumber);
        
        if (cleaned.startsWith('+')) {
            return cleaned;
        }
        
        if (cleaned.startsWith('00')) {
            return '+' + cleaned.substring(2);
        }
        
        if (cleaned.startsWith('0')) {
            return '+' + this.config.countryCode + cleaned.substring(1);
        }
        
        if (!cleaned.startsWith(this.config.countryCode)) {
            return '+' + this.config.countryCode + cleaned;
        }
        
        return '+' + cleaned;
    }

    /**
     * Get match type based on score
     * @private
     */
    _getMatchType(score) {
        if (score >= this.config.exactMatchScore) return 'exact';
        if (score >= this.config.formatMatchScore) return 'format';
        if (score >= this.config.partialMatchScore) return 'partial';
        return 'fuzzy';
    }

    /**
     * Get confidence level description
     * @private
     */
    _getConfidenceLevel(score) {
        if (score >= 95) return 'very_high';
        if (score >= 85) return 'high';
        if (score >= 75) return 'medium';
        if (score >= 65) return 'low';
        return 'very_low';
    }

    /**
     * Get cache key for phone number
     * @private
     */
    _getCacheKey(phoneNumber) {
        return 'contact_search_' + this._cleanPhoneNumber(phoneNumber);
    }

    /**
     * Clear search cache
     */
    clearCache() {
        this.searchCache.clear();
        this.logger.debug('[ContactMatcher] Search cache cleared');
    }

    /**
     * Get cache statistics
     */
    getCacheStats() {
        return {
            size: this.searchCache.size,
            maxSize: 1000, // Arbitrary limit
            hitRate: 0, // Could be implemented with counters
            enabled: this.config.enableCaching
        };
    }
}

module.exports = ContactMatcher;