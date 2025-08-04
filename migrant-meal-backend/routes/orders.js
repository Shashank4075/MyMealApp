const express = require('express');
const { body, validationResult } = require('express-validator');
const { Order, Meal, User } = require('../models');
const { auth, requireMigrant, requireProvider } = require('../middleware/auth');
const { formatResponse, getPaginationMeta } = require('../utils/helpers');
const { HTTP_STATUS, ORDER_STATUS, PAGINATION } = require('../utils/constants');

// ADD THIS IMPORT
const notificationService = require('../routes/NotificationService');

const router = express.Router();

// Create new order (migrants only)
router.post('/', auth, requireMigrant, [
  body('meal_id')
    .notEmpty()
    .isUUID()
    .withMessage('Valid meal ID is required'),
  body('quantity')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Quantity must be at least 1'),
  body('special_instructions')
    .optional()
    .isLength({ max: 200 })
    .withMessage('Special instructions cannot exceed 200 characters')
], async (req, res) => {
  try {
    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, errors.array())
      );
    }

    const { meal_id, quantity = 1, special_instructions } = req.body;
    const migrant_id = req.query.migrant_id || req.user.id;

    // Verify migrant_id matches authenticated user
    if (migrant_id !== req.user.id) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(
        formatResponse(false, 'Access denied')
      );
    }

    // Find and validate meal
    const meal = await Meal.findByPk(meal_id, {
      include: [
        {
          model: User,
          as: 'provider',
          attributes: ['id', 'name', 'kitchen_name']
        }
      ]
    });

    if (!meal) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'Meal not found')
      );
    }

    if (meal.availability !== 'Available') {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Meal is not available for ordering')
      );
    }

    // Prevent providers from ordering their own meals
    if (meal.provider_id === req.user.id) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'You cannot order your own meals')
      );
    }

    // Calculate total amount if meal has price
    const total_amount = meal.price ? (meal.price * quantity) : null;

    // Create order
    const orderData = {
      meal_id,
      migrant_id: req.user.id,
      provider_id: meal.provider_id,
      quantity,
      total_amount,
      special_instructions,
      status: ORDER_STATUS.REQUESTED
    };

    const order = await Order.create(orderData);

    // Increment meal order count (if this method exists in your Meal model)
    if (typeof meal.incrementOrderCount === 'function') {
      await meal.incrementOrderCount();
    }

    // Fetch order with related data
    const createdOrder = await Order.findByPk(order.id, {
      include: [
        {
          model: User,
          as: 'migrant',
          attributes: ['id', 'name', 'phone']
        },
        {
          model: User,
          as: 'provider',
          attributes: ['id', 'name', 'kitchen_name', 'phone']
        },
        {
          model: Meal,
          as: 'meal',
          attributes: ['id', 'name', 'image_url', 'price', 'description']
        }
      ]
    });

    // 🔔 SEND NOTIFICATION TO PROVIDER ABOUT NEW BOOKING
    console.log('📧 Triggering new booking notification...');
    const bookingData = {
      id: order.id,
      mealId: meal.id,
      mealName: meal.name
    };
    
    notificationService.notifyNewBooking(bookingData, meal.provider_id)
      .then(result => {
        console.log('✅ New booking notification result:', result);
      })
      .catch(error => {
        console.error('❌ Failed to send booking notification:', error);
      });

    res.status(HTTP_STATUS.CREATED).json(
      formatResponse(true, 'Order placed successfully', createdOrder)
    );

  } catch (error) {
    console.error('Create order error:', error);
    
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
      formatResponse(false, 'Error creating order')
    );
  }
});

// Get migrant's orders
router.get('/migrant/:migrantId', auth, async (req, res) => {
  try {
    const { migrantId } = req.params;
    
    // Users can only access their own orders
    if (req.user.id !== migrantId) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(
        formatResponse(false, 'Access denied')
      );
    }

    const {
      page = PAGINATION.DEFAULT_PAGE,
      limit = PAGINATION.DEFAULT_LIMIT,
      status
    } = req.query;

    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(PAGINATION.MAX_LIMIT, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    // Build where clause
    const whereClause = { migrant_id: migrantId };
    if (status) {
      whereClause.status = status;
    }

    // Find orders with related data
    const { count, rows: orders } = await Order.findAndCountAll({
      where: whereClause,
      include: [
        {
          model: User,
          as: 'provider',
          attributes: ['id', 'name', 'kitchen_name', 'phone']
        },
        {
          model: Meal,
          as: 'meal',
          attributes: ['id', 'name', 'image_url', 'price']
        }
      ],
      limit: limitNum,
      offset: offset,
      order: [['createdAt', 'DESC']],
      distinct: true
    });

    // Format orders for frontend compatibility
    const formattedOrders = orders.map(order => ({
      id: order.id,
      meal_id: order.meal_id,
      meal_name: order.meal?.name || 'Unknown Meal',
      provider_id: order.provider_id,
      provider_name: order.provider?.name || 'Unknown Provider',
      status: order.status,
      pickup_details: order.pickup_details,
      request_date: order.request_date,
      quantity: order.quantity,
      total_amount: order.total_amount,
      special_instructions: order.special_instructions,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt
    }));

    const paginationMeta = getPaginationMeta(pageNum, limitNum, count);

    res.json(
      formatResponse(true, 'Orders retrieved successfully', {
        orders: formattedOrders,
        pagination: paginationMeta
      })
    );

  } catch (error) {
    console.error('Get migrant orders error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error retrieving orders')
    );
  }
});

