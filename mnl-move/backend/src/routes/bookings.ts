import express from 'express';
import Joi from 'joi';
import { validateRequest, authenticateToken, AuthRequest } from '../middleware';
import pool from '../config/database';
import { CreateBookingRequest, Booking } from '../../../shared/types';

const router = express.Router();

const createBookingSchema = Joi.object({
  pickup_point: Joi.object({
    lat: Joi.number().required(),
    lng: Joi.number().required()
  }).required(),
  dropoff_point: Joi.object({
    lat: Joi.number().required(),
    lng: Joi.number().required()
  }).required(),
  pickup_address: Joi.string().required(),
  dropoff_address: Joi.string().required(),
  vehicle_type: Joi.string().valid('motorcycle', 'tricycle', 'sedan', 'van').required(),
  scheduled_at: Joi.date().optional(),
  notes: Joi.string().optional()
});

// Create booking
router.post('/', authenticateToken, validateRequest(createBookingSchema), async (req: AuthRequest, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const bookingData: CreateBookingRequest = req.body;
    const senderId = req.user!.id;
    
    // Check service area
    const serviceAreaCheck = await client.query(`
      SELECT 
        point_in_service_area(ST_GeogFromText('POINT($1 $2)')) as pickup_valid,
        point_in_service_area(ST_GeogFromText('POINT($3 $4)')) as dropoff_valid
    `, [
      bookingData.pickup_point.lng, 
      bookingData.pickup_point.lat,
      bookingData.dropoff_point.lng, 
      bookingData.dropoff_point.lat
    ]);
    
    const { pickup_valid, dropoff_valid } = serviceAreaCheck.rows[0];
    if (!pickup_valid || !dropoff_valid) {
      await client.query('ROLLBACK');
      return res.status(400).json({ 
        error: 'Service not available in this area',
        message: 'We currently only serve San Miguel, Bulacan'
      });
    }
    
    // Calculate distance and pricing
    const distanceResult = await client.query(`
      SELECT calculate_distance_km(
        ST_GeogFromText('POINT($1 $2)'),
        ST_GeogFromText('POINT($3 $4)')
      ) as distance_km
    `, [
      bookingData.pickup_point.lng, 
      bookingData.pickup_point.lat,
      bookingData.dropoff_point.lng, 
      bookingData.dropoff_point.lat
    ]);
    
    const distanceKm = parseFloat(distanceResult.rows[0].distance_km);
    
    // Get pricing and calculate total
    const pricingResult = await client.query('SELECT * FROM pricing ORDER BY created_at DESC LIMIT 1');
    const pricing = pricingResult.rows[0];
    
    let totalPrice = pricing.base_fare + (distanceKm * pricing.per_km);
    totalPrice = Math.max(totalPrice, pricing.min_fare);
    totalPrice = Math.min(totalPrice, pricing.cap);
    totalPrice = Math.round(totalPrice * 100) / 100;
    
    // Create booking
    const bookingResult = await client.query(`
      INSERT INTO bookings (
        sender_id, pickup_point, dropoff_point, pickup_address, dropoff_address,
        distance_km, price, vehicle_type, scheduled_at, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `, [
      senderId,
      `POINT(${bookingData.pickup_point.lng} ${bookingData.pickup_point.lat})`,
      `POINT(${bookingData.dropoff_point.lng} ${bookingData.dropoff_point.lat})`,
      bookingData.pickup_address,
      bookingData.dropoff_address,
      distanceKm,
      totalPrice,
      bookingData.vehicle_type,
      bookingData.scheduled_at || null,
      bookingData.notes || null
    ]);
    
    const booking = bookingResult.rows[0];
    
    // Log status history
    await client.query(`
      INSERT INTO booking_status_history (booking_id, status, location)
      VALUES ($1, 'pending', $2)
    `, [
      booking.id,
      `POINT(${bookingData.pickup_point.lng} ${bookingData.pickup_point.lat})`
    ]);
    
    await client.query('COMMIT');
    
    // Format response
    const response: Booking = {
      id: booking.id,
      sender_id: booking.sender_id,
      driver_id: booking.driver_id,
      pickup_point: bookingData.pickup_point,
      dropoff_point: bookingData.dropoff_point,
      pickup_address: booking.pickup_address,
      dropoff_address: booking.dropoff_address,
      distance_km: booking.distance_km,
      price: booking.price,
      status: booking.status,
      vehicle_type: booking.vehicle_type,
      scheduled_at: booking.scheduled_at,
      notes: booking.notes,
      created_at: booking.created_at
    };
    
    // TODO: Emit WebSocket event for driver assignment
    res.status(201).json(response);
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error creating booking:', error);
    res.status(500).json({ error: 'Failed to create booking' });
  } finally {
    client.release();
  }
});

