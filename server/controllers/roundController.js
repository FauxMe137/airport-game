import pool from '../config/database.js';
import { point } from '@turf/helpers';
import distance from '@turf/distance';

import { calculateScore } from '../utils/scoring.js';

const ROUND_DURATION = 150;

export const startRound = async (req, res) => {
    let client;
    let transactionStarted = false;

    try {
        const userId = req.user.id;

        client = await pool.connect();

        await client.query('BEGIN');
        transactionStarted = true;

        // Find and lock the user's active session.
        const sessionResult = await client.query(
            `SELECT *
             FROM game_sessions
             WHERE user_id = $1
             AND status = 'in_progress'
             FOR UPDATE`,
            [userId]
        );

        if (sessionResult.rows.length === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(404).json({
                message: 'No active game session found.'
            });
        }

        const session = sessionResult.rows[0];

        // Check whether a round is already in progress.
        const activeRound = await client.query(
            `SELECT
                gr.id,
                gr.round_number,
                gr.started_at,
                gr.started_at + ($2 * INTERVAL '1 seconds') AS deadline_at,
                a.ident,
                a.name,
                a.type,
                a.country,
                a.municipality,
                a.iata_code,
                a.icao_code
             FROM game_rounds gr
             JOIN airports a ON gr.airport_id = a.id
             WHERE gr.session_id = $1
             AND gr.status = 'in_progress'
             FOR UPDATE OF gr`,
            [session.id, ROUND_DURATION]
        );

        if (activeRound.rows.length > 0) {
            const round = activeRound.rows[0];

            // Check whether its time limit has expired.
            const timeoutResult = await client.query(
                `UPDATE game_rounds
                 SET
                    status = 'timed_out',
                    score = 0,
                    completed_at = clock_timestamp()
                 WHERE id = $1
                 AND started_at + ($2 * INTERVAL '1 seconds') <= clock_timestamp()
                 RETURNING id`,
                [round.id, ROUND_DURATION]
            );

            // If the timer is still running, resume the existing round.
            if (timeoutResult.rows.length === 0) {
                await client.query('COMMIT');
                transactionStarted = false;

                return res.status(200).json({
                    message: 'Existing round retrieved.',
                    round
                });
            }

            // The round timed out. Count it as played.
            const updatedSession = await client.query(
                `UPDATE game_sessions
                 SET
                    rounds_played = rounds_played + 1,
                    status = CASE
                        WHEN rounds_played + 1 = 5
                        THEN 'completed'
                        ELSE status
                    END,
                    completed_at = CASE
                        WHEN rounds_played + 1 = 5
                        THEN clock_timestamp()
                        ELSE completed_at
                    END
                 WHERE id = $1
                 RETURNING *`,
                [session.id]
            );

            if (updatedSession.rows[0].status === 'completed') {
                await client.query('COMMIT');
                transactionStarted = false;

                return res.status(200).json({
                    message: 'Game session completed.',
                    session: updatedSession.rows[0]
                });
            }
        }

        // Find the next pending round.
        const pendingRound = await client.query(
            `SELECT id
             FROM game_rounds
             WHERE session_id = $1
             AND status = 'pending'
             ORDER BY round_number
             LIMIT 1
             FOR UPDATE`,
            [session.id]
        );

        if (pendingRound.rows.length === 0) {
            await client.query('COMMIT');
            transactionStarted = false;

            return res.status(409).json({
                message: 'No pending rounds available.'
            });
        }

        // Start the round and activate its timer.
        const startedRound = await client.query(
            `UPDATE game_rounds
             SET
                status = 'in_progress',
                started_at = clock_timestamp()
             WHERE id = $1
             RETURNING
                id,
                round_number,
                started_at,
                started_at + ($2 * INTERVAL '1 seconds') AS deadline_at`,
            [pendingRound.rows[0].id, ROUND_DURATION]
        );

        // Retrieve safe airport information.
        const roundDetails = await client.query(
            `SELECT
                gr.id,
                gr.round_number,
                gr.started_at,
                gr.deadline_at,
                a.ident,
                a.name,
                a.type,
                a.country,
                a.municipality,
                a.iata_code,
                a.icao_code
             FROM (
                SELECT
                    id,
                    round_number,
                    started_at,
                    started_at + ($2 * INTERVAL '1 seconds') AS deadline_at,
                    airport_id
                FROM game_rounds
                WHERE id = $1
             ) gr
             JOIN airports a ON gr.airport_id = a.id`,
            [startedRound.rows[0].id, ROUND_DURATION]
        );

        await client.query('COMMIT');
        transactionStarted = false;

        return res.status(200).json({
            message: 'Round started successfully.',
            round: roundDetails.rows[0]
        });

    } catch (error) {
        if (transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error(
                    'Rollback error:',
                    rollbackError.message
                );
            }
        }

        console.error('Round start error:', error.message);

        return res.status(500).json({
            message: 'Failed to start round.'
        });

    } finally {
        client?.release();
    }
};

