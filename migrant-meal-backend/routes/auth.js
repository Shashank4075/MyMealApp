const express = require('express');
const { body, validationResult } = require('express-validator');
const { User } = require('../models');
const { generateToken, formatResponse, sanitizeUser } = require('../utils/helpers');
const { HTTP_STATUS, USER_TYPES } = require('../utils/constants');

const router = express.Router();

// Signup endpoint
router.post('/signup', [
  body('name')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please enter a valid email address'),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long'),
  body('user_type')
    .isIn([USER_TYPES.MIGRANT, USER_TYPES.PROVIDER])
    .withMessage('User type must be either migrant or provider')
], async (req, res) => {
  try {
    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, errors.array())
      );
    }

    const { name, email, password, user_type } = req.body;

    // Check if user already exists
    const existingUser = await User.findByEmail(email);
    if (existingUser) {
      return res.status(HTTP_STATUS.CONFLICT).json(
        formatResponse(false, 'User already exists with this email address')
      );
    }

    // Create new user
    const userData = {
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password,
      user_type
    };

    const user = await User.create(userData);

    // Generate JWT token
    const token = generateToken(user.id);

    // Prepare response data (matching frontend expectations)
    const responseData = {
      id: user.id,
      user_id: user.id, // For frontend compatibility
      name: user.name,
      email: user.email,
      user_type: user.user_type,
      token
    };

    res.status(HTTP_STATUS.CREATED).json(
      formatResponse(true, 'Account created successfully', responseData)
    );

  } catch (error) {
    console.error('Signup error:', error);
    
    // Handle unique constraint errors
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(HTTP_STATUS.CONFLICT).json(
        formatResponse(false, 'Email address already in use')
      );
    }

    // Handle validation errors
    if (error.name === 'SequelizeValidationError') {
      const validationErrors = error.errors.map(err => ({
        field: err.path,
        message: err.message
      }));
      
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, validationErrors)
      );
    }

    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error creating account. Please try again.')
    );
  }
});

// Login endpoint
router.post('/login', [
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please enter a valid email address'),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
], async (req, res) => {
  try {
    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, errors.array())
      );
    }

    const { email, password } = req.body;

    // Find user by email
    const user = await User.findByEmail(email);
    if (!user || !user.isActive) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'Invalid email or password')
      );
    }

    // Verify password
    const isValidPassword = await user.validatePassword(password);
    if (!isValidPassword) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'Invalid email or password')
      );
    }

    // Generate JWT token
    const token = generateToken(user.id);

    // Prepare response data (matching frontend expectations)
    const responseData = {
      user_id: user.id,
      user_type: user.user_type,
      name: user.name,
      email: user.email,
      token
    };

    res.json(
      formatResponse(true, 'Login successful', responseData)
    );

  } catch (error) {
    console.error('Login error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Login failed. Please try again.')
    );
  }
});

// Verify token endpoint (optional - for debugging)
router.get('/verify', async (req, res) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'No token provided')
      );
    }

    const jwt = require('jsonwebtoken');
    const { JWT } = require('../utils/constants');
    
    const decoded = jwt.verify(token, JWT.SECRET);
    const user = await User.findActiveById(decoded.userId);
    
    if (!user) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(
        formatResponse(false, 'Invalid token')
      );
    }

    res.json(
      formatResponse(true, 'Token is valid', sanitizeUser(user))
    );

  } catch (error) {
    console.error('Token verification error:', error);
    res.status(HTTP_STATUS.UNAUTHORIZED).json(
      formatResponse(false, 'Invalid token')
    );
  }
});

module.exports = router;