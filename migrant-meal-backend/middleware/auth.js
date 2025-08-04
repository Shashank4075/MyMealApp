const jwt = require('jsonwebtoken');
const { User } = require('../models');
const { formatResponse } = require('../utils/helpers');
const { HTTP_STATUS, USER_TYPES, JWT } = require('../utils/constants');

/**
 * Authentication middleware
 * Verifies JWT token and adds user to request object
 */
const auth = async (req, res, next) => {
  try {
    // Get token from header
    const authHeader = req.header('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'Access denied. No token provided.')
      );
    }

    const token = authHeader.replace('Bearer ', '');

    // Verify token
    const decoded = jwt.verify(token, JWT.SECRET);
    
    // Find user
    const user = await User.findByPk(decoded.userId);
    if (!user || !user.isActive) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'Invalid token or user not found.')
      );
    }

    // Add user to request object
    req.user = user;
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    
    if (error.name === 'JsonWebTokenError') {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'Invalid token.')
      );
    }
    
    if (error.name === 'TokenExpiredError') {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'Token expired.')
      );
    }

    return res.status(HTTP_STATUS.UNAUTHORIZED).json(
      formatResponse(false, 'Authentication failed.')
    );
  }
};

/**
 * Role-based authorization middleware
 * @param {Array} roles - Array of allowed user types
 * @returns {Function} Middleware function
 */
const requireRole = (roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'Authentication required.')
      );
    }

    if (!roles.includes(req.user.user_type)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(
        formatResponse(false, 'Access denied. Insufficient permissions.')
      );
    }
    
    next();
  };
};

/**
 * Provider-only middleware
 */
const requireProvider = requireRole([USER_TYPES.PROVIDER]);

/**
 * Migrant-only middleware
 */
const requireMigrant = requireRole([USER_TYPES.MIGRANT]);

/**
 * Optional authentication middleware
 * Adds user to request if token is provided, but doesn't require it
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.header('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(); // Continue without user
    }

    const token = authHeader.replace('Bearer ', '');
    const decoded = jwt.verify(token, JWT.SECRET);
    const user = await User.findByPk(decoded.userId);
    
    if (user && user.isActive) {
      req.user = user;
    }
    
    next();
  } catch (error) {
    // If token is invalid, continue without user
    next();
  }
};

/**
 * Check if user owns resource
 * @param {string} userIdParam - Parameter name for user ID
 * @returns {Function} Middleware function
 */
const requireOwnership = (userIdParam = 'userId') => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'Authentication required.')
      );
    }

    const resourceUserId = req.params[userIdParam];
    if (req.user.id.toString() !== resourceUserId) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(
        formatResponse(false, 'Access denied. You can only access your own resources.')
      );
    }

    next();
  };
};

module.exports = {
  auth,
  requireRole,
  requireProvider,
  requireMigrant,
  optionalAuth,
  requireOwnership
};