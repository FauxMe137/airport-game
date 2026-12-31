const API_URL = import.meta.env.VITE_API_URL;

export const apiRequest = async (
    endpoint,
    {
        method = 'GET',
        body,
        auth = true,
        retry = true,
        refreshAccessToken
    } = {}
) => {
    const headers = {};

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    if (auth) {
        const token = sessionStorage.getItem('accessToken');

        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }
    }

    const response = await fetch(`${API_URL}${endpoint}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });

    const data = await response.json();

    // Attempt token refresh if authentication fails.
    if (response.status === 401 && auth && retry) {
        if (!refreshAccessToken) {
            throw new Error('Authentication failed.');
        }

        await refreshAccessToken();

        return apiRequest(endpoint, {
            method,
            body,
            auth,
            retry: false,
            refreshAccessToken
        });
    }

    if (!response.ok) {
        throw new Error(data.message || 'API request failed.');
    }

    return data;
};