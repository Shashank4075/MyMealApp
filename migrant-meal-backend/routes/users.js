const express = require('express');
const { body, validationResult } = require('express-validator');
const { User } = require('../models');
const { auth, requireOwnership } = require('../middleware/auth');
const { formatResponse, sanitizeUser } = require('../utils/helpers');
const { HTTP_STATUS, USER_TYPES } = require('../utils/constants');

// ADD THIS IMPORT FOR NOTIFICATION SERVICE
const notificationService = require('../routes/NotificationService');

const router = express.Router();

// Get user profile by ID
router.get('/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    // Find user by ID
    const user = await User.findByPk(userId);
    if (!user || !user.isActive) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'User not found')
      );
    }

    // Return sanitized user data
    res.json(
      formatResponse(true, 'User profile retrieved successfully', sanitizeUser(user))
    );

  } catch (error) {
    console.error('Get user profile error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error retrieving user profile')
    );
  }
});

// Update user profile
router.put('/:userId', auth, requireOwnership('userId'), [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  body('kitchen_name')
    .optional()
    .trim()
    .isLength({ max: 100 })
    .withMessage('Kitchen name cannot exceed 100 characters'),
  body('cuisine_type')
    .optional()
    .trim()
    .isLength({ max: 50 })
    .withMessage('Cuisine type cannot exceed 50 characters'),
  body('capacity')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Capacity must be between 1 and 100'),
  body('phone')
    .optional()
    .trim()
    .isLength({ max: 20 })
    .withMessage('Phone number cannot exceed 20 characters')
], async (req, res) => {
  try {
    const { userId } = req.params;

    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, errors.array())
      );
    }

    // Find user
    const user = await User.findByPk(userId);
    if (!user || !user.isActive) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'User not found')
      );
    }

    // Define allowed update fields
    const allowedUpdates = [
      'name', 'kitchen_name', 'cuisine_type', 'capacity', 
      'phone', 'address', 'profileImage'
    ];
    
    // Extract only allowed fields from request body
    const updates = {};
    allowedUpdates.forEach(field => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    // Validate provider-specific fields
    if (user.user_type === USER_TYPES.PROVIDER) {
      // Allow provider-specific fields
      if (updates.kitchen_name !== undefined || updates.cuisine_type !== undefined || updates.capacity !== undefined) {
        // These are valid for providers
      }
    } else {
      // Remove provider-specific fields for migrants
      delete updates.kitchen_name;
      delete updates.cuisine_type;
      delete updates.capacity;
    }

    // Update user
    await user.update(updates);

    // Return updated user data
    res.json(
      formatResponse(true, 'Profile updated successfully', sanitizeUser(user))
    );

  } catch (error) {
    console.error('Update user profile error:', error);
    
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
      formatResponse(false, 'Error updating profile')
    );
  }
});

// Get all providers (for browsing)
router.get('/', auth, async (req, res) => {
  try {
    const { page = 1, limit = 20, search } = req.query;
    const offset = (page - 1) * limit;

    // Build where clause
    const whereClause = {
      user_type: USER_TYPES.PROVIDER,
      isActive: true
    };

    // Add search functionality
    if (search) {
      const { Op } = require('sequelize');
      whereClause[Op.or] = [
        {
          name: {
            [Op.iLike]: `%${search}%`
          }
        },
        {
          kitchen_name: {
            [Op.iLike]: `%${search}%`
          }
        },
        {
          cuisine_type: {
            [Op.iLike]: `%${search}%`
          }
        }
      ];
    }

    // Find providers with pagination
    const { count, rows: providers } = await User.findAndCountAll({
      where: whereClause,
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [['createdAt', 'DESC']],
      attributes: { exclude: ['password', 'pushToken', 'deviceInfo'] }
    });

    // Calculate pagination metadata
    const totalPages = Math.ceil(count / limit);

    res.json(
      formatResponse(true, 'Providers retrieved successfully', {
        providers,
        pagination: {
          currentPage: parseInt(page),
          totalPages,
          totalItems: count,
          itemsPerPage: parseInt(limit),
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1
        }
      })
    );

  } catch (error) {
    console.error('Get providers error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error retrieving providers')
    );
  }
});

// Deactivate user account
router.delete('/:userId', auth, requireOwnership('userId'), async (req, res) => {
  try {
    const { userId } = req.params;

    // Find and deactivate user
    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'User not found')
      );
    }

    // Soft delete by setting isActive to false
    await user.update({ isActive: false });

    res.json(
      formatResponse(true, 'Account deactivated successfully')
    );

  } catch (error) {
    console.error('Deactivate user error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error deactivating account')
    );
  }
});

// ====== NOTIFICATION ROUTES ======

// Store push token for a user
router.post('/:userId/push-token', auth, requireOwnership('userId'), [
  body('pushToken')
    .notEmpty()
    .withMessage('Push token is required')
    .custom((value) => {
      if (value === 'SIMULATOR') {
        throw new Error('Simulator push tokens are not allowed');
      }
      return true;
    }),
  body('platform')
    .isIn(['ios', 'android', 'web'])
    .withMessage('Platform must be ios, android, or web')
], async (req, res) => {
  try {
    const { userId } = req.params;
    const { pushToken, platform, deviceInfo } = req.body;
    
    console.log(`📱 Updating push token for user ${userId}:`, { 
      pushToken: pushToken?.substring(0, 20) + '...', 
      platform 
    });

    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, errors.array())
      );
    }
    
    // Find user
    const user = await User.findByPk(userId);
    if (!user || !user.isActive) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'User not found')
      );
    }
    
    // Update user with push token
    await user.update({
      pushToken, 
      platform, 
      deviceInfo: deviceInfo ? JSON.stringify(deviceInfo) : null,
      updatedAt: new Date()
    });
    
    console.log(`✅ Push token updated successfully for user ${userId}`);
    
    res.json(formatResponse(
      true, 
      'Push token updated successfully',
      { userId, platform }
    ));
  } catch (error) {
    console.error('❌ Error updating push token:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Failed to update push token')
    );
  }
});