export const submitGuess = async (req, res) => {
    let client;
    let transactionStarted = false;

    try {
        const userId = req.user.id;
        const { latitude, longitude } = req.body ?? {};

        // Validate submitted coordinates.
        if (
            typeof latitude !== 'number' ||
            typeof longitude !== 'number' ||
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
        ) {
            return res.status(400).json({
                message: 'Invalid coordinates.'
            });
        }

        client = await pool.connect();

        await client.query('BEGIN');
        transactionStarted = true;

        // Find and lock the user's active session.
        const sessionResult = await client.query(
            `SELECT *
             FROM game_sessions
             WHERE user_id = $1
             AND status = 'in_progress'
             FOR UPDATE`,
            [userId]
        );

        if (sessionResult.rows.length === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(404).json({
                message: 'No active game session found.'
            });
        }

        const session = sessionResult.rows[0];

        // Find and lock the active round.
        const roundResult = await client.query(
            `SELECT
                gr.id,
                gr.round_number,
                gr.started_at,
                gr.airport_id,
                a.latitude,
                a.longitude
             FROM game_rounds gr
             JOIN airports a ON gr.airport_id = a.id
             WHERE gr.session_id = $1
             AND gr.status = 'in_progress'
             FOR UPDATE OF gr`,
            [session.id]
        );

        if (roundResult.rows.length === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(404).json({
                message: 'No active round found.'
            });
        }

        const round = roundResult.rows[0];

        // Check the server-side deadline.
        const timeResult = await client.query(
            `SELECT
                clock_timestamp() AS current_time,
                started_at + ($2 * INTERVAL '1 second') AS deadline_at
             FROM game_rounds
             WHERE id = $1`,
            [round.id, ROUND_DURATION]
        );

        const { current_time, deadline_at } = timeResult.rows[0];

        if (new Date(current_time) >= new Date(deadline_at)) {
            // Timeout: award zero points.
            await client.query(
                `UPDATE game_rounds
                 SET
                    status = 'timed_out',
                    score = 0,
                    completed_at = clock_timestamp()
                 WHERE id = $1`,
                [round.id]
            );

            const updatedSession = await client.query(
                `UPDATE game_sessions
                 SET
                    rounds_played = rounds_played + 1,
                    status = CASE
                        WHEN rounds_played + 1 = 5
                        THEN 'completed'
                        ELSE status
                    END,
                    completed_at = CASE
                        WHEN rounds_played + 1 = 5
                        THEN clock_timestamp()
                        ELSE completed_at
                    END
                 WHERE id = $1
                 RETURNING *`,
                [session.id]
            );

            await client.query('COMMIT');
            transactionStarted = false;

            return res.status(409).json({
                message: 'Time expired. This round received zero points.',
                round_status: 'timed_out',
                session: updatedSession.rows[0]
            });
        }

        // Calculate distance using Turf.js.
        const guessedPoint = point([longitude, latitude]);
        const airportPoint = point([
            Number(round.longitude),
            Number(round.latitude)
        ]);

        const distanceKm = distance(
            guessedPoint,
            airportPoint,
            { units: 'kilometers' }
        );

        // Calculate the round score.
        const score = calculateScore(distanceKm);

        // Save the completed round, provided the deadline hasn't passed.
        const completedRound = await client.query(
            `UPDATE game_rounds
            SET
                guessed_latitude = $1,
                guessed_longitude = $2,
                distance_km = $3,
                score = $4,
                guessed_at = clock_timestamp(),
                completed_at = clock_timestamp(),
                status = 'completed'
            WHERE id = $5
            AND status = 'in_progress'
            AND started_at + ($6 * INTERVAL '1 second') > clock_timestamp()
            RETURNING id`,
            [
                latitude,
                longitude,
                distanceKm,
                score,
                round.id,
                ROUND_DURATION
            ]
        );

        // If the deadline passed before the update, time out the round.
        if (completedRound.rows.length === 0) {
            await client.query(
                `UPDATE game_rounds
                SET
                    status = 'timed_out',
                    score = 0,
                    completed_at = clock_timestamp()
                WHERE id = $1`,
                [round.id]
            );

            const updatedSession = await client.query(
                `UPDATE game_sessions
                SET
                    rounds_played = rounds_played + 1,
                    status = CASE
                        WHEN rounds_played + 1 = 5
                        THEN 'completed'
                        ELSE status
                    END,
                    completed_at = CASE
                        WHEN rounds_played + 1 = 5
                        THEN clock_timestamp()
                        ELSE completed_at
                    END
                WHERE id = $1
                RETURNING *`,
                [session.id]
            );

            await client.query('COMMIT');
            transactionStarted = false;

            return res.status(409).json({
                message: 'Time expired. This round received zero points.',
                round_status: 'timed_out',
                session: updatedSession.rows[0]
            });
        }

        // Update the session score and round count.
        const updatedSession = await client.query(
            `UPDATE game_sessions
             SET
                total_score = total_score + $1,
                rounds_played = rounds_played + 1,
                status = CASE
                    WHEN rounds_played + 1 = 5
                    THEN 'completed'
                    ELSE status
                END,
                completed_at = CASE
                    WHEN rounds_played + 1 = 5
                    THEN clock_timestamp()
                    ELSE completed_at
                END
             WHERE id = $2
             RETURNING *`,
            [score, session.id]
        );

        await client.query('COMMIT');
        transactionStarted = false;

        return res.status(200).json({
            message: 'Guess submitted successfully.',
            result: {
                guessed_latitude: latitude,
                guessed_longitude: longitude,
                distance_km: Number(distanceKm.toFixed(2)),
                score
            },
            session: updatedSession.rows[0]
        });

    } catch (error) {
        if (transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error(
                    'Rollback error:',
                    rollbackError.message
                );
            }
        }

        console.error('Guess submission error:', error.message);

        return res.status(500).json({
            message: 'Failed to submit guess.'
        });

    } finally {
        client?.release();
    }
};