import jwt from 'jsonwebtoken';
import { randomBytes, createHash } from 'node:crypto';

// Generate short-lived access token.
export const generateAccessToken = (userId) => {
    return jwt.sign(
        { id: userId },
        process.env.JWT_SECRET,
        { expiresIn: '30m' }
    );
};

// Generate cryptographically random refresh token.
export const generateRefreshToken = () => {
    return randomBytes(64).toString('hex');
};

// Hash refresh token before database storage.
export const hashRefreshToken = (token) => {
    return createHash('sha256')
        .update(token)
        .digest('hex');
};