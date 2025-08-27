import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import pool from '../config/database';
import { WebSocketEvents } from '../../../shared/types';

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userRole?: string;
  driverId?: string;
}

export function setupWebSocket(io: Server) {
  // Authentication middleware for WebSocket
  io.use(async (socket: AuthenticatedSocket, next) => {
    try {
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Authentication token required'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET!) as any;
      
      // Verify user exists
      const userResult = await pool.query('SELECT id, role FROM users WHERE id = $1', [decoded.userId]);
      if (userResult.rows.length === 0) {
        return next(new Error('User not found'));
      }

      const user = userResult.rows[0];
      socket.userId = user.id;
      socket.userRole = user.role;

      // If user is a driver, get driver ID
      if (user.role === 'driver') {
        const driverResult = await pool.query('SELECT id FROM drivers WHERE user_id = $1', [user.id]);
        if (driverResult.rows.length > 0) {
          socket.driverId = driverResult.rows[0].id;
        }
      }

      next();
    } catch (error) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    console.log(`User ${socket.userId} (${socket.userRole}) connected via WebSocket`);

    // Join user to their specific room
    socket.join(`user:${socket.userId}`);
    
    // Join driver to driver room
    if (socket.userRole === 'driver' && socket.driverId) {
      socket.join(`driver:${socket.driverId}`);
      socket.join('drivers'); // All drivers room
    }

    // Handle driver location updates
    socket.on('driver:location_update', async (data: { location: { lat: number; lng: number } }) => {
      if (socket.userRole !== 'driver' || !socket.driverId) {
        return socket.emit('error', { message: 'Unauthorized' });
      }

      try {
        // Update driver location in database
        await pool.query(
          'UPDATE drivers SET location = ST_GeogFromText($1) WHERE id = $2 AND is_online = true',
          [`POINT(${data.location.lng} ${data.location.lat})`, socket.driverId]
        );

        // Broadcast to nearby users/bookings (implement logic as needed)
        socket.broadcast.emit('driver:location_update', {
          driver_id: socket.driverId,
          location: data.location
        });

      } catch (error) {
        console.error('Error updating driver location:', error);
        socket.emit('error', { message: 'Failed to update location' });
      }
    });

    // Handle driver status updates
    socket.on('driver:status_update', async (data: { is_online: boolean }) => {
      if (socket.userRole !== 'driver' || !socket.driverId) {
        return socket.emit('error', { message: 'Unauthorized' });
      }

      try {
        await pool.query(
          'UPDATE drivers SET is_online = $1 WHERE id = $2',
          [data.is_online, socket.driverId]
        );

        // Broadcast status update
        io.emit('driver:status_update', {
          driver_id: socket.driverId,
          is_online: data.is_online
        });

      } catch (error) {
        console.error('Error updating driver status:', error);
        socket.emit('error', { message: 'Failed to update status' });
      }
    });

    // Handle booking tracking subscription
    socket.on('booking:track', (data: { booking_id: string }) => {
      // Verify user has access to this booking
      // Implementation depends on your access control logic
      socket.join(`booking:${data.booking_id}`);
    });

    // Handle chat messages
    socket.on('message:send', async (data: { booking_id: string; message: string }) => {
      try {
        // Verify user has access to this booking
        const bookingResult = await pool.query(`
          SELECT * FROM bookings 
          WHERE id = $1 AND (sender_id = $2 OR driver_id = $3)
        `, [data.booking_id, socket.userId, socket.driverId]);

        if (bookingResult.rows.length === 0) {
          return socket.emit('error', { message: 'Unauthorized access to booking' });
        }

        // Save message to database
        await pool.query(`
          INSERT INTO chat_messages (booking_id, sender_id, message)
          VALUES ($1, $2, $3)
        `, [data.booking_id, socket.userId, data.message]);

        // Emit to booking room
        io.to(`booking:${data.booking_id}`).emit('message:new', {
          booking_id: data.booking_id,
          sender_id: socket.userId,
          message: data.message,
          timestamp: new Date()
        });

      } catch (error) {
        console.error('Error sending message:', error);
        socket.emit('error', { message: 'Failed to send message' });
      }
    });

    socket.on('disconnect', () => {
      console.log(`User ${socket.userId} (${socket.userRole}) disconnected`);
    });
  });

  // Utility functions for emitting events from API routes
  const emitToUser = (userId: string, event: string, data: any) => {
    io.to(`user:${userId}`).emit(event, data);
  };

  const emitToBooking = (bookingId: string, event: string, data: any) => {
    io.to(`booking:${bookingId}`).emit(event, data);
  };

  const emitToDrivers = (event: string, data: any) => {
    io.to('drivers').emit(event, data);
  };

  // Export utility functions
  return {
    emitToUser,
    emitToBooking,
    emitToDrivers
  };
}