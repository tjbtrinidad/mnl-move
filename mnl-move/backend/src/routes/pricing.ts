import express from 'express';
import Joi from 'joi';
import { validateRequest, authenticateToken } from '../middleware';
import pool from '../config/database';
import { QuoteRequest, QuoteResponse, PeakRule } from '../../../shared/types';

const router = express.Router();

const quoteSchema = Joi.object({
  pickup: Joi.object({
    lat: Joi.number().required(),
    lng: Joi.number().required()
  }).required(),
  dropoff: Joi.object({
    lat: Joi.number().required(),
    lng: Joi.number().required()
  }).required(),
  vehicle_type: Joi.string().valid('motorcycle', 'tricycle', 'sedan', 'van').required(),
  scheduled_at: Joi.date().optional()
});

// Calculate distance using PostGIS
async function calculateDistance(pickup: { lat: number; lng: number }, dropoff: { lat: number; lng: number }): Promise<number> {
  const result = await pool.query(`
    SELECT calculate_distance_km(
      ST_GeogFromText('POINT($1 $2)'),
      ST_GeogFromText('POINT($3 $4)')
    ) as distance_km
  `, [pickup.lng, pickup.lat, dropoff.lng, dropoff.lat]);
  
  return parseFloat(result.rows[0].distance_km);
}

// Check if points are in service area
async function checkServiceArea(pickup: { lat: number; lng: number }, dropoff: { lat: number; lng: number }): Promise<boolean> {
  const result = await pool.query(`
    SELECT 
      point_in_service_area(ST_GeogFromText('POINT($1 $2)')) as pickup_valid,
      point_in_service_area(ST_GeogFromText('POINT($3 $4)')) as dropoff_valid
  `, [pickup.lng, pickup.lat, dropoff.lng, dropoff.lat]);
  
  const { pickup_valid, dropoff_valid } = result.rows[0];
  return pickup_valid && dropoff_valid;
}

// Calculate peak multiplier
function calculatePeakMultiplier(peakRules: PeakRule[], scheduledAt?: Date): number {
  const targetTime = scheduledAt || new Date();
  const dayOfWeek = targetTime.getDay();
  const timeStr = targetTime.toTimeString().slice(0, 5); // HH:mm format
  
  let maxMultiplier = 1.0;
  
  for (const rule of peakRules) {
    if (!rule.days.includes(dayOfWeek)) continue;
    
    // Handle overnight time ranges
    let inTimeRange = false;
    if (rule.start_time <= rule.end_time) {
      inTimeRange = timeStr >= rule.start_time && timeStr <= rule.end_time;
    } else {
      // Overnight range (e.g., 22:00 to 06:00)
      inTimeRange = timeStr >= rule.start_time || timeStr <= rule.end_time;
    }
    
    if (inTimeRange) {
      maxMultiplier = Math.max(maxMultiplier, rule.multiplier);
    }
  }
  
  return maxMultiplier;
}

// Get pricing quote
router.get('/quote', async (req, res) => {
  try {
    const { pickup, dropoff, vehicle_type, scheduled_at } = req.query;
    
    if (!pickup || !dropoff || !vehicle_type) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }
    
    const pickupCoords = (pickup as string).split(',').map(Number);
    const dropoffCoords = (dropoff as string).split(',').map(Number);
    
    if (pickupCoords.length !== 2 || dropoffCoords.length !== 2) {
      return res.status(400).json({ error: 'Invalid coordinates format' });
    }
    
    const pickupPoint = { lat: pickupCoords[0], lng: pickupCoords[1] };
    const dropoffPoint = { lat: dropoffCoords[0], lng: dropoffCoords[1] };
    
    // Check service area
    const inServiceArea = await checkServiceArea(pickupPoint, dropoffPoint);
    if (!inServiceArea) {
      return res.status(400).json({ 
        error: 'Service not available in this area',
        message: 'We currently only serve San Miguel, Bulacan'
      });
    }
    
    // Calculate distance
    const distanceKm = await calculateDistance(pickupPoint, dropoffPoint);
    
    // Get pricing rules
    const pricingResult = await pool.query('SELECT * FROM pricing ORDER BY created_at DESC LIMIT 1');
    const pricing = pricingResult.rows[0];
    
    if (!pricing) {
      return res.status(500).json({ error: 'Pricing configuration not found' });
    }
    
    // Calculate base pricing
    const baseFare = pricing.base_fare;
    const distanceFare = distanceKm * pricing.per_km;
    let totalPrice = baseFare + distanceFare;
    
    // Apply minimum fare
    totalPrice = Math.max(totalPrice, pricing.min_fare);
    
    // Calculate peak multiplier
    const scheduledDate = scheduled_at ? new Date(scheduled_at as string) : undefined;
    const peakMultiplier = calculatePeakMultiplier(pricing.peak_rules, scheduledDate);
    
    // Apply peak pricing
    if (peakMultiplier > 1) {
      totalPrice *= peakMultiplier;
    }
    
    // Apply fare cap
    totalPrice = Math.min(totalPrice, pricing.cap);
    
    // Round to 2 decimal places
    totalPrice = Math.round(totalPrice * 100) / 100;
    
    // Estimate duration (rough calculation: 30 km/h average speed + 5 min pickup time)
    const estimatedDuration = Math.round((distanceKm / 30) * 60) + 5;
    
    const response: QuoteResponse = {
      distance_km: distanceKm,
      base_fare: baseFare,
      distance_fare: distanceFare,
      peak_multiplier: peakMultiplier,
      total_price: totalPrice,
      estimated_duration: estimatedDuration
    };
    
    res.json(response);
  } catch (error) {
    console.error('Error calculating quote:', error);
    res.status(500).json({ error: 'Failed to calculate quote' });
  }
});

// Get current pricing (admin only)
router.get('/', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM pricing ORDER BY created_at DESC LIMIT 1');
    res.json(result.rows[0] || null);
  } catch (error) {
    console.error('Error fetching pricing:', error);
    res.status(500).json({ error: 'Failed to fetch pricing' });
  }
});

export { router as pricingRoutes };