// Create this file: services/notificationService.js

const { Expo } = require('expo-server-sdk');
const { User } = require('../models');

// Create a new Expo SDK client
const expo = new Expo();

class NotificationService {
  
  // Send notification to a single user
  async sendToUser(userId, title, body, data = {}) {
    try {
      console.log(`📧 Sending notification to user ${userId}:`, { title, body });
      
      const user = await User.findByPk(userId);
      if (!user || !user.pushToken) {
        console.log(`❌ User ${userId} not found or no push token`);
        return { success: false, message: 'User not found or no push token' };
      }

      // Check if push token is valid
      if (!Expo.isExpoPushToken(user.pushToken)) {
        console.log(`❌ Invalid push token for user ${userId}`);
        return { success: false, message: 'Invalid push token' };
      }

      // Check notification preferences
      let preferences = { newMeals: true, messages: true, bookingUpdates: true, marketing: false };
      if (user.notificationPreferences) {
        try {
          preferences = JSON.parse(user.notificationPreferences);
        } catch (error) {
          console.log('⚠️ Error parsing notification preferences, using defaults');
        }
      }

      // Create the message
      const message = {
        to: user.pushToken,
        sound: 'default',
        title,
        body,
        data: {
          userId,
          ...data
        }
      };

      // Send the notification
      const chunks = expo.chunkPushNotifications([message]);
      const tickets = [];

      for (let chunk of chunks) {
        try {
          let ticketChunk = await expo.sendPushNotificationsAsync(chunk);
          tickets.push(...ticketChunk);
        } catch (error) {
          console.error('❌ Error sending notification chunk:', error);
        }
      }

      console.log('📧 Notification tickets:', tickets);
      return { success: true, tickets };
      
    } catch (error) {
      console.error('❌ Error in sendToUser:', error);
      return { success: false, message: error.message };
    }
  }

  // Send notification to multiple users
  async sendToMultipleUsers(userIds, title, body, data = {}) {
    try {
      console.log(`📧 Sending notification to ${userIds.length} users`);
      
      const users = await User.findAll({
        where: {
          id: userIds,
          pushToken: { [require('sequelize').Op.not]: null }
        }
      });

      if (users.length === 0) {
        return { success: false, message: 'No users with push tokens found' };
      }

      const messages = [];
      
      for (const user of users) {
        if (Expo.isExpoPushToken(user.pushToken)) {
          messages.push({
            to: user.pushToken,
            sound: 'default',
            title,
            body,
            data: {
              userId: user.id,
              ...data
            }
          });
        }
      }

      if (messages.length === 0) {
        return { success: false, message: 'No valid push tokens found' };
      }

      // Send notifications in chunks
      const chunks = expo.chunkPushNotifications(messages);
      const tickets = [];

      for (let chunk of chunks) {
        try {
          let ticketChunk = await expo.sendPushNotificationsAsync(chunk);
          tickets.push(...ticketChunk);
        } catch (error) {
          console.error('❌ Error sending notification chunk:', error);
        }
      }

      console.log(`✅ Sent notifications to ${messages.length} users`);
      return { success: true, tickets, sentCount: messages.length };
      
    } catch (error) {
      console.error('❌ Error in sendToMultipleUsers:', error);
      return { success: false, message: error.message };
    }
  }

  // Send notification when a new meal is posted
  async notifyNewMeal(mealData, providerId) {
    try {
      // Find all migrants in the area (or all migrants for now)
      const migrants = await User.findAll({
        where: {
          user_type: 'migrant',
          pushToken: { [require('sequelize').Op.not]: null }
        }
      });

      const title = `🍽️ New Meal Available!`;
      const body = `${mealData.name} - ${mealData.cuisine_type || 'Delicious food'} available now`;
      
      const data = {
        type: 'new_meal',
        mealId: mealData.id,
        providerId: providerId
      };

      const userIds = migrants.map(user => user.id);
      return await this.sendToMultipleUsers(userIds, title, body, data);
      
    } catch (error) {
      console.error('❌ Error in notifyNewMeal:', error);
      return { success: false, message: error.message };
    }
  }

  // Send notification when order status changes
  async notifyOrderStatusChange(orderId, newStatus, userId) {
    try {
      const statusMessages = {
        confirmed: 'Your order has been confirmed! 🎉',
        ready: 'Your order is ready for pickup! 🍽️',
        completed: 'Order completed. Thank you! ✅',
        cancelled: 'Your order has been cancelled. 😔'
      };

      const title = 'Order Update';
      const body = statusMessages[newStatus] || `Your order status: ${newStatus}`;
      
      const data = {
        type: 'order_status',
        orderId,
        status: newStatus
      };

      return await this.sendToUser(userId, title, body, data);
      
    } catch (error) {
      console.error('❌ Error in notifyOrderStatusChange:', error);
      return { success: false, message: error.message };
    }
  }

  // Send notification when someone books a meal
  async notifyNewBooking(bookingData, providerId) {
    try {
      const title = '📋 New Booking!';
      const body = `Someone just booked your meal: ${bookingData.mealName}`;
      
      const data = {
        type: 'new_booking',
        bookingId: bookingData.id,
        mealId: bookingData.mealId
      };

      return await this.sendToUser(providerId, title, body, data);
      
    } catch (error) {
      console.error('❌ Error in notifyNewBooking:', error);
      return { success: false, message: error.message };
    }
  }
}

module.exports = new NotificationService();