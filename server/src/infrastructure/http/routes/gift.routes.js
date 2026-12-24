import express from 'express';
import rateLimit from 'express-rate-limit';
import { claimGift, adminListGifts } from '../controllers/GiftController.js';

const router = express.Router();
const claimLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Demasiados intentos. Prueba en un rato.' } });

router.post('/', claimLimiter, claimGift);
router.get('/admin/list', adminListGifts);

export default router;
