import { useContext, useEffect, useState } from "react";

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { isStrictAdmin } from "../utils/access";
import useUiV2 from "./useUiV2";

// T16: quem é o dono da revenda (GET /revenda/acesso responde só sobre quem pergunta). Só o administrador pergunta, e só com a chave
// ui_v2_revenda ligada. `owner`: null enquanto pergunta; o menu e a área só aparecem com true. As rotas da revenda conferem tudo de novo.
const useResellerOwner = () => {
  const { user } = useContext(AuthContext) || {};
  const v2 = useUiV2("revenda");
  const ask = v2 && isStrictAdmin(user);
  const [owner, setOwner] = useState(null);
  const id = user && user.id;
  useEffect(() => {
    if (!ask) { setOwner(null); return undefined; }
    let alive = true;
    api.get("/revenda/acesso")
      .then(({ data }) => { if (alive) setOwner(!!(data && data.dono)); })
      .catch(() => { if (alive) setOwner(false); });
    return () => { alive = false; };
  }, [ask, id]);
  return { v2, owner: ask ? owner : false };
};

export default useResellerOwner;
