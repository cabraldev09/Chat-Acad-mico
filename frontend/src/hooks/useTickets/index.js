import { useState, useEffect, useRef } from "react";
import toastError from "../../errors/toastError";

import api from "../../services/api";

const useTickets = ({
    searchParam,
    pageNumber,
    status,
    date,
    showAll,
    queueIds,
    withUnreadMessages,
    groups,
    communities,
    archived,
    historical,
    tagId,
    reloadKey,
    allQueues,
    attendantId,
    connectionId,
    fila,
    // the filters of the new inbox (ui_v2_caixa); undefined when none is on
    extra,
}) => {
    const [loading, setLoading] = useState(true);
    const [hasMore, setHasMore] = useState(false);
    const [tickets, setTickets] = useState([]);
    const [count, setCount] = useState(0);
    // a failed load is told apart from an empty inbox; retry() asks again
    const [error, setError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    // only the typed search waits for the person to stop typing; the first load, a tab, a page or a filter asks at once
    const lastSearch = useRef(searchParam);

    useEffect(() => {
        setLoading(true);
        setError(false);
        const typing = lastSearch.current !== searchParam;
        lastSearch.current = searchParam;
        // an older answer that arrives after the tab changed must not replace the list of the tab on screen
        let current = true;
        const delayDebounceFn = setTimeout(() => {
            const fetchTickets = async() => {
                try {
                    const { data } = await api.get("/tickets", {
                        params: {
                            searchParam,
                            pageNumber,
                            status,
                            date,
                            showAll,
                            queueIds,
                            withUnreadMessages,
                            groups,
                            communities,
                            archived,
                            historical,
                            tagId,
                            allQueues,
                            attendantId,
                            connectionId,
                            fila,
                            ...(extra || {}),
                        },
                    })
                    if (!current) return
                    setTickets(data.tickets)

                    setHasMore(data.hasMore)
                    setCount(data.count)
                    setLoading(false)
                } catch (err) {
                    if (!current) return
                    setLoading(false)
                    setError(true)
                    toastError(err)
                }
            }

            fetchTickets()
        }, typing ? 400 : 0)
        return () => { current = false; clearTimeout(delayDebounceFn) }
    }, [
        searchParam,
        pageNumber,
        status,
        date,
        showAll,
        queueIds,
        withUnreadMessages,
        groups,
        archived,
        historical,
        tagId,
        reloadKey,
        allQueues,
        attendantId,
        connectionId,
        fila,
        extra,
        attempt,
    ])

    return { tickets, loading, hasMore, count, error, retry: () => setAttempt((n) => n + 1) };
};

export default useTickets;