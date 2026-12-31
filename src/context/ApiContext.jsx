import { useCallback, useRef, useState } from 'react';

import { ApiContext } from './useApi.js';
import { apiRequest } from '../utils/api.js';

const ApiProvider = ({ children }) => {
    const [accessToken, setAccessToken] = useState(
        () => sessionStorage.getItem('accessToken')
    );

    const [refreshToken, setRefreshToken] = useState(
        () => sessionStorage.getItem('refreshToken')
    );

    const [user, setUser] = useState(() => {
        const storedUser = sessionStorage.getItem('user');

        return storedUser ? JSON.parse(storedUser) : null;
    });

    const refreshPromise = useRef(null);

    // Store authentication information.
    const storeAuth = (data) => {
        setAccessToken(data.accessToken);
        setRefreshToken(data.refreshToken);

        sessionStorage.setItem('accessToken', data.accessToken);
        sessionStorage.setItem('refreshToken', data.refreshToken);

        if (data.user) {
            setUser(data.user);

            sessionStorage.setItem(
                'user',
                JSON.stringify(data.user)
            );
        }
    };

    // Clear authentication information.
    const clearAuth = () => {
        setAccessToken(null);
        setRefreshToken(null);
        setUser(null);

        sessionStorage.removeItem('accessToken');
        sessionStorage.removeItem('refreshToken');
        sessionStorage.removeItem('user');
    };

    // Refresh access token.
    const refreshAccessToken = useCallback(async () => {
        if (refreshPromise.current) {
            return refreshPromise.current;
        }

        const currentRefreshToken =
            sessionStorage.getItem('refreshToken');

        if (!currentRefreshToken) {
            clearAuth();
            throw new Error('No refresh token available.');
        }

        refreshPromise.current = (async () => {
            try {
                const data = await apiRequest('/auth/refresh', {
                    method: 'POST',
                    body: {
                        refreshToken: currentRefreshToken
                    },
                    auth: false,
                    retry: false
                });

                storeAuth({
                    ...data,
                    user: JSON.parse(
                        sessionStorage.getItem('user')
                    )
                });

                return data.accessToken;

            } catch (error) {
                clearAuth();
                throw error;

            } finally {
                refreshPromise.current = null;
            }
        })();

        return refreshPromise.current;

    }, []);

    // General request wrapper.
    const request = (endpoint, options = {}) => {
        return apiRequest(endpoint, {
            ...options,
            refreshAccessToken
        });
    };

    // Register.
    const register = async (credentials) => {
        const data = await request('/auth/register', {
            method: 'POST',
            body: credentials,
            auth: false
        });

        storeAuth(data);

        return data;
    };

    // Login.
    const login = async (credentials) => {
        const data = await request('/auth/login', {
            method: 'POST',
            body: credentials,
            auth: false
        });

        storeAuth(data);

        return data;
    };

    // Logout.
    const logout = async () => {
        const currentRefreshToken =
            sessionStorage.getItem('refreshToken');

        try {
            if (currentRefreshToken) {
                await request('/auth/logout', {
                    method: 'POST',
                    body: {
                        refreshToken: currentRefreshToken
                    },
                    auth: false
                });
            }
        } finally {
            clearAuth();
        }
    };

    // Game session.
    const createOrResumeSession = () => {
        return request('/sessions', {
            method: 'POST'
        });
    };

    // Start round.
    const startRound = () => {
        return request('/sessions/rounds/start', {
            method: 'POST'
        });
    };

    // Submit guess.
    const submitGuess = (latitude, longitude) => {
        return request('/sessions/rounds/guess', {
            method: 'POST',
            body: { latitude, longitude }
        });
    };

    const value = {
        user,
        accessToken,
        refreshToken,

        isAuthenticated: Boolean(accessToken && user),

        register,
        login,
        logout,

        createOrResumeSession,
        startRound,
        submitGuess,

        request
    };

    return (
        <ApiContext.Provider value={value}>
            {children}
        </ApiContext.Provider>
    );
};

export default ApiProvider;