// Remove push token (when user logs out)
router.delete('/:userId/push-token', auth, requireOwnership('userId'), async (req, res) => {
  try {
    const { userId } = req.params;
    
    console.log(`🗑️ Removing push token for user ${userId}`);
    
    // Find user
    const user = await User.findByPk(userId);
    if (!user || !user.isActive) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'User not found')
      );
    }
    
    await user.update({
      pushToken: null,
      platform: null,
      deviceInfo: null,
      updatedAt: new Date()
    });
    
    console.log(`✅ Push token removed successfully for user ${userId}`);
    
    res.json(formatResponse(true, 'Push token removed successfully'));
  } catch (error) {
    console.error('❌ Error removing push token:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Failed to remove push token')
    );
  }
});

// Update notification preferences
router.put('/:userId/notification-preferences', auth, requireOwnership('userId'), [
  body('preferences')
    .isObject()
    .withMessage('Preferences must be an object')
    .custom((value) => {
      const allowedKeys = ['newMeals', 'messages', 'bookingUpdates', 'marketing'];
      const providedKeys = Object.keys(value);
      const invalidKeys = providedKeys.filter(key => !allowedKeys.includes(key));
      
      if (invalidKeys.length > 0) {
        throw new Error(`Invalid preference keys: ${invalidKeys.join(', ')}`);
      }
      
      // Check if all values are boolean
      for (const [key, val] of Object.entries(value)) {
        if (typeof val !== 'boolean') {
          throw new Error(`Preference ${key} must be a boolean`);
        }
      }
      
      return true;
    })
], async (req, res) => {
  try {
    const { userId } = req.params;
    const { preferences } = req.body;
    
    console.log(`⚙️ Updating notification preferences for user ${userId}:`, preferences);

    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, errors.array())
      );
    }
    
    // Find user
    const user = await User.findByPk(userId);
    if (!user || !user.isActive) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'User not found')
      );
    }
    
    await user.update({
      notificationPreferences: JSON.stringify(preferences),
      updatedAt: new Date()
    });
    
    console.log(`✅ Notification preferences updated for user ${userId}`);
    
    res.json(formatResponse(
      true, 
      'Notification preferences updated successfully',
      { preferences }
    ));
  } catch (error) {
    console.error('❌ Error updating notification preferences:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Failed to update notification preferences')
    );
  }
});

// Get notification preferences
router.get('/:userId/notification-preferences', auth, requireOwnership('userId'), async (req, res) => {
  try {
    const { userId } = req.params;
    
    const user = await User.findByPk(userId, {
      attributes: ['notificationPreferences']
    });
    
    if (!user || !user.isActive) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'User not found')
      );
    }
    
    // Default preferences if none set
    const defaultPreferences = {
      newMeals: true,
      messages: true,
      bookingUpdates: true,
      marketing: false
    };
    
    const preferences = user.notificationPreferences ? 
      JSON.parse(user.notificationPreferences) : 
      defaultPreferences;
    
    res.json(formatResponse(
      true, 
      'Notification preferences retrieved successfully', 
      { preferences }
    ));
  } catch (error) {
    console.error('❌ Error getting notification preferences:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Failed to get notification preferences')
    );
  }
});

// ====== TEST NOTIFICATION ROUTES ======

// Send test notification to a user
router.post('/:userId/send-test-notification', auth, requireOwnership('userId'), async (req, res) => {
  try {
    const { userId } = req.params;
    const { title = 'Test Notification 📱', body = 'This is a test notification from your app!' } = req.body;
    
    console.log(`📧 Sending test notification to user ${userId}`);
    
    const result = await notificationService.sendToUser(
      userId, 
      title, 
      body, 
      { type: 'test', timestamp: new Date().toISOString() }
    );
    
    if (result.success) {
      res.json(formatResponse(true, 'Test notification sent successfully', result));
    } else {
      res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, result.message || 'Failed to send notification')
      );
    }
  } catch (error) {
    console.error('❌ Error sending test notification:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Failed to send test notification')
    );
  }
});

// Send notification to all migrants (admin/testing function)
router.post('/broadcast-notification', auth, async (req, res) => {
  try {
    const { title, body, data = {} } = req.body;
    
    if (!title || !body) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Title and body are required')
      );
    }
    
    console.log('📢 Broadcasting notification to all migrants');
    
    // Find all migrants
    const migrants = await User.findAll({
      where: { user_type: 'migrant' },
      attributes: ['id']
    });
    
    const userIds = migrants.map(user => user.id);
    
    const result = await notificationService.sendToMultipleUsers(userIds, title, body, data);
    
    if (result.success) {
      res.json(formatResponse(true, 'Broadcast notification sent successfully', result));
    } else {
      res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, result.message || 'Failed to send broadcast notification')
      );
    }
  } catch (error) {
    console.error('❌ Error sending broadcast notification:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Failed to send broadcast notification')
    );
  }
});

module.exports = router;