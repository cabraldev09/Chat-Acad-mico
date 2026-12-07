import React, { useState, useEffect, useReducer, useContext, useRef } from "react";
import openSocket from "../../services/socket-io";
import { setTyping } from "../../utils/typingStore";

import { makeStyles } from "@material-ui/core/styles";
import List from "@material-ui/core/List";
import Paper from "@material-ui/core/Paper";

import TicketListItem from "../TicketListItem";
import TicketsListSkeleton from "../TicketsListSkeleton";

import useTickets from "../../hooks/useTickets";
import { orderTickets } from "../TicketsManager/inboxFilters";
import { i18n } from "../../translate/i18n";
import { AuthContext } from "../../context/Auth/AuthContext";
import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import { canSeeConnections } from "../../utils/access";
import { ErrorState } from "../ui";
import { Link } from "react-router-dom";

const useStyles = makeStyles(theme => ({
	// fills the width of its container: without this the list shrank to the width of its longest message
	ticketsListWrapper: {
		position: "relative",
		display: "flex",
		flex: "1 1 auto",
		width: "100%",
		minWidth: 0,
		height: "100%",
		flexDirection: "column",
		overflow: "hidden",
	},

	ticketsList: {
		flex: 1,
		minWidth: 0,
		overflowY: "auto",
		...theme.scrollbarStyles,
	},

	ticketsListHeader: {
		color: "rgb(67, 83, 105)",
		zIndex: 2,
		backgroundColor: "white",
		borderBottom: "1px solid rgba(0, 0, 0, 0.12)",
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
	},

	ticketsCount: {
		fontWeight: "normal",
		color: "rgb(104, 121, 146)",
		marginLeft: "8px",
		fontSize: "14px",
	},

	noTicketsText: {
		textAlign: "center",
		color: theme.palette.text.secondary,
		fontSize: "14px",
		lineHeight: "1.4",
	},

	noTicketsTitle: {
		textAlign: "center",
		fontSize: "16px",
		fontWeight: "600",
		margin: "0px",
	},

	noTicketsDiv: {
		display: "flex",
		height: "100px",
		margin: 40,
		flexDirection: "column",
		alignItems: "center",
		justifyContent: "center",
	},
}));