// Get provider's orders
router.get('/provider/:providerId', auth, requireProvider, async (req, res) => {
  try {
    const { providerId } = req.params;
    
    // Providers can only access their own orders
    if (req.user.id !== providerId) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(
        formatResponse(false, 'Access denied')
      );
    }

    const {
      page = PAGINATION.DEFAULT_PAGE,
      limit = PAGINATION.DEFAULT_LIMIT,
      status
    } = req.query;

    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(PAGINATION.MAX_LIMIT, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    // Build where clause
    const whereClause = { provider_id: providerId };
    if (status) {
      whereClause.status = status;
    }

    // Find orders with related data
    const { count, rows: orders } = await Order.findAndCountAll({
      where: whereClause,
      include: [
        {
          model: User,
          as: 'migrant',
          attributes: ['id', 'name', 'phone']
        },
        {
          model: Meal,
          as: 'meal',
          attributes: ['id', 'name', 'image_url', 'price']
        }
      ],
      limit: limitNum,
      offset: offset,
      order: [['createdAt', 'DESC']],
      distinct: true
    });

    // Format orders for frontend compatibility
    const formattedOrders = orders.map(order => ({
      id: order.id,
      meal_id: order.meal_id,
      meal_name: order.meal?.name || 'Unknown Meal',
      migrant_id: order.migrant_id,
      migrant_name: order.migrant?.name || 'Unknown User',
      status: order.status,
      pickup_details: order.pickup_details,
      request_date: order.request_date,
      quantity: order.quantity,
      total_amount: order.total_amount,
      special_instructions: order.special_instructions,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt
    }));

    const paginationMeta = getPaginationMeta(pageNum, limitNum, count);

    res.json(
      formatResponse(true, 'Orders retrieved successfully', {
        orders: formattedOrders,
        pagination: paginationMeta
      })
    );

  } catch (error) {
    console.error('Get provider orders error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error retrieving orders')
    );
  }
});

// Update order status (providers only)
router.put('/:orderId', auth, requireProvider, [
  body('status')
    .optional()
    .isIn([ORDER_STATUS.ACCEPTED, ORDER_STATUS.COMPLETED, ORDER_STATUS.DECLINED])
    .withMessage('Invalid status'),
  body('pickup_details')
    .optional()
    .isLength({ max: 500 })
    .withMessage('Pickup details cannot exceed 500 characters')
], async (req, res) => {
  try {
    const { orderId } = req.params;
    const { provider_id } = req.query;

    // Validate provider_id matches authenticated user
    if (provider_id && provider_id !== req.user.id) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(
        formatResponse(false, 'Access denied')
      );
    }

    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, errors.array())
      );
    }

    // Find order and verify ownership
    const order = await Order.findOne({
      where: {
        id: orderId,
        provider_id: req.user.id
      },
      include: [
        {
          model: User,
          as: 'migrant',
          attributes: ['id', 'name', 'phone']
        },
        {
          model: Meal,
          as: 'meal',
          attributes: ['id', 'name', 'image_url', 'price']
        }
      ]
    });

    if (!order) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'Order not found or access denied')
      );
    }

    // Prepare updates
    const updates = {};
    if (req.body.status) {
      updates.status = req.body.status;
    }
    if (req.body.pickup_details !== undefined) {
      updates.pickup_details = req.body.pickup_details;
    }

    // Update order
    await order.update(updates);

    // 🔔 SEND NOTIFICATION TO MIGRANT ABOUT ORDER STATUS CHANGE
    if (req.body.status) {
      console.log('📧 Triggering order status change notification...');
      notificationService.notifyOrderStatusChange(orderId, req.body.status, order.migrant_id)
        .then(result => {
          console.log('✅ Order status notification result:', result);
        })
        .catch(error => {
          console.error('❌ Failed to send order status notification:', error);
        });
    }

    // Format response
    const formattedOrder = {
      id: order.id,
      meal_name: order.meal?.name || 'Unknown Meal',
      migrant_name: order.migrant?.name || 'Unknown User',
      status: order.status,
      pickup_details: order.pickup_details,
      request_date: order.request_date,
      accepted_date: order.accepted_date,
      completed_date: order.completed_date,
      declined_date: order.declined_date,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt
    };

    res.json(
      formatResponse(true, 'Order updated successfully', formattedOrder)
    );

  } catch (error) {
    console.error('Update order error:', error);
    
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
      formatResponse(false, 'Error updating order')
    );
  }
});

// Get single order by ID
router.get('/:orderId', auth, async (req, res) => {
  try {
    const { orderId } = req.params;

    // Find order with related data
    const order = await Order.findByPk(orderId, {
      include: [
        {
          model: User,
          as: 'migrant',
          attributes: ['id', 'name', 'phone']
        },
        {
          model: User,
          as: 'provider',
          attributes: ['id', 'name', 'kitchen_name', 'phone']
        },
        {
          model: Meal,
          as: 'meal',
          attributes: ['id', 'name', 'image_url', 'price', 'description']
        }
      ]
    });

    if (!order) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'Order not found')
      );
    }

    // Check if user has access to this order
    const hasAccess = order.migrant_id === req.user.id || order.provider_id === req.user.id;
    if (!hasAccess) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(
        formatResponse(false, 'Access denied')
      );
    }

    res.json(
      formatResponse(true, 'Order retrieved successfully', order)
    );

  } catch (error) {
    console.error('Get order error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error retrieving order')
    );
  }
});

module.exports = router;