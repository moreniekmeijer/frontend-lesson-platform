import { useContext } from 'react';
import { Navigate } from 'react-router-dom';
import {AuthContext} from "../context/AuthContext.jsx";

function AdminRoute({ element }) {
    const { isAuth, user } = useContext(AuthContext);

    if (!isAuth) {
        return <Navigate to="/inloggen" />;
    }

    if (!user.roles.includes("ROLE_ADMIN")) {
        return <Navigate to="/" />;
    }

    return element;
}

export default AdminRoute;
