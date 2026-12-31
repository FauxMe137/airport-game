import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useApi } from '../context/useApi.js';
import favicon from '../assets/aeroguess-favicon.png';

import '../styles/Auth.css';

const Auth = () => {
    const { login, register } = useApi();
    const navigate = useNavigate();

    const [isRegistering, setIsRegistering] = useState(false);

    const [formData, setFormData] = useState({
        username: '',
        email: '',
        password: ''
    });

    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleChange = (event) => {
        const { name, value } = event.target;

        setFormData((previous) => ({
            ...previous,
            [name]: value
        }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        setError('');
        setLoading(true);

        try {
            if (isRegistering) {
                await register(formData);
            } else {
                await login(formData);
            }

            navigate('/');

        } catch (error) {
            setError(error.message);

        } finally {
            setLoading(false);
        }
    };

    const toggleForm = () => {
        setIsRegistering((previous) => !previous);
        setError('');
    };

    return (
        <main className="auth-page">
            <section className="auth-card">

                <header className="auth-header">
                    <img
                        src={favicon}
                        alt="AeroGuess"
                        className="auth-logo"
                    />

                    <h1>AeroGuess</h1>

                    <p>
                        {isRegistering
                            ? 'Join the journey. Test your geographical knowledge.'
                            : 'Welcome back. Ready for another round?'}
                    </p>
                </header>

                <form className="auth-form" onSubmit={handleSubmit}>

                    <h2>
                        {isRegistering ? 'Create an account' : 'Sign in'}
                    </h2>

                    <div className="auth-field">
                        <label htmlFor="username">Username</label>

                        <input
                            id="username"
                            name="username"
                            type="text"
                            value={formData.username}
                            onChange={handleChange}
                            required
                        />
                    </div>

                    <div className="auth-field">
                        <label htmlFor="email">Email</label>

                        <input
                            id="email"
                            name="email"
                            type="email"
                            value={formData.email}
                            onChange={handleChange}
                            required
                        />
                    </div>

                    <div className="auth-field">
                        <label htmlFor="password">Password</label>

                        <input
                            id="password"
                            name="password"
                            type="password"
                            value={formData.password}
                            onChange={handleChange}
                            required
                        />
                    </div>

                    {error && (
                        <p className="auth-error">{error}</p>
                    )}

                    <button
                        type="submit"
                        className="auth-submit"
                        disabled={loading}
                    >
                        {loading
                            ? 'Please wait...'
                            : isRegistering
                                ? 'Create account'
                                : 'Sign in'}
                    </button>

                </form>

                <footer className="auth-footer">
                    <span>
                        {isRegistering
                            ? 'Already have an account?'
                            : "Don't have an account?"}
                    </span>

                    <button
                        type="button"
                        onClick={toggleForm}
                    >
                        {isRegistering ? 'Sign in' : 'Register'}
                    </button>
                </footer>

            </section>
        </main>
    );
};

export default Auth;