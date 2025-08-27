import express from 'express';
import jwt from 'jsonwebtoken';
import Joi from 'joi';
import { validateRequest } from '../middleware';
import pool from '../config/database';
import { AuthResponse, OTPRequest, LoginRequest } from '../../../shared/types';

const router = express.Router();

const otpSchema = Joi.object({
  phone: Joi.string().pattern(/^\+639\d{9}$/).required()
});

const loginSchema = Joi.object({
  phone: Joi.string().pattern(/^\+639\d{9}$/).required(),
  otp: Joi.string().length(6).required()
});

// Mock OTP storage (in production, use Redis)
const otpStore = new Map<string, { otp: string; expires: number }>();

// Send OTP (mock implementation)
router.post('/otp', validateRequest(otpSchema), async (req, res) => {
  try {
    const { phone }: OTPRequest = req.body;
    
    // Generate mock OTP
    const otp = '123456'; // In production: Math.floor(100000 + Math.random() * 900000).toString()
    const expires = Date.now() + 5 * 60 * 1000; // 5 minutes
    
    otpStore.set(phone, { otp, expires });
    
    // In production: Send SMS via provider (Twilio, etc.)
    console.log(`📱 OTP for ${phone}: ${otp}`);
    
    res.json({ 
      message: 'OTP sent successfully',
      // Only include in development
      ...(process.env.NODE_ENV === 'development' && { otp })
    });
  } catch (error) {
    console.error('Error sending OTP:', error);
    res.status(500).json({ error: 'Failed to send OTP' });
  }
});

// Login with OTP
router.post('/login', validateRequest(loginSchema), async (req, res) => {
  try {
    const { phone, otp }: LoginRequest = req.body;
    
    // Verify OTP
    const storedOTP = otpStore.get(phone);
    if (!storedOTP || storedOTP.expires < Date.now()) {
      return res.status(400).json({ error: 'OTP expired or invalid' });
    }
    
    if (storedOTP.otp !== otp) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }
    
    // Clear used OTP
    otpStore.delete(phone);
    
    // Find or create user
    let userResult = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
    
    if (userResult.rows.length === 0) {
      // Create new sender user
      userResult = await pool.query(`
        INSERT INTO users (role, name, phone) 
        VALUES ('sender', 'New User', $1) 
        RETURNING *
      `, [phone]);
    }
    
    const user = userResult.rows[0];
    
    // Get driver info if user is a driver
    let driver = null;
    if (user.role === 'driver') {
      const driverResult = await pool.query(`
        SELECT * FROM drivers WHERE user_id = $1
      `, [user.id]);
      driver = driverResult.rows[0] || null;
    }
    
    // Generate JWT
    const token = jwt.sign(
      { userId: user.id, role: user.role },
      process.env.JWT_SECRET!,
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );
    
    const response: AuthResponse = {
      user: {
        id: user.id,
        role: user.role,
        name: user.name,
        phone: user.phone,
        email: user.email,
        created_at: user.created_at
      },
      driver,
      token
    };
    
    res.json(response);
  } catch (error) {
    console.error('Error logging in:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

export { router as authRoutes };