const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { MEAL_AVAILABILITY } = require('../utils/constants');

const Meal = sequelize.define('Meal', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  name: {
    type: DataTypes.STRING(100),
    allowNull: false,
    validate: {
      notEmpty: {
        msg: 'Meal name is required'
      },
      len: {
        args: [1, 100],
        msg: 'Meal name must be between 1 and 100 characters'
      }
    }
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: false,
    validate: {
      notEmpty: {
        msg: 'Description is required'
      },
      len: {
        args: [1, 500],
        msg: 'Description must be between 1 and 500 characters'
      }
    }
  },
  ingredients: {
    type: DataTypes.ARRAY(DataTypes.STRING),
    allowNull: true,
    defaultValue: []
  },
  image_url: {
    type: DataTypes.STRING,
    allowNull: true,
    validate: {
      isUrl: {
        msg: 'Please provide a valid image URL'
      }
    }
  },
  availability: {
    type: DataTypes.ENUM(MEAL_AVAILABILITY.AVAILABLE, MEAL_AVAILABILITY.UNAVAILABLE),
    allowNull: false,
    defaultValue: MEAL_AVAILABILITY.AVAILABLE,
    validate: {
      isIn: {
        args: [[MEAL_AVAILABILITY.AVAILABLE, MEAL_AVAILABILITY.UNAVAILABLE]],
        msg: 'Availability must be either Available or Unavailable'
      }
    }
  },
  provider_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: {
      model: 'users',
      key: 'id'
    },
    onUpdate: 'CASCADE',
    onDelete: 'CASCADE'
  },
  
  // Additional meal details
  price: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
    validate: {
      min: {
        args: 0,
        msg: 'Price cannot be negative'
      }
    }
  },
  preparation_time: {
    type: DataTypes.INTEGER,
    allowNull: true,
    comment: 'Preparation time in minutes',
    validate: {
      min: {
        args: 1,
        msg: 'Preparation time must be at least 1 minute'
      }
    }
  },
  serving_size: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  cuisine_type: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  
  // Dietary information
  is_vegetarian: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  is_vegan: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  is_halal: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  spice_level: {
    type: DataTypes.ENUM('mild', 'medium', 'hot', 'very_hot'),
    allowNull: true
  },
  allergens: {
    type: DataTypes.ARRAY(DataTypes.STRING),
    allowNull: true,
    defaultValue: []
  },
  
  // Stats
  total_orders: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  rating: {
    type: DataTypes.DECIMAL(2, 1),
    defaultValue: 0,
    validate: {
      min: 0,
      max: 5
    }
  },
  total_ratings: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  }
}, {
  tableName: 'meals',
  timestamps: true,
  indexes: [
    {
      fields: ['provider_id']
    },
    {
      fields: ['availability']
    },
    {
      fields: ['name']
    },
    {
      fields: ['cuisine_type']
    },
    {
      fields: ['is_vegetarian']
    },
    {
      fields: ['is_vegan']
    },
    {
      fields: ['is_halal']
    }
  ]
});

// Instance methods
Meal.prototype.incrementOrderCount = async function() {
  this.total_orders += 1;
  return this.save();
};

Meal.prototype.updateRating = async function(newRating) {
  const totalRatingPoints = (this.rating * this.total_ratings) + newRating;
  this.total_ratings += 1;
  this.rating = totalRatingPoints / this.total_ratings;
  return this.save();
};

// Class methods
Meal.findAvailable = function(options = {}) {
  return this.findAll({
    where: {
      availability: MEAL_AVAILABILITY.AVAILABLE,
      ...options.where
    },
    ...options
  });
};

Meal.findByProvider = function(providerId, options = {}) {
  return this.findAll({
    where: {
      provider_id: providerId,
      ...options.where
    },
    ...options
  });
};

Meal.searchByName = function(searchTerm, options = {}) {
  const { Op } = require('sequelize');
  return this.findAll({
    where: {
      [Op.or]: [
        {
          name: {
            [Op.iLike]: `%${searchTerm}%`
          }
        },
        {
          description: {
            [Op.iLike]: `%${searchTerm}%`
          }
        }
      ],
      ...options.where
    },
    ...options
  });
};

module.exports = Meal;