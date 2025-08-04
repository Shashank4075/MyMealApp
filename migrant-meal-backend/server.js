const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config();

// Import database configuration and models
const { testConnection, initializeDatabase } = require('./models');

// Import routes
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const mealRoutes = require('./routes/meals');
const orderRoutes = require('./routes/orders');

// Import utilities
const { formatResponse } = require('./utils/helpers');
const { HTTP_STATUS } = require('./utils/constants');

const app = express();
const PORT = process.env.PORT || 8000;

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginEmbedderPolicy: false
}));

// CORS configuration for React Native (DEBUG MODE)
app.use(cors({
  origin: function (origin, callback) {
    console.log(`🌐 CORS Origin check: ${origin || 'No origin header'}`);
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) return callback(null, true);
    
    const allowedOrigins = [
      'http://localhost:3000',
      'http://localhost:19006',
      'http://localhost:8081',
      'exp://localhost:19000',
      'http://10.0.2.2:19006',
      'http://10.0.2.2:8081',
      'http://127.0.0.1:19006',
      'http://192.168.1.184:19006',  // Your computer's IP
      'http://192.168.1.184:8081',   // Your computer's IP
    ];
    
    // For debugging, allow all localhost, 127.0.0.1, 10.0.2.2, and 192.168.1.184 origins
    if (origin.includes('localhost') || 
        origin.includes('127.0.0.1') || 
        origin.includes('10.0.2.2') || 
        origin.includes('192.168.1.184') ||
        origin.match(/^http:\/\/192\.168\.\d+\.\d+/)) {
      console.log(`✅ CORS: Allowing origin ${origin}`);
      return callback(null, true);
    }
    
    if (allowedOrigins.includes(origin)) {
      console.log(`✅ CORS: Allowing whitelisted origin ${origin}`);
      return callback(null, true);
    }
    
    console.log(`❌ CORS: Blocking origin ${origin}`);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  optionsSuccessStatus: 200
}));

// Add preflight handler
app.options('*', (req, res) => {
  console.log(`🚁 Preflight request for ${req.path}`);
  res.header('Access-Control-Allow-Origin', req.get('Origin') || '*');
  res.header('Access-Control-Allow-Methods', 'GET,PUT,POST,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.sendStatus(200);
});

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: formatResponse(false, 'Too many requests from this IP, please try again later.'),
  standardHeaders: true,
  legacyHeaders: false
});

// Apply rate limiting to all requests
app.use(limiter);

// Body parsing middleware
app.use(express.json({ 
  limit: '10mb',
  type: 'application/json'
}));
app.use(express.urlencoded({ 
  extended: true, 
  limit: '10mb' 
}));

// Static files middleware for uploaded images
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  maxAge: '1d', // Cache static files for 1 day
  etag: true
}));

// Enhanced request logging middleware (development only)
if (process.env.NODE_ENV === 'development') {
  app.use((req, res, next) => {
    console.log('\n' + '='.repeat(60));
    console.log(`🟢 ${new Date().toISOString()} - ${req.method} ${req.path}`);
    console.log(`🔍 Full URL: ${req.protocol}://${req.get('host')}${req.originalUrl}`);
    console.log(`📍 IP: ${req.ip || req.connection.remoteAddress}`);
    console.log(`🌐 Origin: ${req.get('Origin') || 'Not set'}`);
    console.log(`📋 Headers:`, {
      'content-type': req.get('content-type'),
      'authorization': req.get('authorization') ? 'Bearer ***' : 'Not set',
      'user-agent': req.get('user-agent') ? req.get('user-agent').substring(0, 50) + '...' : 'Not set',
      'origin': req.get('origin'),
      'referer': req.get('referer')
    });
    
    if (req.body && Object.keys(req.body).length > 0) {
      console.log(`📦 Body:`, req.body);
    }
    
    if (req.query && Object.keys(req.query).length > 0) {
      console.log(`❓ Query:`, req.query);
    }
    
    console.log('='.repeat(60));
    next();
  });
}

// Response logging middleware (development only)
if (process.env.NODE_ENV === 'development') {
  app.use((req, res, next) => {
    const originalSend = res.send;
    
    res.send = function(data) {
      console.log(`\n📤 Response ${res.statusCode} for ${req.method} ${req.path}`);
      if (res.statusCode >= 400) {
        console.log(`❌ Error Response:`, typeof data === 'string' ? data.substring(0, 300) : data);
      } else {
        console.log(`✅ Success Response: ${typeof data === 'string' ? data.substring(0, 200) + '...' : JSON.stringify(data).substring(0, 200) + '...'}`);
      }
      console.log('📤 Response sent\n');
      originalSend.call(this, data);
    };
    
    next();
  });
}

// Health check endpoint (should be early in middleware stack)
app.get('/health', (req, res) => {
  console.log('🏥 Health check endpoint hit');
  res.json(formatResponse(true, 'Server is running healthy!', {
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
    port: PORT,
    database: 'PostgreSQL',
    version: '1.0.0'
  }));
});

// Debug middleware for API routes
app.use('/auth', (req, res, next) => {
  console.log(`🔐 Auth route hit: ${req.method} ${req.originalUrl}`);
  next();
});

app.use('/users', (req, res, next) => {
  console.log(`👤 Users route hit: ${req.method} ${req.originalUrl}`);
  next();
});

app.use('/meals', (req, res, next) => {
  console.log(`🍽️ Meals route hit: ${req.method} ${req.originalUrl}`);
  next();
});

