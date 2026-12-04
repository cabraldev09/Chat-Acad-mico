// The funnels of the CRM (CRM > Configurações > Funis): each one has its own columns; a lead is in one funnel at a time and changes
// funnel when it is moved to a column of another one. With a single funnel nothing of this shows.
import { useEffect, useState } from "react";

const KEY = "crm:pipeline";

export const defaultPipeline = (pipelines) => (pipelines || []).find((p) => p.isDefault) || (pipelines || [])[0] || null;

// the columns of a funnel (a column with no funnel belongs to the default one); with the funnels not loaded, every column
export const stagesIn = (stages, pipelines, pipelineId) => {
  const def = defaultPipeline(pipelines);
  if (!def) return stages || [];
  const id = Number(pipelineId) || def.id;
  return (stages || []).filter((s) => (Number(s.pipelineId) || def.id) === id);
};

// the funnel the person is looking at on the board, remembered on this browser
export const usePipelineChoice = (pipelines) => {
  const [id, setId] = useState(() => {
    try { return Number(localStorage.getItem(KEY)) || null; } catch (e) { return null; }
  });
  useEffect(() => {
    if (!pipelines || !pipelines.length || !id) return;
    // a funnel removed or turned off since: back to the default one
    if (!pipelines.some((p) => p.id === id && p.active)) setId(null);
  }, [pipelines, id]);
  const choose = (value) => {
    const n = Number(value) || null;
    setId(n);
    try { if (n) localStorage.setItem(KEY, String(n)); else localStorage.removeItem(KEY); } catch (e) { /* private window */ }
  };
  return [id, choose];
};

export const activePipelines = (pipelines) => (pipelines || []).filter((p) => p.active);
