import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import axios from "axios";

import { getBackendUrl } from "../../config";
import { setAppTz } from "../../utils/appTime";
import { applyBrandIcon } from "../../utils/brandIcon";

// The company of this installation (backend helpers/Company): name, brand, contacts and time zone. Read once when the app opens, with no
// login (the login page shows the brand too), and kept in this browser so the next opening shows the brand at once. An installation that
// was never configured has no brand of anybody: the screens show neutral texts and the setup assistant.
const STORAGE_KEY = "company";
const EMPTY = { configured: false, name: "", legalName: "", cnpj: "", footer: "", color: "", colorAccent: "", supportEmail: "", supportPhone: "", socialInstagram: "", socialFacebook: "", socialLinkedin: "", article: "", timezone: "", logo: "", mecRules: false, legacy: false, modules: null, uiV2: null };

const fromStorage = () => {
  try { const v = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null"); return v && typeof v === "object" ? { ...EMPTY, ...v } : null; } catch (e) { return null; }
};

// the company as last read, for code outside React (the affiliate art draws on a canvas)
let latest = null;
export const currentCompany = () => latest || fromStorage() || EMPTY;

export const CompanyContext = createContext({ company: EMPTY, loaded: false, reload: () => Promise.resolve() });

// the color of the brand on the parts of the screens drawn with CSS variables (the MUI theme reads company.color itself)
const applyColor = (color) => {
  const root = document.documentElement;
  if (color) root.style.setProperty("--company-brand", color);
  else root.style.removeProperty("--company-brand");
  // the tab icon in the same color
  applyBrandIcon(color);
};

export const CompanyProvider = ({ children }) => {
  const [company, setCompany] = useState(() => {
    const saved = fromStorage();
    if (saved && saved.timezone) setAppTz(saved.timezone);
    return saved || EMPTY;
  });
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      // a plain client: no login is needed, and the public pages (course, affiliate) do not load the one of the system
      const { data } = await axios.create({ baseURL: getBackendUrl() }).get("/company/public");
      const next = { ...EMPTY, ...(data || {}) };
      setAppTz(next.timezone);
      latest = next;
      setCompany(next);
      try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch (e) { /* private window */ }
    } catch (e) {
      // the server could not be reached: the brand saved in this browser stays
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { applyColor(company.color); }, [company.color]);

  const value = useMemo(() => ({ company, loaded, reload }), [company, loaded, reload]);
  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
};

export const useCompany = () => useContext(CompanyContext);

// the address of the uploaded logo (GET /company/logo); a version in the address makes the browser read a new one after a change
export const companyLogoUrl = (company) => {
  const base = String(getBackendUrl() || "").replace(/\/$/, "");
  return `${base}/company/logo?v=${encodeURIComponent(`${company.logo}-${company.name}`)}`;
};

// the name to show where the brand goes (an installation not configured yet: the name of the product), and the line of the footer
export const brandName = (company) => (company && company.name) || "Plataforma Ingressa";
export const brandFooter = (company) => [brandName(company), company && company.footer].filter(Boolean).join(" · ");
