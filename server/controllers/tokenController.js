import pool from '../config/database.js';

import {
    generateAccessToken,
    generateRefreshToken,
    hashRefreshToken
} from '../utils/tokens.js';

export const refreshAccessToken = async (req, res) => {
    let client;
    let transactionStarted = false;

    try {
        const { refreshToken } = req.body ?? {};

        if (
            typeof refreshToken !== 'string' ||
            !refreshToken
        ) {
            return res.status(400).json({
                message: 'Refresh token is required.'
            });
        }

        const tokenHash = hashRefreshToken(refreshToken);

        client = await pool.connect();

        await client.query('BEGIN');
        transactionStarted = true;

        // Find and lock the existing refresh token.
        const result = await client.query(
            `SELECT id, user_id
             FROM refresh_tokens
             WHERE token_hash = $1
             AND revoked_at IS NULL
             AND expires_at > clock_timestamp()
             FOR UPDATE`,
            [tokenHash]
        );

        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(401).json({
                message: 'Invalid, expired or revoked refresh token.'
            });
        }

        const userId = result.rows[0].user_id;

        // Revoke the old refresh token.
        await client.query(
            `UPDATE refresh_tokens
             SET revoked_at = clock_timestamp()
             WHERE id = $1`,
            [result.rows[0].id]
        );

        // Generate replacement tokens.
        const accessToken = generateAccessToken(userId);
        const newRefreshToken = generateRefreshToken();
        const newRefreshTokenHash = hashRefreshToken(newRefreshToken);

        // Store the replacement refresh token.
        await client.query(
            `INSERT INTO refresh_tokens (
                user_id,
                token_hash,
                expires_at
            )
            VALUES ($1, $2, clock_timestamp() + INTERVAL '3 days')`,
            [userId, newRefreshTokenHash]
        );

        await client.query('COMMIT');
        transactionStarted = false;

        return res.status(200).json({
            message: 'Tokens refreshed successfully.',
            accessToken,
            refreshToken: newRefreshToken
        });

    } catch (error) {
        if (transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Rollback error:', rollbackError.message);
            }
        }

        console.error('Token refresh error:', error.message);

        return res.status(500).json({
            message: 'Failed to refresh tokens.'
        });

    } finally {
        client?.release();
    }
};

export const logout = async (req, res) => {
    try {
        const { refreshToken } = req.body ?? {};

        if (
            typeof refreshToken !== 'string' ||
            !refreshToken
        ) {
            return res.status(400).json({
                message: 'Refresh token is required.'
            });
        }

        const tokenHash = hashRefreshToken(refreshToken);

        const result = await pool.query(
            `UPDATE refresh_tokens
             SET revoked_at = clock_timestamp()
             WHERE token_hash = $1
             AND revoked_at IS NULL
             AND expires_at > clock_timestamp()
             RETURNING id`,
            [tokenHash]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                message: 'Invalid, expired or already revoked refresh token.'
            });
        }

        return res.status(200).json({
            message: 'Logged out successfully.'
        });

    } catch (error) {
        console.error('Logout error:', error.message);

        return res.status(500).json({
            message: 'Logout failed.'
        });
    }
};