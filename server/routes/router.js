import { Router } from 'express';
import { getRandomAirport } from '../controllers/airportController.js';
import { createOrResumeSession } from '../controllers/sessionController.js';
import { startRound } from '../controllers/roundController.js';
import { submitGuess } from '../controllers/roundController.js'
import { registerUser, loginUser } from '../controllers/authController.js';
import { authenticateToken } from '../middleware/authenticateToken.js';

const router = Router();

router.get('/', (req, res) => {
    res.json({
        message: 'AeroGuess API is running!'
    });
});

// --- Airport Routes --- 
router.get('/airports/random', getRandomAirport);

// --- Round and Session Routes
router.post('/sessions', authenticateToken, createOrResumeSession);
router.post('/sessions/rounds/start', authenticateToken, startRound);
router.post('/sessions/rounds/guess', authenticateToken, submitGuess);

// --- Authentication Routes ---
router.post('/auth/register', registerUser);
router.post('/auth/login', loginUser);

export default router;