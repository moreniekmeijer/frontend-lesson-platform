import {createContext, useCallback, useEffect, useRef, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {jwtDecode} from "jwt-decode";
import axios from "axios";
import {setupAxiosInterceptors} from "../helpers/axiosConfig.js";
import Loader from '../components/loader/Loader';


export const AuthContext = createContext({});

function AuthContextProvider({children}) {
    const [auth, setAuth] = useState({
        isAuth: false,
        user: null,
        accessToken: null,
        status: 'pending',
    });
    const navigate = useNavigate();

    const logoutRef = useRef();
    const clearAuthRef = useRef();

    const clearAuth = useCallback(() => {
        setAuth({
            isAuth: false,
            user: null,
            accessToken: null,
            status: 'done',
        });
    }, []);

    clearAuthRef.current = clearAuth;

    const logout = useCallback(async () => {
        try {
            await axios.post(
                `${import.meta.env.VITE_API_URL}/auth/logout`,
                {},
                { withCredentials: true }
            );
        } catch (e) {
            console.warn("Logout API failed:", e);
        } finally {
            clearAuth();
            navigate('/inloggen');
        }
    }, [navigate, clearAuth]);

    logoutRef.current = logout;

    const authRef = useRef(auth);
    authRef.current = auth;

    useEffect(() => {
        setupAxiosInterceptors(
            () => authRef.current.accessToken,
            token => setAuth(prev => ({ ...prev, accessToken: token })),
            () => clearAuthRef.current()
        );
    }, []);

    useEffect(() => {
        async function silentLogin() {
            try {
                const response = await axios.post(
                    `${import.meta.env.VITE_API_URL}/auth/refresh`,
                    {},
                    { withCredentials: true }
                );
                login(response.data.jwt, null);
            } catch {
                setAuth({
                    isAuth: false,
                    user: null,
                    accessToken: null,
                    status: 'done',
                });
            }
        }

        silentLogin();
    }, []);

    function login(accessToken, redirectUrl) {
        const decoded = jwtDecode(accessToken);

        setAuth(prev => ({
            ...prev,
            accessToken
        }));

        void fetchUserData(decoded.sub, accessToken, redirectUrl);
    }

    async function fetchUserData(id, token, redirectUrl) {
        try {
            const response = await axios.get(`${import.meta.env.VITE_API_URL}/users/${id}`, {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                });

            const userData = response.data;

            setAuth(prev => ({
                ...prev,
                isAuth: true,
                user: {
                    id: userData.id,
                    email: userData.email,
                    fullName: userData.fullName,
                    roles: userData.authorities ?? [],
                },
                status: "done",
            }));

            if (redirectUrl) {
                navigate(redirectUrl);
            }

        } catch (e) {
            console.error(e);
            if (e.response?.status === 404 || e.response?.status === 403) {
                setAuth({
                    isAuth: false,
                    user: null,
                    accessToken: null,
                    status: 'done',
                });
            }
        }
    }

    const contextData = {
        ...auth,
        login,
        logout
    };

    return (
        <AuthContext.Provider value={contextData}>
            {auth.status === 'done' ? children : <div className="centerContainer"><Loader /></div>}
        </AuthContext.Provider>
    );
}

export default AuthContextProvider;