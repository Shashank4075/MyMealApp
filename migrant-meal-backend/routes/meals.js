const express = require('express');
const { body, validationResult } = require('express-validator');
const { Meal, User } = require('../models');
const { auth, requireProvider, optionalAuth } = require('../middleware/auth');
const { formatResponse, parseIngredients, getPaginationMeta } = require('../utils/helpers');
const { HTTP_STATUS, MEAL_AVAILABILITY, PAGINATION } = require('../utils/constants');

// ADD THIS IMPORT
const notificationService = require('../routes/NotificationService');

const router = express.Router();

// Get all meals (public endpoint with optional auth)
router.get('/', optionalAuth, async (req, res) => {
  try {
    const {
      page = PAGINATION.DEFAULT_PAGE,
      limit = PAGINATION.DEFAULT_LIMIT,
      search,
      availability,
      provider_id,
      cuisine_type,
      is_vegetarian,
      is_vegan,
      is_halal
    } = req.query;

    // Validate pagination parameters
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(PAGINATION.MAX_LIMIT, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    // Build where clause
    const whereClause = {};

    // Filter by availability (default to available meals)
    if (availability) {
      whereClause.availability = availability;
    } else {
      whereClause.availability = MEAL_AVAILABILITY.AVAILABLE;
    }

    // Filter by provider
    if (provider_id) {
      whereClause.provider_id = provider_id;
    }

    // Filter by cuisine type
    if (cuisine_type) {
      whereClause.cuisine_type = cuisine_type;
    }

    // Filter by dietary preferences
    if (is_vegetarian === 'true') {
      whereClause.is_vegetarian = true;
    }
    if (is_vegan === 'true') {
      whereClause.is_vegan = true;
    }
    if (is_halal === 'true') {
      whereClause.is_halal = true;
    }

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
          description: {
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

    // Find meals with provider information
    const { count, rows: meals } = await Meal.findAndCountAll({
      where: whereClause,
      include: [
        {
          model: User,
          as: 'provider',
          attributes: ['id', 'name', 'kitchen_name', 'cuisine_type', 'rating', 'totalRatings']
        }
      ],
      limit: limitNum,
      offset: offset,
      order: [['createdAt', 'DESC']],
      distinct: true
    });

    // Format meals data for frontend compatibility
    const formattedMeals = meals.map(meal => ({
      id: meal.id,
      name: meal.name,
      description: meal.description,
      ingredients: meal.ingredients || [],
      image_url: meal.image_url,
      availability: meal.availability,
      provider_id: meal.provider_id,
      provider_name: meal.provider?.name || 'Unknown Provider',
      kitchen_name: meal.provider?.kitchen_name,
      cuisine_type: meal.cuisine_type,
      price: meal.price,
      is_vegetarian: meal.is_vegetarian,
      is_vegan: meal.is_vegan,
      is_halal: meal.is_halal,
      spice_level: meal.spice_level,
      total_orders: meal.total_orders,
      rating: meal.rating,
      createdAt: meal.createdAt,
      updatedAt: meal.updatedAt
    }));

    // Generate pagination metadata
    const paginationMeta = getPaginationMeta(pageNum, limitNum, count);

    res.json(
      formatResponse(true, 'Meals retrieved successfully', {
        meals: formattedMeals,
        pagination: paginationMeta
      })
    );

  } catch (error) {
    console.error('Get meals error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error retrieving meals')
    );
  }
});

// Get single meal by ID
router.get('/:mealId', optionalAuth, async (req, res) => {
  try {
    const { mealId } = req.params;

    // Find meal with provider information
    const meal = await Meal.findByPk(mealId, {
      include: [
        {
          model: User,
          as: 'provider',
          attributes: ['id', 'name', 'kitchen_name', 'cuisine_type', 'rating', 'totalRatings', 'address']
        }
      ]
    });

    if (!meal) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'Meal not found')
      );
    }

    // Format meal data
    const formattedMeal = {
      id: meal.id,
      name: meal.name,
      description: meal.description,
      ingredients: meal.ingredients || [],
      image_url: meal.image_url,
      availability: meal.availability,
      provider_id: meal.provider_id,
      provider_name: meal.provider?.name || 'Unknown Provider',
      kitchen_name: meal.provider?.kitchen_name,
      cuisine_type: meal.cuisine_type,
      price: meal.price,
      preparation_time: meal.preparation_time,
      serving_size: meal.serving_size,
      is_vegetarian: meal.is_vegetarian,
      is_vegan: meal.is_vegan,
      is_halal: meal.is_halal,
      spice_level: meal.spice_level,
      allergens: meal.allergens || [],
      total_orders: meal.total_orders,
      rating: meal.rating,
      total_ratings: meal.total_ratings,
      provider: meal.provider,
      createdAt: meal.createdAt,
      updatedAt: meal.updatedAt
    };

    res.json(
      formatResponse(true, 'Meal retrieved successfully', formattedMeal)
    );

  } catch (error) {
    console.error('Get meal error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error retrieving meal')
    );
  }
});

