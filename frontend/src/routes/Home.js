import React, { useContext, useEffect, useState } from "react";
import { Redirect } from "react-router-dom";

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { useCompany } from "../context/Company/CompanyContext";
import { isStrictAdmin } from "../utils/access";

// The home page: the conversations. The administrator of an installation with no active polo starts at the setup assistant, in the step
// Polos, before the rest ("Fazer depois" is remembered for the person). One whose company was never set up starts at the assistant.
// Once a polo exists, this browser remembers it and does not ask the server again.
const SEEN = "setup_polos_ok";
const seen = () => { try { return window.localStorage.getItem(SEEN) === "1"; } catch (e) { return false; } };
const remember = () => { try { window.localStorage.setItem(SEEN, "1"); } catch (e) { /* private window: it asks again */ } };

const Home = () => {
  const { user } = useContext(AuthContext);
  const { company, loaded } = useCompany();
  const admin = isStrictAdmin(user);
  const ask = admin && !seen();
  const [missing, setMissing] = useState(null);

  useEffect(() => {
    if (!ask) return undefined;
    let alive = true;
    Promise.all([api.get("/setup/status"), api.get("/me/preferences").catch(() => ({ data: {} }))])
      .then(([{ data }, { data: prefs }]) => {
        const has = !!(data && data.steps && data.steps.polos);
        if (has) remember();
        if (alive) setMissing(!has && !(prefs && prefs.polosSetupLater) && !!(data && data.steps));
      })
      .catch(() => { if (alive) setMissing(false); });
    return () => { alive = false; };
  }, [ask]);

  if (ask && missing === null) return null;
  if (ask && missing) return <Redirect to="/implantacao?passo=polos" />;
  // a company already configured (the copy saved in this browser) goes straight to the conversations, without waiting for the server
  if (!loaded && !company.configured) return null;
  return <Redirect to={!company.configured && admin ? "/implantacao" : "/tickets"} />;
};

export default Home;
