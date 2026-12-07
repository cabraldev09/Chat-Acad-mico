import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";

// Suspender e reativar viram pedidos que o servidor executa em até um minuto. Os dois pedem confirmação com o nome do cliente.
export const askChange = async (cliente, acao, after) => {
  const suspend = acao === "suspender";
  const ok = await confirmDialog({
    title: suspend ? `Suspender ${cliente}?` : `Reativar ${cliente}?`,
    message: suspend
      ? `O endereço de ${cliente} passa a mostrar "Ambiente suspenso" e o sistema dele para. Nada é apagado: reativar volta como estava.`
      : `O sistema de ${cliente} volta a funcionar no mesmo endereço. Nada é apagado.`,
    confirmText: suspend ? "Suspender" : "Reativar",
    ...(suspend ? { tone: "danger" } : {}),
  });
  if (!ok) return;
  try {
    const { data } = await api.post(`/revenda/clientes/${cliente}/${acao}`);
    toast.success((data && data.aviso) || "Pedido registrado.");
    if (after) after();
  } catch (err) { toastError(err); }
};
