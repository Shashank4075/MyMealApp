module.exports = {
  // User types
  USER_TYPES: {
    MIGRANT: 'migrant',
    PROVIDER: 'provider'
  },
  
  // Order statuses
  ORDER_STATUS: {
    REQUESTED: 'requested',
    ACCEPTED: 'accepted',
    COMPLETED: 'completed',
    DECLINED: 'declined'
  },
  
  // Meal availability
  MEAL_AVAILABILITY: {
    AVAILABLE: 'Available',
    UNAVAILABLE: 'Unavailable'
  },
  
  // Validation rules
  VALIDATION_RULES: {
    NAME_MIN_LENGTH: 2,
    NAME_MAX_LENGTH: 100,
    PASSWORD_MIN_LENGTH: 6,
    DESCRIPTION_MAX_LENGTH: 500,
    INGREDIENTS_MAX_LENGTH: 300,
    PICKUP_DETAILS_MAX_LENGTH: 500,
    EMAIL_REGEX: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  },
  
  // HTTP status codes
  HTTP_STATUS: {
    OK: 200,
    CREATED: 201,
    BAD_REQUEST: 400,
    UNAUTHORIZED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    CONFLICT: 409,
    INTERNAL_SERVER_ERROR: 500
  },
  
  // JWT configuration
  JWT: {
    EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
    SECRET: process.env.JWT_SECRET || 'fallback-secret-key'
  },
  
  // File upload configuration
  UPLOAD: {
    MAX_FILE_SIZE: parseInt(process.env.MAX_FILE_SIZE) || 10485760, // 10MB
    ALLOWED_MIME_TYPES: [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/gif',
      'image/webp'
    ],
    UPLOAD_PATH: process.env.UPLOAD_PATH || './uploads'
  },
  
  // Database table names
  TABLES: {
    USERS: 'Users',
    MEALS: 'Meals',
    ORDERS: 'Orders'
  },
  
  // Default pagination
  PAGINATION: {
    DEFAULT_PAGE: 1,
    DEFAULT_LIMIT: 20,
    MAX_LIMIT: 100
  }
};