app.use('/orders', (req, res, next) => {
  console.log(`📋 Orders route hit: ${req.method} ${req.originalUrl}`);
  next();
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/meals', mealRoutes);
app.use('/api/orders', orderRoutes);

// Legacy routes (for backward compatibility with existing frontend)
app.use('/auth', authRoutes);
app.use('/users', userRoutes);
app.use('/meals', mealRoutes);
app.use('/orders', orderRoutes);

// Welcome/Root endpoint
app.get('/', (req, res) => {
  console.log('🏠 Root endpoint hit');
  res.json(formatResponse(true, 'Welcome to Migrant Meal Connect API! 🍽️', {
    version: '1.0.0',
    environment: process.env.NODE_ENV,
    database: 'PostgreSQL',
    endpoints: {
      health: 'GET /health',
      auth: {
        signup: 'POST /auth/signup',
        login: 'POST /auth/login',
        verify: 'GET /auth/verify'
      },
      users: {
        getProfile: 'GET /users/:userId',
        updateProfile: 'PUT /users/:userId',
        getProviders: 'GET /users'
      },
      meals: {
        getAll: 'GET /meals',
        getById: 'GET /meals/:mealId',
        create: 'POST /meals (providers only)',
        update: 'PUT /meals/:mealId (providers only)',
        delete: 'DELETE /meals/:mealId (providers only)'
      },
      orders: {
        create: 'POST /orders (migrants only)',
        getMigrantOrders: 'GET /orders/migrant/:migrantId',
        getProviderOrders: 'GET /orders/provider/:providerId',
        updateStatus: 'PUT /orders/:orderId (providers only)',
        getById: 'GET /orders/:orderId'
      }
    },
    documentation: 'API is ready for React Native frontend integration'
  }));
});

// 404 handler for undefined routes
app.use('*', (req, res) => {
  console.log(`❌ 404 - Route not found: ${req.method} ${req.originalUrl}`);
  res.status(HTTP_STATUS.NOT_FOUND).json(
    formatResponse(false, `Route ${req.method} ${req.originalUrl} not found`, null, [{
      suggestion: 'Check the API documentation at the root endpoint /',
      availableRoutes: ['/auth', '/users', '/meals', '/orders']
    }])
  );
});

// Global error handling middleware
app.use((err, req, res, next) => {
  console.error('\n💥 Global error handler:', {
    error: err.message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
    url: req.url,
    method: req.method,
    timestamp: new Date().toISOString()
  });

  // Sequelize validation error
  if (err.name === 'SequelizeValidationError') {
    const errors = err.errors.map(error => ({
      field: error.path,
      message: error.message,
      value: error.value
    }));
    
    return res.status(HTTP_STATUS.BAD_REQUEST).json(
      formatResponse(false, 'Validation Error', null, errors)
    );
  }

  // Sequelize unique constraint error
  if (err.name === 'SequelizeUniqueConstraintError') {
    const field = err.errors[0]?.path || 'field';
    return res.status(HTTP_STATUS.CONFLICT).json(
      formatResponse(false, `${field} already exists`)
    );
  }

  // Sequelize foreign key constraint error
  if (err.name === 'SequelizeForeignKeyConstraintError') {
    return res.status(HTTP_STATUS.BAD_REQUEST).json(
      formatResponse(false, 'Invalid reference to related data')
    );
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json(
      formatResponse(false, 'Invalid authentication token')
    );
  }

  if (err.name === 'TokenExpiredError') {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json(
      formatResponse(false, 'Authentication token expired')
    );
  }

  // Multer errors (file upload)
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(HTTP_STATUS.BAD_REQUEST).json(
      formatResponse(false, 'File size too large')
    );
  }

  // CORS errors
  if (err.message && err.message.includes('CORS')) {
    console.error('❌ CORS Error:', err.message);
    return res.status(HTTP_STATUS.FORBIDDEN).json(
      formatResponse(false, 'CORS policy violation')
    );
  }

  // Default error response
  const statusCode = err.status || err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const message = err.message || 'Internal Server Error';

  res.status(statusCode).json(
    formatResponse(false, message, null, 
      process.env.NODE_ENV === 'development' ? [{ stack: err.stack }] : null
    )
  );
});

// Graceful shutdown handlers
const gracefulShutdown = (signal) => {
  console.log(`\n🛑 Received ${signal}. Shutting down gracefully...`);
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Unhandled promise rejection handler
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Uncaught exception handler
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

// Initialize database and start server
const startServer = async () => {
  try {
    console.log('🚀 Starting Migrant Meal Connect Backend...');
    
    // Test database connection
    await testConnection();
    
    // Initialize database (create tables)
    await initializeDatabase();
    
    // Start server
    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log('\n' + '🎉'.repeat(20));
      console.log('🎉 Server started successfully!');
      console.log(`📡 Server running on: http://localhost:${PORT}`);
      console.log(`🌍 Environment: ${process.env.NODE_ENV}`);
      console.log(`🗄️  Database: PostgreSQL`);
      console.log(`📱 Ready for React Native connections`);
      console.log(`⚡ Health check: http://localhost:${PORT}/health`);
      console.log(`📚 API docs: http://localhost:${PORT}/`);
      console.log('\n🔗 Frontend connection URLs:');
      console.log(`   - Physical Device: http://192.168.1.184:${PORT}`);
      console.log(`   - Android Emulator: http://10.0.2.2:${PORT}`);
      console.log(`   - iOS Simulator: http://localhost:${PORT}`);
      console.log('\n🐛 DEBUG MODE ENABLED - Detailed logging active');
      console.log('✅ Backend is ready to accept requests!\n');
      console.log('🎉'.repeat(20) + '\n');
    });

    // Handle server errors
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`❌ Port ${PORT} is already in use`);
        process.exit(1);
      } else {
        console.error('❌ Server error:', error);
        process.exit(1);
      }
    });

  } catch (error) {
    console.error('💥 Failed to start server:', error);
    process.exit(1);
  }
};

// Start the server
startServer();

module.exports = app;