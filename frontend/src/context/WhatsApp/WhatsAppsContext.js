import React, { createContext, useMemo } from "react";

import useWhatsApps from "../../hooks/useWhatsApps";

const WhatsAppsContext = createContext();

const WhatsAppsProvider = ({ children }) => {
	const { loading, whatsApps, error, reload } = useWhatsApps();
	const value = useMemo(() => ({ whatsApps, loading, error, reload }), [whatsApps, loading, error]); // eslint-disable-line react-hooks/exhaustive-deps

	return <WhatsAppsContext.Provider value={value}>{children}</WhatsAppsContext.Provider>;
};

export { WhatsAppsContext, WhatsAppsProvider };
