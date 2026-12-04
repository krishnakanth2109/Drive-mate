import express, { Router } from 'express';
import auth from '../middleware/auth.js';
import { rateLimiter } from '../middleware/rateLimitMiddleware.js';
import {
  autocompleteLocations,
  getLocationDetails,
  reverseGeocodeLocation,
  proxyMapTile,
} from '../controllers/locationController.js';

const router: Router = express.Router();

export const locationRateLimiter = rateLimiter({
  windowSeconds: 60,
  maxRequests: 90,
  message: 'Too many location search requests. Please wait a moment and try again.',
});

router.get('/autocomplete', auth, locationRateLimiter, autocompleteLocations);
router.get('/details/:placeId', auth, locationRateLimiter, getLocationDetails);
router.get('/details', auth, locationRateLimiter, getLocationDetails);
router.get('/reverse-geocode', auth, locationRateLimiter, reverseGeocodeLocation);
router.get('/tile/:provider/:z/:x/:y', proxyMapTile);

export default router;