// the same order the server gives: pinned first, then the latest activity (the time WhatsApp gives the chat, or our last message when newer), the id settles a tie
const activityOf = (t) => Math.max(t.waChatTimestamp ? new Date(t.waChatTimestamp).getTime() : 0, new Date(t.lastMessageAt || t.updatedAt || 0).getTime());
const byActivity = (a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || activityOf(b) - activityOf(a) || b.id - a.id;
// puts the ticket in its place (a message that is not newer than the last one shown never moves a chat up)
const toTop = (state, ticket, index) => {
	if (index !== -1) state.splice(index, 1, ticket);
	else state.push(ticket);
	state.sort(byActivity);
};

const reducer = (state, action) => {
	if (action.type === "SET_PINNED") {
		const { ticketId, pinned } = action.payload;
		const idx = state.findIndex(t => t.id === ticketId);
		if (idx === -1) return state;
		state[idx] = { ...state[idx], pinned };
		state.sort(byActivity);
		return [...state];
	}

	if (action.type === "LOAD_TICKETS") {
		const newTickets = action.payload;

		newTickets.forEach(ticket => {
			const ticketIndex = state.findIndex(t => t.id === ticket.id);
			if (ticketIndex !== -1) {
				state[ticketIndex] = ticket;
			} else {
				state.push(ticket);
			}
		});
		state.sort(byActivity);

		return [...state];
	}

	if (action.type === "RESET_UNREAD") {
		const ticketId = action.payload;

		const ticketIndex = state.findIndex(t => t.id === ticketId);
		if (ticketIndex !== -1) {
			// a new object: the rows are memoized and only redraw when their conversation is a different object
			state[ticketIndex] = { ...state[ticketIndex], unreadMessages: 0 };
		}

		return [...state];
	}

	if (action.type === "UPDATE_TICKET") {
		const ticket = action.payload;

		const ticketIndex = state.findIndex(t => t.id === ticket.id);
		if (ticketIndex !== -1) {
			// socket payloads do not carry this person's pin: keep what the list already knows
			const previous = state[ticketIndex];
			const merged = { ...previous, ...ticket, pinned: previous.pinned };
			// something newer happened (a reaction, a message): the conversation goes up, like WhatsApp
			toTop(state, merged, ticketIndex);
		} else {
			toTop(state, ticket, -1);
		}

		return [...state];
	}

	if (action.type === "UPDATE_TICKET_UNREAD_MESSAGES") {
		const ticket = action.payload;

		const ticketIndex = state.findIndex(t => t.id === ticket.id);
		const previous = ticketIndex !== -1 ? state[ticketIndex] : {};
		toTop(state, { ...previous, ...ticket, pinned: !!previous.pinned }, ticketIndex);

		return [...state];
	}

	if (action.type === "UPDATE_TICKET_TAGS") {
		const { ticketId, tags } = action.payload;
		const ticketIndex = state.findIndex(t => t.id === ticketId);
		if (ticketIndex !== -1) {
			state[ticketIndex] = { ...state[ticketIndex], tags };
		}
		return [...state];
	}

	if (action.type === "UPDATE_TICKET_CONTACT") {
		const contact = action.payload;
		const ticketIndex = state.findIndex(t => t.contactId === contact.id);
		if (ticketIndex !== -1) {
			state[ticketIndex] = { ...state[ticketIndex], contact };
		}
		return [...state];
	}

	if (action.type === "DELETE_TICKET") {
		const ticketId = action.payload;
		const ticketIndex = state.findIndex(t => t.id === ticketId);
		if (ticketIndex !== -1) {
			state.splice(ticketIndex, 1);
		}

		return [...state];
	}

	if (action.type === "RESET") {
		return [];
	}

	// the first page read from the server, or the last copy of this tab: the list becomes exactly this
	if (action.type === "REPLACE") {
		return [...action.payload].sort(byActivity);
	}
};

// The last list of each tab, kept while the app is open: going back to a tab shows it at once and the server's answer
// replaces it a moment later. Only lists without a typed search, and at most 30 tabs/filters.
const lastLists = new Map();
const keepList = (key, list) => {
	lastLists.delete(key);
	lastLists.set(key, list.slice(0, 60));
	if (lastLists.size > 30) lastLists.delete(lastLists.keys().next().value);
};

	const TicketsList = (props) => {
		const { status, searchParam, showAll, selectedQueueIds, updateCount, style, withUnreadMessages, groups, communities, archived, historical, everything, tagId, allQueues, attendantId, connectionId, fila, extra } =
			props;
	const classes = useStyles();
	const [pageNumber, setPageNumber] = useState(1);
	// bumped when the live connection came back after a gap: the list is read again from the start
	const [reloadKey, setReloadKey] = useState(0);
	const { user } = useContext(AuthContext);
	const listKey = searchParam ? null : JSON.stringify([user && user.id, status, showAll, selectedQueueIds, withUnreadMessages, groups, communities, archived, historical, everything, tagId, allQueues, attendantId, connectionId, fila, extra]);
	const [ticketsList, dispatch] = useReducer(reducer, null, () => (listKey && lastLists.get(listKey)) ? [...lastLists.get(listKey)] : []);
	// the links to Conexões only for whoever can open it (the management, or the owner of a QR Code number)
	const { whatsApps } = useContext(WhatsAppsContext);
	const connectionsOk = canSeeConnections(user, whatsApps);

	useEffect(() => {
		const saved = listKey && lastLists.get(listKey);
		dispatch(saved ? { type: "REPLACE", payload: saved } : { type: "RESET" });
		setPageNumber(1);
	}, [status, searchParam, dispatch, showAll, selectedQueueIds, withUnreadMessages, groups, archived, historical, everything, tagId, allQueues, attendantId, connectionId, fila, extra]);

	// With the filters of the new inbox only the server knows who belongs to the list: a live event never ADDS a conversation by itself; it
	// updates the ones already shown and asks for the first page again (quietly, a burst of events makes one request).
	const live = useRef({});
	live.current = { filtered: !!extra, list: ticketsList, page: pageNumber };
	const askAgain = useRef(null);
	useEffect(() => () => clearTimeout(askAgain.current), []);

	const { tickets, hasMore, loading, error, retry } = useTickets({
		pageNumber,
		searchParam,
		status,
		showAll,
		withUnreadMessages: withUnreadMessages ? "true" : undefined,
		groups,
		communities,
		archived: archived ? "true" : undefined,
		historical: everything ? "all" : historical ? "true" : undefined,
		queueIds: JSON.stringify(selectedQueueIds),
		tagId: tagId || undefined,
		allQueues: allQueues ? "true" : undefined,
		attendantId: attendantId || undefined,
		connectionId: connectionId || undefined,
		// the common queue: the conversations nobody attends yet of the people nobody assumed (any number, any sector)
		fila: fila ? "true" : undefined,
		reloadKey,
		extra,
	});

	useEffect(() => {
		if (!status && !searchParam && !withUnreadMessages && !groups && !communities && !archived && !historical && !everything) return;
		// the first page replaces the list (it may be the last copy of this tab); the next pages are added to it
		dispatch({
			type: pageNumber === 1 ? "REPLACE" : "LOAD_TICKETS",
			payload: tickets,
		});
	}, [tickets]);

	useEffect(() => {
		if (listKey && !loading && !error) keepList(listKey, ticketsList);
	}, [ticketsList, listKey, loading, error]);

	useEffect(() => {
		// the lists of each status join their own room: only the lists of the same status share a connection
		const socket = openSocket(status ? `tickets:${status}` : "notification");

		// "only": just groups; "exclude": private chats only
		// a group of a community has its own view: the ordinary groups list leaves it out
		const inCommunity = ticket => !!ticket.contact && (ticket.contact.kind === "community" || !!ticket.contact.parentGroupId);
		const groupOk = ticket =>
			communities === "only" ? !!ticket.isGroup && inCommunity(ticket) : groups === "only" ? !!ticket.isGroup && !inCommunity(ticket) : groups === "exclude" ? !ticket.isGroup : true;

		// archived conversations live only in their own view
		const archiveOk = ticket => !!ticket.archivedAt === !!archived;

		// the queue list holds only conversations nobody attends: one that got an attendant leaves it
		const shouldUpdateTicket = ticket => fila ? !ticket.userId && ticket.status === "pending" && !ticket.isGroup && archiveOk(ticket) : !historical && !searchParam && groupOk(ticket) && archiveOk(ticket) &&
			(!ticket.userId || ticket.userId === user?.id || showAll) &&
			(allQueues || !ticket.queueId || selectedQueueIds.indexOf(ticket.queueId) > -1) &&
			(!attendantId || ticket.userId === Number(attendantId)) &&
			(!connectionId || ticket.whatsappId === Number(connectionId));

		const notBelongsToUserQueues = ticket =>
			!fila && !allQueues && ticket.queueId && selectedQueueIds.indexOf(ticket.queueId) === -1;

		const reread = () => {
			clearTimeout(askAgain.current);
			askAgain.current = setTimeout(() => { if (live.current.page === 1) setReloadKey(k => k + 1); }, 1500);
		};
		// false: with filters, a conversation that is not on the screen is not added here (the server is asked instead)
		const mayShow = ticketId => {
			if (!live.current.filtered) return true;
			reread();
			return live.current.list.some(t => t.id === ticketId);
		};

		socket.on("connect", () => {
			if (status) {
				socket.emit("joinTickets", status);
			} else {
				socket.emit("joinNotification");
			}
		});

		// "digitando…" under the name, like WhatsApp
		socket.on("typing", data => setTyping(data.ticketId, data.from, data.kind, data.ms));

		// the chats pinned (or unpinned) on the phone's WhatsApp: the list follows without a reload
		socket.on("ticketPins", data => {
			(data.pinned || []).forEach(ticketId => dispatch({ type: "SET_PINNED", payload: { ticketId, pinned: true } }));
			(data.unpinned || []).forEach(ticketId => dispatch({ type: "SET_PINNED", payload: { ticketId, pinned: false } }));
		});

		// the phone's order changed (a chat moved while the system was not looking): the list is read again, quietly
		socket.on("ticketsReorder", () => window.dispatchEvent(new CustomEvent("socketReconnected")));

		socket.on("ticket", data => {
			if (data.action === "updateUnread") {
                dispatch({ type: withUnreadMessages === "true" ? "DELETE_TICKET" : "RESET_UNREAD", payload: data.ticketId });
			}

			if (data.action === "update" && shouldUpdateTicket(data.ticket) && mayShow(data.ticket.id)) {
				dispatch({
					type: "UPDATE_TICKET",
					payload: data.ticket,
				});
			}

			if (fila && data.action === "update" && (data.ticket.userId || data.ticket.status !== "pending")) {
				dispatch({ type: "DELETE_TICKET", payload: data.ticket.id });
			}

			if (data.action === "update" && !archiveOk(data.ticket)) {
				dispatch({ type: "DELETE_TICKET", payload: data.ticket.id });
			}

			if (data.action === "update" && notBelongsToUserQueues(data.ticket)) {
				dispatch({ type: "DELETE_TICKET", payload: data.ticket.id });
			}

			if (data.action === "delete") {
				dispatch({ type: "DELETE_TICKET", payload: data.ticketId });
			}

			if (data.action === "tags") {
				dispatch({
					type: "UPDATE_TICKET_TAGS",
					payload: { ticketId: data.ticketId, tags: data.tags },
				});
			}
		});

		socket.on("appMessage", data => {
			if (data.action === "create" && shouldUpdateTicket(data.ticket) && mayShow(data.ticket.id)) {
				dispatch({
					type: "UPDATE_TICKET_UNREAD_MESSAGES",
					payload: data.ticket,
				});
			}
		});

		socket.on("contact", data => {
			if (data.action === "update") {
				dispatch({
					type: "UPDATE_TICKET_CONTACT",
					payload: data.contact,
				});
			}
		});

		return () => {
			socket.disconnect();
		};
	}, [status, searchParam, showAll, user, selectedQueueIds, groups, communities, archived, fila, extra]);

	useEffect(() => {
		// the connection came back: the list reads what it missed, quietly (the rows stay on screen) and at most
		// once every 20 seconds, so a flaky connection never makes the list blink
		let last = 0;
		const again = () => {
			if (Date.now() - last < 20000) return;
			last = Date.now();
			setPageNumber(1);
			setReloadKey(k => k + 1);
		};
		window.addEventListener("socketReconnected", again);
		return () => window.removeEventListener("socketReconnected", again);
	}, []);

	// pins are toggled from the list item or the chat header
	useEffect(() => {
		const onPin = e => dispatch({ type: "SET_PINNED", payload: e.detail });
		window.addEventListener("ticketPinned", onPin);
		return () => window.removeEventListener("ticketPinned", onPin);
	}, []);

	useEffect(() => {
    if (typeof updateCount === "function") {
      updateCount(ticketsList.length);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketsList]);

	const loadMore = () => {
		setPageNumber(prevState => prevState + 1);
	};

	const handleScroll = e => {
		if (!hasMore || loading) return;

		const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;

		if (scrollHeight - (scrollTop + 100) < clientHeight) {
			e.currentTarget.scrollTop = scrollTop - 100;
			loadMore();
		}
	};

	return (
    <Paper
      elevation={0}
      square
      className={classes.ticketsListWrapper}
      style={style}
    >
			<Paper
				square
				name="closed"
				elevation={0}
				className={classes.ticketsList}
				onScroll={handleScroll}
			>
				<List style={{ paddingTop: 0 }}>
					{error && ticketsList.length === 0 && !loading ? (
						<ErrorState title="Não foi possível carregar as conversas." onRetry={retry} />
					) : ticketsList.length === 0 && !loading ? (
						<div className={classes.noTicketsDiv}>
							<span className={classes.noTicketsTitle}>
								{i18n.t("ticketsList.noTicketsTitle")}
							</span>
							{historical ? (
								<p className={classes.noTicketsText}>
									O histórico são as conversas que já existiam no WhatsApp quando o número foi conectado. Elas aparecem aqui sem entrar nas contagens.
									{connectionsOk && <><br /><Link to="/connections" style={{ fontWeight: 600 }}>Copiar as conversas do WhatsApp</Link></>}
								</p>
							) : props.groups === "only" ? (
								<p className={classes.noTicketsText}>
									Nenhum grupo ainda. Os grupos e comunidades do WhatsApp aparecem aqui quando o número conecta (ou ao copiar as conversas).
									{connectionsOk && <><br /><Link to="/connections" style={{ fontWeight: 600 }}>Ir para Conexões e copiar as conversas</Link></>}
								</p>
							) : (
								<p className={classes.noTicketsText}>
									{i18n.t("ticketsList.noTicketsMessage")}
								</p>
							)}
						</div>
					) : (
						<>
							{orderTickets(ticketsList, extra && extra.order).map(ticket => (
								<TicketListItem ticket={ticket} key={ticket.id} />
							))}
						</>
					)}
					{loading && (ticketsList.length === 0 || pageNumber > 1) && <TicketsListSkeleton />}
				</List>
			</Paper>
    </Paper>
	);
};

export default TicketsList;
