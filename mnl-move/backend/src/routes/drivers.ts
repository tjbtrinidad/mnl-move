import express from 'express';
import Joi from 'joi';
import { validateRequest, authenticateToken, requireRole, AuthRequest } from '../middleware';
import pool from '../config/database';

const router = express.Router();

const statusSchema = Joi.object({
  is_online: Joi.boolean().required(),
  location: Joi.object({
    lat: Joi.number().required(),
    lng: Joi.number().required()
  }).optional()
});

const acceptBookingSchema = Joi.object({
  booking_id: Joi.string().uuid().required()
});

const updateLocationSchema = Joi.object({
  location: Joi.object({
    lat: Joi.number().required(),
    lng: Joi.number().required()
  }).required()
});

const completeBookingSchema = Joi.object({
  booking_id: Joi.string().uuid().required(),
  proof_photo_url: Joi.string().optional(),
  signature_svg: Joi.string().optional()
});

// Update driver status (online/offline)
router.post('/status', authenticateToken, requireRole(['driver']), validateRequest(statusSchema), async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const { is_online, location } = req.body;
    
    // Get driver record
    const driverResult = await pool.query('SELECT id FROM drivers WHERE user_id = $1', [userId]);
    if (driverResult.rows.length === 0) {
      return res.status(404).json({ error: 'Driver profile not found' });
    }
    
    const driverId = driverResult.rows[0].id;
    
    // Update driver status and location
    let query = 'UPDATE drivers SET is_online = $1';
    const params = [is_online];
    
    if (location && is_online) {
      query += ', location = ST_GeogFromText($2)';
      params.push(`POINT(${location.lng} ${location.lat})`);
    } else if (!is_online) {
      // Clear location when going offline
      query += ', location = NULL';
    }
    
    query += ' WHERE id = $' + (params.length + 1);
    params.push(driverId);
    
    await pool.query(query, params);
    
    // TODO: Emit WebSocket event for status update
    
    res.json({ 
      message: `Driver is now ${is_online ? 'online' : 'offline'}`,
      is_online,
      location: is_online ? location : null
    });
    
  } catch (error) {
    console.error('Error updating driver status:', error);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// Update driver location
router.post('/location', authenticateToken, requireRole(['driver']), validateRequest(updateLocationSchema), async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const { location } = req.body;
    
    // Get driver record
    const driverResult = await pool.query('SELECT id, is_online FROM drivers WHERE user_id = $1', [userId]);
    if (driverResult.rows.length === 0) {
      return res.status(404).json({ error: 'Driver profile not found' });
    }
    
    const driver = driverResult.rows[0];
    
    if (!driver.is_online) {
      return res.status(400).json({ error: 'Driver must be online to update location' });
    }
    
    // Update location
    await pool.query(
      'UPDATE drivers SET location = ST_GeogFromText($1) WHERE id = $2',
      [`POINT(${location.lng} ${location.lat})`, driver.id]
    );
    
    // TODO: Emit WebSocket event for location update
    
    res.json({ message: 'Location updated successfully', location });
    
  } catch (error) {
    console.error('Error updating driver location:', error);
    res.status(500).json({ error: 'Failed to update location' });
  }
});

// Get nearby bookings for driver
router.get('/nearby-bookings', authenticateToken, requireRole(['driver']), async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const radius = parseInt(req.query.radius as string) || 10; // km
    
    // Get driver record
    const driverResult = await pool.query(`
      SELECT id, vehicle_type, location, is_online 
      FROM drivers 
      WHERE user_id = $1
    `, [userId]);
    
    if (driverResult.rows.length === 0) {
      return res.status(404).json({ error: 'Driver profile not found' });
    }
    
    const driver = driverResult.rows[0];
    
    if (!driver.is_online || !driver.location) {
      return res.status(400).json({ error: 'Driver must be online with location to see nearby bookings' });
    }
    
    // Find nearby pending bookings
    const bookingsResult = await pool.query(`
      SELECT 
        b.*,
        ST_X(b.pickup_point::geometry) as pickup_lng,
        ST_Y(b.pickup_point::geometry) as pickup_lat,
        ST_X(b.dropoff_point::geometry) as dropoff_lng,
        ST_Y(b.dropoff_point::geometry) as dropoff_lat,
        calculate_distance_km(b.pickup_point, $1) as distance_km,
        u.name as sender_name,
        u.phone as sender_phone
      FROM bookings b
      JOIN users u ON b.sender_id = u.id
      WHERE b.status = 'pending'
        AND b.vehicle_type = $2
        AND ST_DWithin(b.pickup_point, $1, $3)
      ORDER BY b.pickup_point <-> $1
      LIMIT 10
    `, [driver.location, driver.vehicle_type, radius * 1000]);
    
    const bookings = bookingsResult.rows.map(booking => ({
      id: booking.id,
      pickup_point: { lat: booking.pickup_lat, lng: booking.pickup_lng },
      dropoff_point: { lat: booking.dropoff_lat, lng: booking.dropoff_lng },
      pickup_address: booking.pickup_address,
      dropoff_address: booking.dropoff_address,
      distance_km: booking.distance_km,
      price: booking.price,
      vehicle_type: booking.vehicle_type,
      scheduled_at: booking.scheduled_at,
      notes: booking.notes,
      created_at: booking.created_at,
      distance_to_pickup: parseFloat(booking.distance_km),
      sender: {
        name: booking.sender_name,
        phone: booking.sender_phone
      }
    }));
    
    res.json(bookings);
    
  } catch (error) {
    console.error('Error fetching nearby bookings:', error);
    res.status(500).json({ error: 'Failed to fetch nearby bookings' });
  }
});

