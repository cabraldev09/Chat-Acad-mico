import { useState, useEffect, useReducer, useContext } from "react";
import openSocket from "../../services/socket-io";
import toastError from "../../errors/toastError";

import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";

const reducer = (state, action) => {
	if (action.type === "LOAD_WHATSAPPS") {
		const whatsApps = action.payload;

		return [...whatsApps];
	}

	if (action.type === "UPDATE_WHATSAPPS") {
		const whatsApp = action.payload;
		const whatsAppIndex = state.findIndex(s => s.id === whatsApp.id);

		if (whatsAppIndex !== -1) {
			state[whatsAppIndex] = whatsApp;
			return [...state];
		} else {
			return [whatsApp, ...state];
		}
	}

	if (action.type === "UPDATE_SESSION") {
		const whatsApp = action.payload;
		const whatsAppIndex = state.findIndex(s => s.id === whatsApp.id);

		if (whatsAppIndex !== -1) {
			state[whatsAppIndex].status = whatsApp.status;
			state[whatsAppIndex].updatedAt = whatsApp.updatedAt;
			state[whatsAppIndex].qrcode = whatsApp.qrcode;
			state[whatsAppIndex].retries = whatsApp.retries;
			// since when it is in this state and when it was last tried (the warning on top uses both)
			if (whatsApp.statusSince !== undefined) state[whatsAppIndex].statusSince = whatsApp.statusSince;
			if (whatsApp.lastAttemptAt !== undefined) state[whatsAppIndex].lastAttemptAt = whatsApp.lastAttemptAt;
			// turned off on purpose (and who), gone again when it is connected
			if (whatsApp.disconnectedAt !== undefined) state[whatsAppIndex].disconnectedAt = whatsApp.disconnectedAt;
			if (whatsApp.disconnectedByName !== undefined) state[whatsAppIndex].disconnectedByName = whatsApp.disconnectedByName;
			// the reason shown under the status changes with it (and goes away when the connection is fine)
			if ("statusNote" in whatsApp) state[whatsAppIndex].statusNote = whatsApp.statusNote;
			if (whatsApp.session !== undefined) state[whatsAppIndex].session = whatsApp.session;
			return [...state];
		} else {
			return [...state];
		}
	}

	if (action.type === "DELETE_WHATSAPPS") {
		const whatsAppId = action.payload;

		const whatsAppIndex = state.findIndex(s => s.id === whatsAppId);
		if (whatsAppIndex !== -1) {
			state.splice(whatsAppIndex, 1);
		}
		return [...state];
	}

	if (action.type === "RESET") {
		return [];
	}
};

const useWhatsApps = () => {
	const [whatsApps, dispatch] = useReducer(reducer, []);
	const [loading, setLoading] = useState(true);
	// the list could not be loaded (the new Conexões screen says so, with "Tentar de novo"; before, an error looked like "no connection")
	const [error, setError] = useState(false);
	const [attempt, setAttempt] = useState(0);
	// the connections and their live updates exist only for a signed-in person: with no login (the login page) nothing is asked or opened
	const { isAuth } = useContext(AuthContext) || {};

	useEffect(() => {
		if (!isAuth) {
			dispatch({ type: "RESET" });
			setLoading(false);
			return undefined;
		}
		setLoading(true);
		setError(false);
		const fetchSession = async () => {
			try {
				const { data } = await api.get("/whatsapp/");
				dispatch({ type: "LOAD_WHATSAPPS", payload: data });
				setLoading(false);
			} catch (err) {
				setLoading(false);
				setError(true);
				toastError(err);
			}
		};
		fetchSession();
		return undefined;
	}, [isAuth, attempt]);

	useEffect(() => {
		if (!isAuth) return undefined;
		const socket = openSocket();

		socket.on("whatsapp", data => {
			if (data.action === "update") {
				dispatch({ type: "UPDATE_WHATSAPPS", payload: data.whatsapp });
			}
		});

		socket.on("whatsapp", data => {
			if (data.action === "delete") {
				dispatch({ type: "DELETE_WHATSAPPS", payload: data.whatsappId });
			}
		});

		socket.on("whatsappSession", data => {
			if (data.action === "update") {
				dispatch({ type: "UPDATE_SESSION", payload: data.session });
			}
		});

		return () => {
			socket.disconnect();
		};
	}, [isAuth]);

	// A missed live event (the socket dropped, the tab slept) must not leave a number on "Aguardando a leitura do QR Code" after the QR was read:
	// while any number is still starting (QR, pairing, opening), the list is asked again every few seconds.
	const starting = whatsApps.some(w => ["qrcode", "PAIRING", "OPENING"].includes(w.status));
	useEffect(() => {
		if (!isAuth || !starting) return undefined;
		const timer = setInterval(() => {
			api.get("/whatsapp/").then(({ data }) => dispatch({ type: "LOAD_WHATSAPPS", payload: data })).catch(() => undefined);
		}, 5000);
		return () => clearInterval(timer);
	}, [isAuth, starting]);

	return { whatsApps, loading, error, reload: () => setAttempt(n => n + 1) };
};

export default useWhatsApps;
