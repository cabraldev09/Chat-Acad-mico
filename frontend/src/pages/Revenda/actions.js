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

// R2: outro plano para o cliente (com os limites que o dono salvou para ele); o sistema do cliente reinicia em cerca de um minuto
export const askPlan = async (cliente, plano, nome, after) => {
  const ok = await confirmDialog({
    title: `Passar ${cliente} para o plano ${nome}?`,
    message: `O sistema de ${cliente} reinicia em cerca de um minuto para valer o plano novo. Nada é apagado.`,
    confirmText: "Trocar o plano",
  });
  if (!ok) return;
  try {
    const { data } = await api.post(`/revenda/clientes/${cliente}/plano`, { plano });
    toast.success((data && data.aviso) || "Pedido registrado.");
    if (after) after();
  } catch (err) { toastError(err); }
};
