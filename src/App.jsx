import { BrowserRouter, Routes, Route } from 'react-router-dom';

import ApiProvider from './context/ApiContext.jsx';

import Home from './pages/Home.jsx';
import Auth from './pages/Auth.jsx';
import Game from './pages/Game.jsx';
import Results from './pages/Results.jsx';

function App() {
    return (
        <ApiProvider>
            <BrowserRouter>
                <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/auth" element={<Auth />} />
                    <Route path="/game" element={<Game />} />
                    <Route path="/results" element={<Results />} />
                </Routes>
            </BrowserRouter>
        </ApiProvider>
    );
}

export default App;