// Create new meal (providers only)
router.post('/', auth, requireProvider, [
  body('name')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Meal name must be between 1 and 100 characters'),
  body('description')
    .trim()
    .isLength({ min: 1, max: 500 })
    .withMessage('Description must be between 1 and 500 characters'),
  body('ingredients')
    .optional()
    .isString()
    .withMessage('Ingredients must be a string'),
  body('image_url')
    .optional()
    .isURL()
    .withMessage('Image URL must be a valid URL'),
  body('availability')
    .optional()
    .isIn([MEAL_AVAILABILITY.AVAILABLE, MEAL_AVAILABILITY.UNAVAILABLE])
    .withMessage('Availability must be either Available or Unavailable')
], async (req, res) => {
  try {
    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, errors.array())
      );
    }

    const { name, description, ingredients, image_url, availability } = req.body;

    // Parse ingredients from string to array
    const ingredientsArray = typeof ingredients === 'string' 
      ? parseIngredients(ingredients) 
      : (ingredients || []);

    // Create meal data
    const mealData = {
      name: name.trim(),
      description: description.trim(),
      ingredients: ingredientsArray,
      image_url: image_url || null,
      availability: availability || MEAL_AVAILABILITY.AVAILABLE,
      provider_id: req.user.id
    };

    // Create meal
    const meal = await Meal.create(mealData);

    // Fetch meal with provider information
    const createdMeal = await Meal.findByPk(meal.id, {
      include: [
        {
          model: User,
          as: 'provider',
          attributes: ['id', 'name', 'kitchen_name']
        }
      ]
    });

    // 🔔 SEND NOTIFICATION TO ALL MIGRANTS ABOUT NEW MEAL
    if (meal.availability === MEAL_AVAILABILITY.AVAILABLE) {
      console.log('📧 Triggering new meal notification...');
      notificationService.notifyNewMeal(meal, req.user.id)
        .then(result => {
          console.log('✅ New meal notification result:', result);
        })
        .catch(error => {
          console.error('❌ Failed to send new meal notification:', error);
        });
    }

    res.status(HTTP_STATUS.CREATED).json(
      formatResponse(true, 'Meal created successfully', createdMeal)
    );

  } catch (error) {
    console.error('Create meal error:', error);
    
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
      formatResponse(false, 'Error creating meal')
    );
  }
});

// Update meal (providers only, own meals)
router.put('/:mealId', auth, requireProvider, [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Meal name must be between 1 and 100 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ min: 1, max: 500 })
    .withMessage('Description must be between 1 and 500 characters'),
  body('ingredients')
    .optional()
    .isString()
    .withMessage('Ingredients must be a string'),
  body('image_url')
    .optional()
    .isURL()
    .withMessage('Image URL must be a valid URL'),
  body('availability')
    .optional()
    .isIn([MEAL_AVAILABILITY.AVAILABLE, MEAL_AVAILABILITY.UNAVAILABLE])
    .withMessage('Availability must be either Available or Unavailable')
], async (req, res) => {
  try {
    const { mealId } = req.params;

    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(
        formatResponse(false, 'Validation failed', null, errors.array())
      );
    }

    // Find meal and verify ownership
    const meal = await Meal.findOne({
      where: {
        id: mealId,
        provider_id: req.user.id
      }
    });

    if (!meal) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'Meal not found or access denied')
      );
    }

    // Prepare update data
    const updates = {};
    const allowedFields = ['name', 'description', 'ingredients', 'image_url', 'availability'];
    
    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        if (field === 'ingredients' && typeof req.body[field] === 'string') {
          updates[field] = parseIngredients(req.body[field]);
        } else {
          updates[field] = req.body[field];
        }
      }
    });

    // Update meal
    await meal.update(updates);

    // Fetch updated meal with provider information
    const updatedMeal = await Meal.findByPk(meal.id, {
      include: [
        {
          model: User,
          as: 'provider',
          attributes: ['id', 'name', 'kitchen_name']
        }
      ]
    });

    res.json(
      formatResponse(true, 'Meal updated successfully', updatedMeal)
    );

  } catch (error) {
    console.error('Update meal error:', error);
    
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
      formatResponse(false, 'Error updating meal')
    );
  }
});

// Delete meal (providers only, own meals)
router.delete('/:mealId', auth, requireProvider, async (req, res) => {
  try {
    const { mealId } = req.params;

    // Find meal and verify ownership
    const meal = await Meal.findOne({
      where: {
        id: mealId,
        provider_id: req.user.id
      }
    });

    if (!meal) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(
        formatResponse(false, 'Meal not found or access denied')
      );
    }

    // Delete meal
    await meal.destroy();

    res.json(
      formatResponse(true, 'Meal deleted successfully')
    );

  } catch (error) {
    console.error('Delete meal error:', error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(
      formatResponse(false, 'Error deleting meal')
    );
  }
});

module.exports = router;