import pool from '../config/database.js';

export const getRandomAirport = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                id,
                ident,
                name,
                type,
                country,
                municipality,
                iata_code,
                icao_code
            FROM airports
            ORDER BY RANDOM()
            LIMIT 1
        `);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'No airports available.'
            });
        }

        res.status(200).json({
            airport: result.rows[0]
        });

    } catch (error) {
        console.error('Airport selection error:', error.message);

        res.status(500).json({
            message: 'Failed to retrieve an airport.'
        });
    }
};