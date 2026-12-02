import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, MenuItem, TextField, CircularProgress } from "@material-ui/core";
import { UserPlus } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// who may link an affiliate (the same roles the server accepts on POST /affiliates/:id/attach-lead)
export const canLinkAffiliate = (user) => !!user && (user.profile === "admin" || ["admin", "coordenacao", "consultor"].includes(user.role));

const box = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(0,0,0,.12)", marginBottom: 16, fontSize: 14 };

// "Indicado por": the affiliate who referred the lead. Once linked it stays (the server refuses swapping it for another one), so it only shows.
const AffiliatePicker = ({ lead, user, onChanged }) => {
  const editable = canLinkAffiliate(user) && !lead.affiliate;
  const [list, setList] = useState(null);
  const [error, setError] = useState(false);
  const [chosen, setChosen] = useState("");
  const [saving, setSaving] = useState(false);

  const load = () => {
    setError(false);
    setList(null);
    api.get("/affiliates")
      .then(({ data }) => setList((Array.isArray(data) ? data : []).filter((a) => (a.status || "active") === "active")))
      .catch(() => setError(true));
  };
  useEffect(() => {
    if (editable) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, lead.id]);

  if (lead.affiliate) {
    return (
      <div style={box}>
        <UserPlus size={16} />
        <span>Indicado por <b>{lead.affiliate.name}</b></span>
      </div>
    );
  }
  if (!editable) return null;

  const attach = async () => {
    if (!chosen) return;
    setSaving(true);
    try {
      await api.post(`/affiliates/${chosen}/attach-lead`, { leadId: lead.id });
      toast.success("Afiliado vinculado ao lead.");
      setChosen("");
      onChanged && onChanged();
    } catch (err) {
      toastError(err);
    }
    setSaving(false);
  };

  return (
    <div style={box}>
      <UserPlus size={16} />
      <span style={{ fontWeight: 600 }}>Indicado por</span>
      {error ? (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          Não foi possível carregar os afiliados.
          <Button size="small" onClick={load}>Tentar novamente</Button>
        </span>
      ) : !list ? (
        <CircularProgress size={18} />
      ) : list.length === 0 ? (
        <span style={{ opacity: 0.75 }}>Nenhum afiliado ativo cadastrado.</span>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 220px", minWidth: 0 }}>
          <TextField select size="small" variant="outlined" label="Afiliado" value={chosen} onChange={(e) => setChosen(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
            {list.map((a) => (<MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>))}
          </TextField>
          <Button variant="contained" color="primary" disabled={!chosen || saving} onClick={attach} style={{ height: 40 }}>
            {saving ? <CircularProgress size={16} color="inherit" /> : "Vincular"}
          </Button>
        </div>
      )}
    </div>
  );
};

export default AffiliatePicker;
