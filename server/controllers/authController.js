import pool from '../config/database.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import jwt from 'jsonwebtoken';

export const registerUser = async (req, res) => {
    try {
        const { username, email, password } = req.body ?? {};

        // Validate input.
        if (
            typeof username !== 'string' ||
            typeof email !== 'string' ||
            typeof password !== 'string'
        ) {
            return res.status(400).json({
                message: 'Username, email and password are required.'
            });
        }

        const cleanUsername = username.trim();
        const cleanEmail = email.trim().toLowerCase();

        if (
            cleanUsername.length < 3 ||
            cleanUsername.length > 30
        ) {
            return res.status(400).json({
                message: 'Username must be between 3 and 30 characters.'
            });
        }

        if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
        ) {
            return res.status(400).json({
                message: 'Invalid email address.'
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: 'Password must contain at least 8 characters.'
            });
        }

        // Hash the password.
        const passwordHash = await hashPassword(password);

        // Create the user.
        const result = await pool.query(
            `INSERT INTO users (
                username,
                email,
                password_hash
            )
            VALUES ($1, $2, $3)
            RETURNING id, username, email, created_at`,
            [cleanUsername, cleanEmail, passwordHash]
        );

        const user = result.rows[0];

        const token = jwt.sign(
            { id: user.id },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );

        return res.status(201).json({
            message: 'Account created successfully.',
            user,
            token
        });

    } catch (error) {
        // PostgreSQL unique constraint violation.
        if (error.code === '23505') {
            return res.status(409).json({
                message: 'Username or email is already registered.'
            });
        }

        console.error('Registration error:', error.message);

        return res.status(500).json({
            message: 'Failed to register user.'
        });
    }
};

export const loginUser = async (req, res) => {
    try {
        const { username, email, password } = req.body ?? {};

        if (
            typeof username !== 'string' ||
            typeof email !== 'string' ||
            typeof password !== 'string'
        ) {
            return res.status(400).json({
                message: 'Username, email and password are required.'
            });
        }

        const cleanUsername = username.trim();
        const cleanEmail = email.trim().toLowerCase();

        // Find the user.
        const result = await pool.query(
            `SELECT id, username, email, password_hash
             FROM users
             WHERE username = $1 AND email = $2`,
            [cleanUsername, cleanEmail]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                message: 'Invalid username, email or password.'
            });
        }

        const user = result.rows[0];

        // Verify the password.
        const passwordValid = await verifyPassword(
            user.password_hash,
            password
        );

        if (!passwordValid) {
            return res.status(401).json({
                message: 'Invalid username, email or password.'
            });
        }

        // Generate JWT.
        const token = jwt.sign(
            { id: user.id },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );

        return res.status(200).json({
            message: 'Login successful.',
            token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email
            }
        });

    } catch (error) {
        console.error('Login error:', error.message);

        return res.status(500).json({
            message: 'Failed to log in.'
        });
    }
};