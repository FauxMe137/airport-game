import { Router } from 'express';
import { getRandomAirport } from '../controllers/airportController.js';
import { createOrResumeSession } from '../controllers/sessionController.js';
import { startRound } from '../controllers/roundController.js';
import { submitGuess } from '../controllers/roundController.js'

const router = Router();

router.get('/', (req, res) => {
    res.json({
        message: 'AeroGuess API is running!'
    });
});

// --- Airport Routes --- 
router.get('/airports/random', getRandomAirport);

// --- Round and Session Routes
router.post('/sessions', createOrResumeSession);
router.post('/sessions/rounds/start', startRound);
router.post('/sessions/rounds/guess', submitGuess);

export default router;