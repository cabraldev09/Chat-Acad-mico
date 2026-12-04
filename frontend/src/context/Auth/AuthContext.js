import React, { createContext, useMemo, useRef } from "react";

import useAuth from "../../hooks/useAuth.js";

const AuthContext = createContext();

const AuthProvider = ({ children }) => {
	const { loading, user, isAuth, handleLogin, handleLogout } = useAuth();
	// the value only changes when the login changes: every screen that reads it is not drawn again for nothing
	const handlers = useRef({});
	handlers.current = { handleLogin, handleLogout };
	const stable = useMemo(() => ({
		handleLogin: (...args) => handlers.current.handleLogin(...args),
		handleLogout: (...args) => handlers.current.handleLogout(...args),
	}), []);
	const value = useMemo(() => ({ loading, user, isAuth, ...stable }), [loading, user, isAuth, stable]);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export { AuthContext, AuthProvider };
