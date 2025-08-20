/**
 * Authentication Routes
 * Handles user registration, login, token refresh, and user management
 */

const express = require('express');
const { body, validationResult } = require('express-validator');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const db = require('../models');
const { User } = db;
const config = require('../config/orchestrator');

const router = express.Router();

/**
 * Validation middleware for registration
 */
const validateRegistration = [
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Valid email is required'),
  body('username')
    .isLength({ min: 3, max: 100 })
    .isAlphanumeric()
    .withMessage('Username must be 3-100 alphanumeric characters'),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters'),
  body('firstName')
    .isLength({ min: 1, max: 100 })
    .trim()
    .withMessage('First name is required (1-100 characters)'),
  body('lastName')
    .isLength({ min: 1, max: 100 })
    .trim()
    .withMessage('Last name is required (1-100 characters)'),
  body('role')
    .optional()
    .isIn(['admin', 'agent', 'viewer'])
    .withMessage('Role must be admin, agent, or viewer')
];

/**
 * Validation middleware for login
 */
const validateLogin = [
  body('login')
    .notEmpty()
    .withMessage('Email or username is required'),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
];

/**
 * Validation middleware for refresh token
 */
const validateRefreshToken = [
  body('refreshToken')
    .notEmpty()
    .withMessage('Refresh token is required')
];

/**
 * Generate JWT tokens
 */
function generateTokens(user) {
  const payload = {
    userId: user.id,
    email: user.email,
    username: user.username,
    role: user.role
  };

  const accessToken = jwt.sign(payload, config.security.jwtSecret, {
    expiresIn: '15m' // Short-lived access token
  });

  const refreshToken = jwt.sign(
    { userId: user.id, tokenId: crypto.randomUUID() },
    config.security.jwtSecret,
    { expiresIn: '7d' } // Longer-lived refresh token
  );

  return { accessToken, refreshToken };
}

/**
 * Handle validation errors
 */
function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: errors.array()
    });
  }
  next();
}

/**
 * POST /api/auth/register
 * Register a new user
 */
router.post('/register', validateRegistration, handleValidationErrors, async (req, res) => {
  try {
    const { email, username, password, firstName, lastName, role = 'agent' } = req.body;

    // Check if email already exists
    const existingEmail = await User.findByEmail(email);
    if (existingEmail) {
      return res.status(409).json({
        error: 'Email already registered',
        code: 'EMAIL_EXISTS'
      });
    }

    // Check if username already exists
    const existingUsername = await User.findByUsername(username);
    if (existingUsername) {
      return res.status(409).json({
        error: 'Username already taken',
        code: 'USERNAME_EXISTS'
      });
    }

    // Create new user
    const user = await User.create({
      email: email.toLowerCase(),
      username: username.toLowerCase(),
      password,
      firstName,
      lastName,
      role,
      isActive: true
    });

    // Generate tokens
    const { accessToken, refreshToken } = generateTokens(user);

    // Save refresh token
    const refreshTokenExpiry = new Date();
    refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7);
    await user.setRefreshToken(refreshToken, refreshTokenExpiry);

    req.logger.info('User registered successfully', {
      userId: user.id,
      email: user.email,
      username: user.username,
      role: user.role
    });

    res.status(201).json({
      message: 'User registered successfully',
      user: user.toJSON(),
      tokens: {
        accessToken,
        refreshToken,
        tokenType: 'Bearer',
        expiresIn: 900 // 15 minutes
      }
    });

  } catch (error) {
    req.logger.error('Registration error:', error);
    res.status(500).json({
      error: 'Registration failed',
      code: 'REGISTRATION_ERROR'
    });
  }
});

/**
 * POST /api/auth/login
 * User login
 */
router.post('/login', validateLogin, handleValidationErrors, async (req, res) => {
  try {
    const { login, password } = req.body;

    // Find user by email or username
    let user = await User.findByEmail(login);
    if (!user) {
      user = await User.findByUsername(login);
    }

    if (!user || !user.isActive) {
      return res.status(401).json({
        error: 'Invalid credentials',
        code: 'INVALID_CREDENTIALS'
      });
    }

    // Validate password
    const isValidPassword = await user.validatePassword(password);
    if (!isValidPassword) {
      return res.status(401).json({
        error: 'Invalid credentials',
        code: 'INVALID_CREDENTIALS'
      });
    }

    // Generate tokens
    const { accessToken, refreshToken } = generateTokens(user);

    // Save refresh token and update last login
    const refreshTokenExpiry = new Date();
    refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7);
    await user.setRefreshToken(refreshToken, refreshTokenExpiry);
    await user.updateLastLogin();

    req.logger.info('User logged in successfully', {
      userId: user.id,
      email: user.email,
      username: user.username
    });

    res.json({
      message: 'Login successful',
      user: user.toJSON(),
      tokens: {
        accessToken,
        refreshToken,
        tokenType: 'Bearer',
        expiresIn: 900 // 15 minutes
      }
    });

  } catch (error) {
    req.logger.error('Login error:', error);
    res.status(500).json({
      error: 'Login failed',
      code: 'LOGIN_ERROR'
    });
  }
});