// Get booking by ID
router.get('/:id', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const userRole = req.user!.role;
    
    let query = `
      SELECT 
        b.*,
        ST_X(b.pickup_point::geometry) as pickup_lng,
        ST_Y(b.pickup_point::geometry) as pickup_lat,
        ST_X(b.dropoff_point::geometry) as dropoff_lng,
        ST_Y(b.dropoff_point::geometry) as dropoff_lat,
        u.name as sender_name,
        u.phone as sender_phone,
        d.vehicle_type as driver_vehicle_type,
        d.plate_no as driver_plate_no,
        du.name as driver_name,
        du.phone as driver_phone
      FROM bookings b
      LEFT JOIN users u ON b.sender_id = u.id
      LEFT JOIN drivers d ON b.driver_id = d.id
      LEFT JOIN users du ON d.user_id = du.id
      WHERE b.id = $1
    `;
    
    const params = [id];
    
    // Restrict access based on user role
    if (userRole === 'sender') {
      query += ' AND b.sender_id = $2';
      params.push(userId);
    } else if (userRole === 'driver') {
      // Get driver record first
      const driverResult = await pool.query('SELECT id FROM drivers WHERE user_id = $1', [userId]);
      if (driverResult.rows.length === 0) {
        return res.status(404).json({ error: 'Driver profile not found' });
      }
      query += ' AND b.driver_id = $2';
      params.push(driverResult.rows[0].id);
    }
    // Admin can see all bookings
    
    const result = await pool.query(query, params);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    
    const booking = result.rows[0];
    const response: Booking = {
      id: booking.id,
      sender_id: booking.sender_id,
      driver_id: booking.driver_id,
      pickup_point: { lat: booking.pickup_lat, lng: booking.pickup_lng },
      dropoff_point: { lat: booking.dropoff_lat, lng: booking.dropoff_lng },
      pickup_address: booking.pickup_address,
      dropoff_address: booking.dropoff_address,
      distance_km: booking.distance_km,
      price: booking.price,
      status: booking.status,
      vehicle_type: booking.vehicle_type,
      scheduled_at: booking.scheduled_at,
      notes: booking.notes,
      proof_photo_url: booking.proof_photo_url,
      signature_svg: booking.signature_svg,
      created_at: booking.created_at,
      sender: booking.sender_name ? {
        id: booking.sender_id,
        role: 'sender',
        name: booking.sender_name,
        phone: booking.sender_phone,
        email: '',
        created_at: new Date()
      } : undefined,
      driver: booking.driver_name ? {
        id: booking.driver_id,
        user_id: booking.driver_id,
        vehicle_type: booking.driver_vehicle_type,
        plate_no: booking.driver_plate_no,
        is_online: true,
        user: {
          id: booking.driver_id,
          role: 'driver',
          name: booking.driver_name,
          phone: booking.driver_phone,
          email: '',
          created_at: new Date()
        }
      } : undefined
    };
    
    res.json(response);
    
  } catch (error) {
    console.error('Error fetching booking:', error);
    res.status(500).json({ error: 'Failed to fetch booking' });
  }
});

