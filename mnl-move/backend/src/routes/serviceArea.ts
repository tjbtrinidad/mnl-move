import express from 'express';
import pool from '../config/database';
import { ServiceArea } from '../../../shared/types';

const router = express.Router();

// Get service area information
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        id,
        name,
        ST_AsGeoJSON(polygon) as polygon_geojson,
        barangays
      FROM service_area
      ORDER BY created_at DESC
      LIMIT 1
    `);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Service area not configured' });
    }
    
    const row = result.rows[0];
    const polygonData = JSON.parse(row.polygon_geojson);
    
    const serviceArea: ServiceArea = {
      id: row.id,
      name: row.name,
      polygon: polygonData.coordinates[0], // Extract coordinates from GeoJSON
      barangays: row.barangays
    };
    
    res.json(serviceArea);
    
  } catch (error) {
    console.error('Error fetching service area:', error);
    res.status(500).json({ error: 'Failed to fetch service area' });
  }
});

// Check if a point is within service area
router.get('/check', async (req, res) => {
  try {
    const { lat, lng } = req.query;
    
    if (!lat || !lng) {
      return res.status(400).json({ error: 'Latitude and longitude are required' });
    }
    
    const latitude = parseFloat(lat as string);
    const longitude = parseFloat(lng as string);
    
    if (isNaN(latitude) || isNaN(longitude)) {
      return res.status(400).json({ error: 'Invalid coordinates' });
    }
    
    const result = await pool.query(`
      SELECT point_in_service_area(ST_GeogFromText('POINT($1 $2)')) as in_service_area
    `, [longitude, latitude]);
    
    const inServiceArea = result.rows[0].in_service_area;
    
    res.json({ 
      in_service_area: inServiceArea,
      coordinates: { lat: latitude, lng: longitude }
    });
    
  } catch (error) {
    console.error('Error checking service area:', error);
    res.status(500).json({ error: 'Failed to check service area' });
  }
});

export { router as serviceAreaRoutes };