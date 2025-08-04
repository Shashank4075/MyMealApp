const { sequelize } = require('../config/database');
const User = require('./User');
const Meal = require('./Meal');
const Order = require('./Order');

// Define associations
const defineAssociations = () => {
  // User associations
  User.hasMany(Meal, {
    foreignKey: 'provider_id',
    as: 'meals',
    onDelete: 'CASCADE'
  });

  User.hasMany(Order, {
    foreignKey: 'migrant_id',
    as: 'migrantOrders',
    onDelete: 'CASCADE'
  });

  User.hasMany(Order, {
    foreignKey: 'provider_id',
    as: 'providerOrders',
    onDelete: 'CASCADE'
  });

  // Meal associations
  Meal.belongsTo(User, {
    foreignKey: 'provider_id',
    as: 'provider',
    onDelete: 'CASCADE'
  });

  Meal.hasMany(Order, {
    foreignKey: 'meal_id',
    as: 'orders',
    onDelete: 'CASCADE'
  });

  // Order associations
  Order.belongsTo(User, {
    foreignKey: 'migrant_id',
    as: 'migrant',
    onDelete: 'CASCADE'
  });

  Order.belongsTo(User, {
    foreignKey: 'provider_id',
    as: 'provider',
    onDelete: 'CASCADE'
  });

  Order.belongsTo(Meal, {
    foreignKey: 'meal_id',
    as: 'meal',
    onDelete: 'CASCADE'
  });
};

// Test database connection
const testConnection = async () => {
  try {
    await sequelize.authenticate();
    console.log('✅ Database connection established successfully.');
    return true;
  } catch (error) {
    console.error('❌ Unable to connect to the database:', error.message);
    throw error;
  }
};

// Sync database
const syncDatabase = async (options = {}) => {
  try {
    console.log('🔄 Syncing database...');
    
    // Sync all models
    await sequelize.sync(options);
    
    console.log('✅ Database synced successfully');
    return true;
  } catch (error) {
    console.error('❌ Database sync failed:', error);
    throw error;
  }
};

// Create tables if they don't exist
const initializeDatabase = async () => {
  try {
    // First define associations
    defineAssociations();
    
    // Then sync database
    await syncDatabase({ alter: true });
    console.log('🎉 Database initialized successfully');
    return true;
  } catch (error) {
    console.error('💥 Database initialization failed:', error);
    throw error;
  }
};

module.exports = {
  sequelize,
  User,
  Meal,
  Order,
  testConnection,
  syncDatabase,
  initializeDatabase,
  defineAssociations
};