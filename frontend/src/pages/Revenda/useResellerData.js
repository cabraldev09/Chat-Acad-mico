import { useCallback, useEffect, useState } from "react";

import api from "../../services/api";
import { lastMonth } from "./model";

// A lista dos clientes e a apuração do último mês (mensalidade e fatura) vêm separadas: a apuração pergunta a cada ambiente e pode demorar.
const useResellerData = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [billing, setBilling] = useState(null);
  const mes = lastMonth();
  const load = useCallback(() => {
    setError(false);
    api.get("/revenda/clientes").then(({ data: d }) => setData(d)).catch(() => setError(true));
    api.get("/revenda/apuracao", { params: { mes } })
      .then(({ data: d }) => setBilling(Object.fromEntries(((d && d.clientes) || []).map((c) => [c.cliente, c]))))
      .catch(() => setBilling({}));
  }, [mes]);
  useEffect(() => { load(); }, [load]);
  return { data, error, billing, mes, load };
};

export default useResellerData;
