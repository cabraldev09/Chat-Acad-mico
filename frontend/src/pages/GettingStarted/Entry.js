import React from "react";

import useUiV2 from "../../hooks/useUiV2";
import Welcome from "../Welcome";
import GettingStarted from ".";

// /comece-aqui: com a chave ui_v2_boasvindas desligada (padrão), a tela de sempre; ligada, as Boas-vindas novas (ESP-025, T07)
const Entry = () => (useUiV2("boasvindas") ? <Welcome /> : <GettingStarted />);

export default Entry;
