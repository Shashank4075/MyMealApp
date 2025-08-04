const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { JWT, VALIDATION_RULES } = require('./constants');

/**
 * Generate JWT token for user
 * @param {string} userId - User ID
 * @returns {string} JWT token
 */
const generateToken = (userId) => {
  return jwt.sign(
    { userId },
    JWT.SECRET,
    { expiresIn: JWT.EXPIRES_IN }
  );
};

/**
 * Hash password using bcrypt
 * @param {string} password - Plain text password
 * @returns {Promise<string>} Hashed password
 */
const hashPassword = async (password) => {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
};

/**
 * Compare password with hash
 * @param {string} password - Plain text password
 * @param {string} hash - Hashed password
 * @returns {Promise<boolean>} Match result
 */
const comparePassword = async (password, hash) => {
  return bcrypt.compare(password, hash);
};

/**
 * Format API response
 * @param {boolean} success - Success status
 * @param {string} message - Response message
 * @param {object} data - Response data
 * @param {array} errors - Error array
 * @returns {object} Formatted response
 */
const formatResponse = (success, message, data = null, errors = null) => {
  const response = { success, message };
  if (data !== null) response.data = data;
  if (errors !== null) response.errors = errors;
  return response;
};

/**
 * Remove sensitive data from user object
 * @param {object} user - User object
 * @returns {object} Sanitized user object
 */
const sanitizeUser = (user) => {
  if (!user) return null;
  
  const userObj = user.toJSON ? user.toJSON() : user;
  delete userObj.password;
  return userObj;
};

/**
 * Validate email format
 * @param {string} email - Email to validate
 * @returns {boolean} Validation result
 */
const validateEmail = (email) => {
  return VALIDATION_RULES.EMAIL_REGEX.test(email);
};

/**
 * Parse ingredients string to array
 * @param {string} ingredientsString - Comma-separated ingredients
 * @returns {array} Array of ingredients
 */
const parseIngredients = (ingredientsString) => {
  if (!ingredientsString) return [];
  return ingredientsString
    .split(',')
    .map(ingredient => ingredient.trim())
    .filter(ingredient => ingredient.length > 0);
};

/**
 * Format ingredients array to string
 * @param {array} ingredientsArray - Array of ingredients
 * @returns {string} Comma-separated ingredients
 */
const formatIngredients = (ingredientsArray) => {
  if (!ingredientsArray || ingredientsArray.length === 0) return '';
  return ingredientsArray.join(', ');
};

/**
 * Generate pagination metadata
 * @param {number} page - Current page
 * @param {number} limit - Items per page
 * @param {number} total - Total items
 * @returns {object} Pagination metadata
 */
const getPaginationMeta = (page, limit, total) => {
  const totalPages = Math.ceil(total / limit);
  return {
    currentPage: parseInt(page),
    totalPages,
    totalItems: total,
    itemsPerPage: parseInt(limit),
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1
  };
};

/**
 * Format date to readable string
 * @param {Date} date - Date object
 * @returns {string} Formatted date string
 */
const formatDate = (date) => {
  if (!date) return null;
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

/**
 * Get time ago string
 * @param {Date} date - Date object
 * @returns {string} Time ago string
 */
const getTimeAgo = (date) => {
  if (!date) return '';
  
  const now = new Date();
  const diffInSeconds = Math.floor((now - new Date(date)) / 1000);
  
  if (diffInSeconds < 60) return 'Just now';
  if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)} minutes ago`;
  if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)} hours ago`;
  return `${Math.floor(diffInSeconds / 86400)} days ago`;
};

/**
 * Capitalize first letter of string
 * @param {string} str - String to capitalize
 * @returns {string} Capitalized string
 */
const capitalizeFirst = (str) => {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
};

/**
 * Generate random string
 * @param {number} length - Length of string
 * @returns {string} Random string
 */
const generateRandomString = (length = 10) => {
  return Math.random().toString(36).substring(2, length + 2);
};

module.exports = {
  generateToken,
  hashPassword,
  comparePassword,
  formatResponse,
  sanitizeUser,
  validateEmail,
  parseIngredients,
  formatIngredients,
  getPaginationMeta,
  formatDate,
  getTimeAgo,
  capitalizeFirst,
  generateRandomString
};