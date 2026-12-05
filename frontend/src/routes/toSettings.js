import React from "react";
import { Redirect, useLocation } from "react-router-dom";

// The lists that were pages of their own (people, polos, queues, tags, the CRM lists, API) now open beside the menu of Configurações;
// old links and bookmarks arrive at the same item, with the rest of their query.
const toSettings = (secao) => {
  const ToSettings = () => {
    const { search } = useLocation();
    const rest = new URLSearchParams(search);
    rest.delete("secao");
    const more = rest.toString();
    return <Redirect to={`/configuracoes?secao=${secao}${more ? `&${more}` : ""}`} />;
  };
  return ToSettings;
};

export default toSettings;
