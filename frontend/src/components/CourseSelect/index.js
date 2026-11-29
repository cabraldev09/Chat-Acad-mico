import React, { useMemo } from "react";
import { TextField } from "@material-ui/core";
import { Autocomplete } from "@material-ui/lab";

// THE COURSE PICKER of the whole system: typed search (no accents, no capitals, the words in any order: "adm ead" finds "Administração ·
// EAD"), grouped by format. `allLabel` adds the "all" option of a filter ("Todos"); `onChange` receives the id, or "" for none/all.
const fold = (v) => String(v == null ? "" : v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ALL = { id: "", name: "" };

const CourseSelect = ({ courses = [], value, onChange, label = "Curso", allLabel, helperText, size = "small", margin, fullWidth, style, className, disabled, id }) => {
  const options = useMemo(() => {
    const list = [...courses].sort((a, b) => String(a.modality || "").localeCompare(String(b.modality || ""), "pt-BR") || String(a.name).localeCompare(String(b.name), "pt-BR"));
    return allLabel ? [{ ...ALL, name: allLabel }, ...list] : list;
  }, [courses, allLabel]);
  const current = options.find((c) => String(c.id) === String(value === null || value === undefined ? "" : value)) || (allLabel ? options[0] : null);
  return (
    <Autocomplete
      id={id}
      options={options}
      value={current}
      disabled={disabled}
      className={className}
      style={style}
      fullWidth={fullWidth}
      size={size}
      disableClearable={!!allLabel}
      groupBy={(c) => (c.id === "" ? "" : c.modality || "Sem formato")}
      getOptionLabel={(c) => (c ? `${c.name}${c.id !== "" && c.modality ? ` · ${c.modality}` : ""}` : "")}
      getOptionSelected={(a, b) => String(a.id) === String(b.id)}
      filterOptions={(list, state) => {
        const words = fold(state.inputValue).split(/\s+/).filter(Boolean);
        if (!words.length) return list;
        return list.filter((c) => { const hay = fold(`${c.name} ${c.modality || ""} ${c.level || ""}`); return c.id === "" || words.every((w) => hay.includes(w)); });
      }}
      noOptionsText="Nenhum curso com esse nome"
      onChange={(_e, c) => onChange(c ? c.id : "")}
      renderInput={(params) => <TextField {...params} label={label} variant="outlined" margin={margin} helperText={helperText} />}
    />
  );
};

export default CourseSelect;