// Accept a booking
router.post('/accept', authenticateToken, requireRole(['driver']), validateRequest(acceptBookingSchema), async (req: AuthRequest, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const userId = req.user!.id;
    const { booking_id } = req.body;
    
    // Get driver record
    const driverResult = await client.query('SELECT id, is_online FROM drivers WHERE user_id = $1', [userId]);
    if (driverResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Driver profile not found' });
    }
    
    const driver = driverResult.rows[0];
    
    if (!driver.is_online) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Driver must be online to accept bookings' });
    }
    
    // Check if booking exists and is pending
    const bookingResult = await client.query('SELECT * FROM bookings WHERE id = $1 AND status = $2', [booking_id, 'pending']);
    if (bookingResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Booking not found or already assigned' });
    }
    
    // Assign booking to driver
    await client.query(
      'UPDATE bookings SET driver_id = $1, status = $2 WHERE id = $3',
      [driver.id, 'assigned', booking_id]
    );
    
    // Log status history
    await client.query(`
      INSERT INTO booking_status_history (booking_id, status)
      VALUES ($1, 'assigned')
    `, [booking_id]);
    
    await client.query('COMMIT');
    
    // TODO: Emit WebSocket event
    
    res.json({ message: 'Booking accepted successfully', booking_id });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error accepting booking:', error);
    res.status(500).json({ error: 'Failed to accept booking' });
  } finally {
    client.release();
  }
});

// Update booking status (arrived, picked up, in transit)
router.post('/update-booking-status', authenticateToken, requireRole(['driver']), async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const { booking_id, status, location } = req.body;
    
    const validStatuses = ['driver_arrived', 'picked_up', 'in_transit'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    
    // Get driver record
    const driverResult = await pool.query('SELECT id FROM drivers WHERE user_id = $1', [userId]);
    if (driverResult.rows.length === 0) {
      return res.status(404).json({ error: 'Driver profile not found' });
    }
    
    const driverId = driverResult.rows[0].id;
    
    // Verify booking belongs to this driver
    const bookingResult = await pool.query(
      'SELECT * FROM bookings WHERE id = $1 AND driver_id = $2',
      [booking_id, driverId]
    );
    
    if (bookingResult.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found or not assigned to you' });
    }
    
    // Update booking status
    await pool.query('UPDATE bookings SET status = $1 WHERE id = $2', [status, booking_id]);
    
    // Log status history
    const locationPoint = location ? `POINT(${location.lng} ${location.lat})` : null;
    await pool.query(`
      INSERT INTO booking_status_history (booking_id, status, location)
      VALUES ($1, $2, ${locationPoint ? 'ST_GeogFromText($3)' : 'NULL'})
    `, locationPoint ? [booking_id, status, locationPoint] : [booking_id, status]);
    
    // TODO: Emit WebSocket event
    
    res.json({ message: 'Booking status updated successfully', status });
    
  } catch (error) {
    console.error('Error updating booking status:', error);
    res.status(500).json({ error: 'Failed to update booking status' });
  }
});

// Complete a booking
router.post('/complete', authenticateToken, requireRole(['driver']), validateRequest(completeBookingSchema), async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const { booking_id, proof_photo_url, signature_svg } = req.body;
    
    // Get driver record
    const driverResult = await pool.query('SELECT id FROM drivers WHERE user_id = $1', [userId]);
    if (driverResult.rows.length === 0) {
      return res.status(404).json({ error: 'Driver profile not found' });
    }
    
    const driverId = driverResult.rows[0].id;
    
    // Verify booking belongs to this driver and is in transit
    const bookingResult = await pool.query(
      'SELECT * FROM bookings WHERE id = $1 AND driver_id = $2 AND status = $3',
      [booking_id, driverId, 'in_transit']
    );
    
    if (bookingResult.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found, not assigned to you, or not in transit' });
    }
    
    // Complete booking
    await pool.query(`
      UPDATE bookings 
      SET status = $1, completed_at = CURRENT_TIMESTAMP, proof_photo_url = $2, signature_svg = $3
      WHERE id = $4
    `, ['delivered', proof_photo_url, signature_svg, booking_id]);
    
    // Log status history
    await pool.query(`
      INSERT INTO booking_status_history (booking_id, status)
      VALUES ($1, 'delivered')
    `, [booking_id]);
    
    // TODO: Emit WebSocket event
    
    res.json({ message: 'Booking completed successfully', booking_id });
    
  } catch (error) {
    console.error('Error completing booking:', error);
    res.status(500).json({ error: 'Failed to complete booking' });
  }
});

export { router as driverRoutes };