// Get user's bookings
router.get('/', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const { status, limit = 20, offset = 0 } = req.query;
    
    let query = `
      SELECT 
        b.*,
        ST_X(b.pickup_point::geometry) as pickup_lng,
        ST_Y(b.pickup_point::geometry) as pickup_lat,
        ST_X(b.dropoff_point::geometry) as dropoff_lng,
        ST_Y(b.dropoff_point::geometry) as dropoff_lat
      FROM bookings b
      WHERE 1=1
    `;
    
    const params: any[] = [];
    let paramCount = 0;
    
    // Filter by user role
    if (userRole === 'sender') {
      query += ` AND b.sender_id = $${++paramCount}`;
      params.push(userId);
    } else if (userRole === 'driver') {
      const driverResult = await pool.query('SELECT id FROM drivers WHERE user_id = $1', [userId]);
      if (driverResult.rows.length > 0) {
        const result = await pool.query('SELECT * FROM bookings WHERE id = $1 AND driver_id = $2', [id, driverResult.rows[0].id]);
        booking = result.rows[0];
      }
    } else if (userRole === 'admin') {
      const result = await pool.query('SELECT * FROM bookings WHERE id = $1', [id]);
      booking = result.rows[0];
    }
    
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    
    // Check if booking can be cancelled
    if (['delivered', 'cancelled'].includes(booking.status)) {
      return res.status(400).json({ error: 'Booking cannot be cancelled' });
    }
    
    // Update booking status
    await pool.query('UPDATE bookings SET status = $1 WHERE id = $2', ['cancelled', id]);
    
    // Log status history
    await pool.query(`
      INSERT INTO booking_status_history (booking_id, status, notes)
      VALUES ($1, 'cancelled', $2)
    `, [id, reason || 'Cancelled by user']);
    
    // TODO: Emit WebSocket event
    
    res.json({ message: 'Booking cancelled successfully' });
    
  } catch (error) {
    console.error('Error cancelling booking:', error);
    res.status(500).json({ error: 'Failed to cancel booking' });
  }
});

export { router as bookingRoutes };', [userId]);
      if (driverResult.rows.length > 0) {
        query += ` AND b.driver_id = $${++paramCount}`;
        params.push(driverResult.rows[0].id);
      }
    }
    
    // Filter by status
    if (status) {
      query += ` AND b.status = $${++paramCount}`;
      params.push(status);
    }
    
    query += ' ORDER BY b.created_at DESC';
    query += ` LIMIT $${++paramCount} OFFSET $${++paramCount}`;
    params.push(parseInt(limit as string), parseInt(offset as string));
    
    const result = await pool.query(query, params);
    
    const bookings = result.rows.map(booking => ({
      id: booking.id,
      sender_id: booking.sender_id,
      driver_id: booking.driver_id,
      pickup_point: { lat: booking.pickup_lat, lng: booking.pickup_lng },
      dropoff_point: { lat: booking.dropoff_lat, lng: booking.dropoff_lng },
      pickup_address: booking.pickup_address,
      dropoff_address: booking.dropoff_address,
      distance_km: booking.distance_km,
      price: booking.price,
      status: booking.status,
      vehicle_type: booking.vehicle_type,
      scheduled_at: booking.scheduled_at,
      notes: booking.notes,
      created_at: booking.created_at
    }));
    
    res.json(bookings);
    
  } catch (error) {
    console.error('Error fetching bookings:', error);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

// Cancel booking
router.post('/:id/cancel', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const { reason } = req.body;
    
    // Check if user can cancel this booking
    let booking;
    if (userRole === 'sender') {
      const result = await pool.query('SELECT * FROM bookings WHERE id = $1 AND sender_id = $2', [id, userId]);
      booking = result.rows[0];
    } else if (userRole === 'driver') {
      const driverResult = await pool.query('SELECT id FROM drivers WHERE user_id = $1