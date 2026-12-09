import {createContext, useCallback, useEffect, useRef, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {jwtDecode} from "jwt-decode";
import axios from "axios";
import {refreshAccessToken, setupAxiosInterceptors} from "../helpers/axiosConfig.js";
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
    const navigateRef = useRef(navigate);
    navigateRef.current = navigate;

    const authRef = useRef(auth);
    authRef.current = auth;

    const clearAuth = useCallback(() => {
        const nextAuth = {
            isAuth: false,
            user: null,
            accessToken: null,
            status: 'done',
        };
        authRef.current = nextAuth;
        setAuth(nextAuth);
    }, []);

    const clearAuthRef = useRef(clearAuth);
    clearAuthRef.current = clearAuth;

    const updateAccessToken = useCallback((token) => {
        if (authRef.current.accessToken === token) return;
        authRef.current = {
            ...authRef.current,
            accessToken: token,
        };
        setAuth(prev => ({ ...prev, accessToken: token }));
    }, []);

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
            navigateRef.current('/inloggen');
        }
    }, [clearAuth]);

    const fetchUserData = useCallback(async (id, token, redirectUrl) => {
        try {
            const response = await axios.get(`${import.meta.env.VITE_API_URL}/users/${id}`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            const userData = response.data;
            const latestToken = authRef.current.accessToken ?? token;
            const nextAuth = {
                isAuth: true,
                user: {
                    id: userData.id,
                    email: userData.email,
                    fullName: userData.fullName,
                    roles: userData.authorities ?? [],
                },
                accessToken: latestToken,
                status: "done",
            };

            authRef.current = nextAuth;
            setAuth(nextAuth);

            if (redirectUrl) {
                navigateRef.current(redirectUrl);
            }
        } catch (e) {
            console.error(e);
            clearAuth();
        }
    }, [clearAuth]);

    const login = useCallback((accessToken, redirectUrl) => {
        const decoded = jwtDecode(accessToken);
        updateAccessToken(accessToken);
        return fetchUserData(decoded.sub, accessToken, redirectUrl);
    }, [updateAccessToken, fetchUserData]);

    useEffect(() => {
        return setupAxiosInterceptors(
            () => authRef.current.accessToken,
            updateAccessToken,
            () => clearAuthRef.current()
        );
    }, [updateAccessToken]);

    useEffect(() => {
        let isCancelled = false;

        async function silentLogin() {
            try {
                const token = await refreshAccessToken();
                if (!isCancelled) {
                    await login(token, null);
                }
            } catch {
                if (!isCancelled) {
                    clearAuth();
                }
            }
        }

        void silentLogin();

        return () => {
            isCancelled = true;
        };
    }, [login, clearAuth]);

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