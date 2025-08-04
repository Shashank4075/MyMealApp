const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { ORDER_STATUS } = require('../utils/constants');

const Order = sequelize.define('Order', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  meal_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: {
      model: 'meals',
      key: 'id'
    },
    onUpdate: 'CASCADE',
    onDelete: 'CASCADE'
  },
  migrant_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: {
      model: 'users',
      key: 'id'
    },
    onUpdate: 'CASCADE',
    onDelete: 'CASCADE'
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
  status: {
    type: DataTypes.ENUM(
      ORDER_STATUS.REQUESTED,
      ORDER_STATUS.ACCEPTED,
      ORDER_STATUS.COMPLETED,
      ORDER_STATUS.DECLINED
    ),
    allowNull: false,
    defaultValue: ORDER_STATUS.REQUESTED,
    validate: {
      isIn: {
        args: [[
          ORDER_STATUS.REQUESTED,
          ORDER_STATUS.ACCEPTED,
          ORDER_STATUS.COMPLETED,
          ORDER_STATUS.DECLINED
        ]],
        msg: 'Invalid order status'
      }
    }
  },
  pickup_details: {
    type: DataTypes.TEXT,
    allowNull: true,
    validate: {
      len: {
        args: [0, 500],
        msg: 'Pickup details cannot exceed 500 characters'
      }
    }
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true,
    validate: {
      len: {
        args: [0, 300],
        msg: 'Notes cannot exceed 300 characters'
      }
    }
  },
  
  // Order details
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1,
    validate: {
      min: {
        args: 1,
        msg: 'Quantity must be at least 1'
      }
    }
  },
  total_amount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
    validate: {
      min: {
        args: 0,
        msg: 'Total amount cannot be negative'
      }
    }
  },
  
  // Timestamps for different stages
  request_date: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  },
  accepted_date: {
    type: DataTypes.DATE,
    allowNull: true
  },
  completed_date: {
    type: DataTypes.DATE,
    allowNull: true
  },
  declined_date: {
    type: DataTypes.DATE,
    allowNull: true
  },
  
  // Rating and feedback
  rating: {
    type: DataTypes.INTEGER,
    allowNull: true,
    validate: {
      min: {
        args: 1,
        msg: 'Rating must be at least 1'
      },
      max: {
        args: 5,
        msg: 'Rating cannot exceed 5'
      }
    }
  },
  review: {
    type: DataTypes.TEXT,
    allowNull: true,
    validate: {
      len: {
        args: [0, 300],
        msg: 'Review cannot exceed 300 characters'
      }
    }
  },
  
  // Special instructions
  special_instructions: {
    type: DataTypes.TEXT,
    allowNull: true,
    validate: {
      len: {
        args: [0, 200],
        msg: 'Special instructions cannot exceed 200 characters'
      }
    }
  }
}, {
  tableName: 'orders',
  timestamps: true,
  indexes: [
    {
      fields: ['migrant_id', 'createdAt']
    },
    {
      fields: ['provider_id', 'createdAt']
    },
    {
      fields: ['meal_id']
    },
    {
      fields: ['status']
    },
    {
      fields: ['request_date']
    }
  ],
  hooks: {
    // Update status timestamps before saving
    beforeUpdate: async (order) => {
      if (order.changed('status')) {
        const now = new Date();
        switch (order.status) {
          case ORDER_STATUS.ACCEPTED:
            if (!order.accepted_date) {
              order.accepted_date = now;
            }
            break;
          case ORDER_STATUS.COMPLETED:
            if (!order.completed_date) {
              order.completed_date = now;
            }
            break;
          case ORDER_STATUS.DECLINED:
            if (!order.declined_date) {
              order.declined_date = now;
            }
            break;
        }
      }
    }
  }
});

// Instance methods
Order.prototype.accept = async function(pickupDetails) {
  this.status = ORDER_STATUS.ACCEPTED;
  this.pickup_details = pickupDetails;
  this.accepted_date = new Date();
  return this.save();
};

Order.prototype.complete = async function() {
  this.status = ORDER_STATUS.COMPLETED;
  this.completed_date = new Date();
  return this.save();
};

Order.prototype.decline = async function() {
  this.status = ORDER_STATUS.DECLINED;
  this.declined_date = new Date();
  return this.save();
};

Order.prototype.addRating = async function(rating, review = null) {
  this.rating = rating;
  if (review) {
    this.review = review;
  }
  return this.save();
};

// Class methods
Order.findByMigrant = function(migrantId, options = {}) {
  return this.findAll({
    where: {
      migrant_id: migrantId,
      ...options.where
    },
    order: [['createdAt', 'DESC']],
    ...options
  });
};

Order.findByProvider = function(providerId, options = {}) {
  return this.findAll({
    where: {
      provider_id: providerId,
      ...options.where
    },
    order: [['createdAt', 'DESC']],
    ...options
  });
};

Order.findByStatus = function(status, options = {}) {
  return this.findAll({
    where: {
      status,
      ...options.where
    },
    order: [['createdAt', 'DESC']],
    ...options
  });
};

Order.findPending = function(options = {}) {
  return this.findByStatus(ORDER_STATUS.REQUESTED, options);
};

module.exports = Order;