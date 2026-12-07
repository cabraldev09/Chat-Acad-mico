// As etapas que um bloco do fluxo pode escolher. A coluna de ganho ("Matriculado") não entra: matrícula só pela confirmação na tela (o
// servidor também recusa). Um fluxo antigo que já apontava para ela mostra a coluna desligada, para a pessoa trocar.
export const stageOptions = (stages, selected) => (stages || [])
  .filter((s) => s.type !== "won" || s.id === selected)
  .map((s) => (s.type === "won" ? { id: s.id, label: `${s.name} (só pela matrícula: o fluxo não move)`, disabled: true } : { id: s.id, label: s.name, disabled: false }));
