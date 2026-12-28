import pool from '../config/database.js';

export const createOrResumeSession = async (req, res) => {
    let client;
    let transactionStarted = false;

    try {
        const userId = req.user.id;
        client = await pool.connect();
        await client.query('BEGIN');
        transactionStarted = true;

        await client.query(
            'SELECT pg_advisory_xact_lock(hashtext($1))',
            [userId]
        );

        // Check for an existing active session.
        const existingSession = await client.query(
            `SELECT *
             FROM game_sessions
             WHERE user_id = $1
             AND status = 'in_progress'`,
            [userId]
        );

        if (existingSession.rows.length > 0) {
            const session = existingSession.rows[0];

            const rounds = await client.query(
                `SELECT
                    gr.id,
                    gr.round_number,
                    gr.guessed_at,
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
                 ORDER BY gr.round_number`,
                [session.id]
            );

            await client.query('COMMIT');
            transactionStarted = false;

            return res.status(200).json({
                message: 'Existing game session retrieved.',
                session,
                rounds: rounds.rows
            });
        }

        // Create a new game session.
        const newSession = await client.query(
            `INSERT INTO game_sessions (user_id)
             VALUES ($1)
             RETURNING *`,
            [userId]
        );

        const session = newSession.rows[0];

        // Select five distinct random airports.
        const airports = await client.query(
            `SELECT id
             FROM airports
             ORDER BY RANDOM()
             LIMIT 5`
        );

        if (airports.rows.length < 5) {
            throw new Error('Not enough airports available.');
        }

        // Create five game rounds.
        for (let i = 0; i < airports.rows.length; i++) {
            await client.query(
                `INSERT INTO game_rounds (
                    session_id,
                    airport_id,
                    round_number
                )
                VALUES ($1, $2, $3)`,
                [
                    session.id,
                    airports.rows[i].id,
                    i + 1
                ]
            );
        }

        // Retrieve safe round information.
        const rounds = await client.query(
            `SELECT
                gr.id,
                gr.round_number,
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
             ORDER BY gr.round_number`,
            [session.id]
        );

        await client.query('COMMIT');
        transactionStarted = false;

        return res.status(201).json({
            message: 'Game session created successfully.',
            session,
            rounds: rounds.rows
        });

    } catch (error) {
        if (transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Error rolling back transaction:', rollbackError.message);
            }
        }

        console.error('Session creation error:', error.message);

        return res.status(500).json({
            message: 'Failed to create or retrieve game session.'
        });

    } finally {
        client?.release();
    }
};