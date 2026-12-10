import {useContext, useEffect, useState} from "react";
import Loader from "../../components/loader/Loader";

import Button from "../../components/button/Button.jsx";
import styles from "./UserManagementPage.module.css";
import {formatRoles} from "../../helpers/formatRole.js";
import {AuthContext} from "../../context/AuthContext.jsx";
import useApiRequest from "../../hooks/useApiRequest.js";

const GROUP_OPTIONS = [
    { label: "Groep 1", value: "ROLE_GROUP_1" },
    { label: "Groep 2", value: "ROLE_GROUP_2" },
];

function UserManagementPage() {
    const {user: loggedInUser} = useContext(AuthContext);
    const [users, setUsers] = useState([]);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [updatingUserId, setUpdatingUserId] = useState(null);
    const { executeRequest } = useApiRequest();

    useEffect(() => {
        void fetchUsers();
    }, []);

    async function fetchUsers({ showLoader = true, clearError = true } = {}) {
        try {
            if (showLoader) {
                setLoading(true);
            }
            if (clearError) {
                setError(null);
            }
            const response = await executeRequest("get", `${import.meta.env.VITE_API_URL}/users`);
            if (response?.data) {
                setUsers(response.data);
            } else {
                setError("Kon gebruikers niet ophalen.");
            }
        } catch (error) {
            console.error(error);
            setError("Kon gebruikers niet ophalen.");
        } finally {
            if (showLoader) {
                setLoading(false);
            }
        }
    }

    function updateAuthority(userId, authority, shouldAdd) {
        return shouldAdd
            ? executeRequest(
                "post",
                `${import.meta.env.VITE_API_URL}/users/${userId}/authorities`,
                { authority }
            )
            : executeRequest(
                "delete",
                `${import.meta.env.VITE_API_URL}/users/${userId}/authorities/${authority}`
            );
    }

    async function handleGroupToggle(user, groupAuthority) {
        const hasGroup = user.authorities.includes(groupAuthority);
        const isAdmin = user.authorities.includes("ROLE_ADMIN");
        const hasGuest = user.authorities.includes("ROLE_GUEST");

        setUpdatingUserId(user.id);
        setError(null);

        try {
            const primaryResponse = await updateAuthority(user.id, groupAuthority, !hasGroup);
            if (!primaryResponse) {
                setError("Kon groep niet aanpassen.");
                return;
            }

            if (!hasGroup && hasGuest) {
                const guestResponse = await updateAuthority(user.id, "ROLE_GUEST", false);
                if (!guestResponse) {
                    setError("Kon gastrol niet verwijderen.");
                }
            } else if (hasGroup) {
                const hasRemainingGroup = GROUP_OPTIONS.some(
                    group => group.value !== groupAuthority && user.authorities.includes(group.value)
                );
                if (!hasRemainingGroup && !isAdmin && !hasGuest) {
                    const guestResponse = await updateAuthority(user.id, "ROLE_GUEST", true);
                    if (!guestResponse) {
                        setError("Kon gastrol niet toekennen.");
                    }
                }
            }
        } catch (error) {
            console.error(error);
            setError("Kon groep niet aanpassen.");
        } finally {
            await fetchUsers({ showLoader: false, clearError: false });
            setUpdatingUserId(null);
        }
    }

    async function handleAdminToggle(user) {
        const isAdmin = user.authorities.includes("ROLE_ADMIN");
        const hasGuest = user.authorities.includes("ROLE_GUEST");
        const hasAnyGroup = GROUP_OPTIONS.some(group => user.authorities.includes(group.value));

        setUpdatingUserId(user.id);
        setError(null);

        try {
            const response = await updateAuthority(user.id, "ROLE_ADMIN", !isAdmin);
            if (!response) {
                setError("Kon rol niet aanpassen.");
                return;
            }

            if (isAdmin && !hasAnyGroup && !hasGuest) {
                const guestResponse = await updateAuthority(user.id, "ROLE_GUEST", true);
                if (!guestResponse) {
                    setError("Kon gastrol niet toekennen.");
                }
            }
        } catch (error) {
            console.error(error);
            setError("Kon rol niet aanpassen.");
        } finally {
            await fetchUsers({ showLoader: false, clearError: false });
            setUpdatingUserId(null);
        }
    }

    async function deleteUser(userId) {
        try {
            const response = await executeRequest(
                "delete",
                `${import.meta.env.VITE_API_URL}/users/${userId}`
            );
            if (!response) {
                setError("Gebruiker verwijderen mislukt.");
                return;
            }
            setUsers(prev => prev.filter(user => user.id !== userId));
        } catch (error) {
            console.error(error);
            setError("Gebruiker verwijderen mislukt.");
        }
    }

    const numberOfAdmins = users.filter(user =>
        user.authorities.includes('ROLE_ADMIN')
    ).length;

    return (
        <section className="leftContainer">
            <h2>Gebruikersbeheer</h2>
            <div className={styles.tableContainer}>
                {loading && <Loader message="Gebruikers worden geladen..." />}
                {error && <p className={styles.errorMessage}>{error}</p>}
                {!loading && users.length > 0 && (
                    <table className={styles.userTable}>
                        <thead>
                        <tr>
                            <th>Naam</th>
                            <th>Email</th>
                            <th>Rollen</th>
                            <th>Groepen</th>
                            <th>Acties</th>
                        </tr>
                        </thead>
                        <tbody>
                        {users
                            .slice()
                            .sort((a, b) => a.fullName.localeCompare(b.fullName))
                            .map(user => {
                            const isAdmin = user.authorities.includes('ROLE_ADMIN');
                            const isOnlyAdmin = isAdmin && numberOfAdmins === 1;
                            const isCurrentUser = user.id === loggedInUser.id;
                            const isUpdatingUser = updatingUserId === user.id;

                            return (
                                <tr key={user.id}>
                                    <td>{user.fullName}</td>
                                    <td>{user.email}</td>
                                    <td>{formatRoles(user.authorities)}</td>
                                    <td>
                                        {!isAdmin && (
                                            <div className={styles.groupOptions}>
                                                {GROUP_OPTIONS.map(group => {
                                                    const hasGroup = user.authorities.includes(group.value);

                                                    return (
                                                        <label key={group.value} className={styles.groupOption}>
                                                            <input
                                                                type="checkbox"
                                                                checked={hasGroup}
                                                                disabled={isUpdatingUser}
                                                                onChange={() => handleGroupToggle(user, group.value)}
                                                            />
                                                            {group.label}
                                                        </label>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </td>
                                    <td>
                                        <div className={styles.actions}>
                                            <Button
                                                variant="secondary"
                                                onClick={() => handleAdminToggle(user)}
                                                disabled={isOnlyAdmin || isCurrentUser || isUpdatingUser}
                                            >
                                                {isAdmin ? "Ontneem Admin" : "Maak Admin"}
                                            </Button>
                                            <Button
                                                variant="danger"
                                                onClick={() => deleteUser(user.id)}
                                                disabled={isOnlyAdmin || isCurrentUser || isUpdatingUser}
                                            >
                                                Verwijder
                                            </Button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        </tbody>
                    </table>
                )}
            </div>
        </section>
    );
}

export default UserManagementPage;