/**
 * POST /api/auth/refresh
 * Refresh access token
 */
router.post('/refresh', validateRefreshToken, handleValidationErrors, async (req, res) => {
  try {
    const { refreshToken } = req.body;

    // Find user by refresh token
    const user = await User.findByRefreshToken(refreshToken);
    if (!user) {
      return res.status(403).json({
        error: 'Invalid or expired refresh token',
        code: 'INVALID_REFRESH_TOKEN'
      });
    }

    // Generate new tokens
    const { accessToken, refreshToken: newRefreshToken } = generateTokens(user);

    // Update refresh token in database
    const refreshTokenExpiry = new Date();
    refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7);
    await user.setRefreshToken(newRefreshToken, refreshTokenExpiry);

    req.logger.info('Token refreshed successfully', {
      userId: user.id,
      email: user.email
    });

    res.json({
      message: 'Token refreshed successfully',
      tokens: {
        accessToken,
        refreshToken: newRefreshToken,
        tokenType: 'Bearer',
        expiresIn: 900 // 15 minutes
      }
    });

  } catch (error) {
    req.logger.error('Token refresh error:', error);
    res.status(500).json({
      error: 'Token refresh failed',
      code: 'REFRESH_ERROR'
    });
  }
});

/**
 * POST /api/auth/logout
 * User logout (invalidate refresh token)
 */
router.post('/logout', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token) {
      // Decode token to get user ID
      const decoded = jwt.decode(token);
      if (decoded && decoded.userId) {
        const user = await User.findByPk(decoded.userId);
        if (user) {
          await user.clearRefreshToken();
          req.logger.info('User logged out successfully', {
            userId: user.id,
            email: user.email
          });
        }
      }
    }

    res.json({
      message: 'Logout successful'
    });

  } catch (error) {
    req.logger.error('Logout error:', error);
    res.status(500).json({
      error: 'Logout failed',
      code: 'LOGOUT_ERROR'
    });
  }
});

/**
 * GET /api/auth/me
 * Get current user information (requires authentication)
 */
router.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      return res.status(401).json({
        error: 'Access token required',
        code: 'TOKEN_REQUIRED'
      });
    }

    // Verify token
    const decoded = jwt.verify(token, config.security.jwtSecret);
    const user = await User.findByPk(decoded.userId);

    if (!user || !user.isActive) {
      return res.status(404).json({
        error: 'User not found',
        code: 'USER_NOT_FOUND'
      });
    }

    res.json({
      user: user.toJSON()
    });

  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(403).json({
        error: 'Invalid token',
        code: 'TOKEN_INVALID'
      });
    }

    req.logger.error('Get user info error:', error);
    res.status(500).json({
      error: 'Failed to get user information',
      code: 'USER_INFO_ERROR'
    });
  }
});

/**
 * GET /api/auth/users
 * Get all users (admin only)
 */
router.get('/users', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      return res.status(401).json({
        error: 'Access token required',
        code: 'TOKEN_REQUIRED'
      });
    }

    // Verify token and check admin role
    const decoded = jwt.verify(token, config.security.jwtSecret);
    const currentUser = await User.findByPk(decoded.userId);

    if (!currentUser || !currentUser.hasPermission('admin')) {
      return res.status(403).json({
        error: 'Admin access required',
        code: 'INSUFFICIENT_PERMISSIONS'
      });
    }

    // Get all users
    const { page = 1, limit = 20, role, active } = req.query;
    const offset = (page - 1) * limit;

    const whereClause = {};
    if (role) whereClause.role = role;
    if (active !== undefined) whereClause.isActive = active === 'true';

    const { count, rows: users } = await User.findAndCountAll({
      where: whereClause,
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [['createdAt', 'DESC']]
    });

    res.json({
      users: users.map(user => user.toJSON()),
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(count / limit),
        totalUsers: count,
        limit: parseInt(limit)
      }
    });

  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(403).json({
        error: 'Invalid token',
        code: 'TOKEN_INVALID'
      });
    }

    req.logger.error('Get users error:', error);
    res.status(500).json({
      error: 'Failed to get users',
      code: 'GET_USERS_ERROR'
    });
  }
});

module.exports = router;