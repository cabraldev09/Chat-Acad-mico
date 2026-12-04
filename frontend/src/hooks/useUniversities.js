import { useEffect, useState } from "react";

import api from "../services/api";

// the universities of the group, read once per page load: with two or more, the screens can be filtered by one of them
let universitiesLoad = null;
const loadUniversities = () => {
  if (!universitiesLoad) {
    universitiesLoad = api.get("/institutions")
      .then(({ data }) => (Array.isArray(data) ? data : []).filter((i) => i.active !== false))
      .catch(() => { universitiesLoad = null; return []; });
  }
  return universitiesLoad;
};

export const useUniversities = () => {
  const [list, setList] = useState([]);
  useEffect(() => {
    let alive = true;
    loadUniversities().then((l) => { if (alive) setList(l); });
    return () => { alive = false; };
  }, []);
  return list;
};

// the "Universidade" filter of a CrudPage list (rows carry `institutionId`); with a single university there is nothing to choose
export const universityFilters = (universities) => (universities.length > 1
  ? [{
    key: "institutionId",
    label: "Universidade",
    options: universities.map((u) => ({ value: u.id, label: u.shortName || u.name })),
    match: (row, value) => Number(row.institutionId) === Number(value),
  }]
  : []);
