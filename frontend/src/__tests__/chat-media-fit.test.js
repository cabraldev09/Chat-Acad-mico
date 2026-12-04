import React from "react";
import { describe, expect, it, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

import { BubbleImage } from "../components/ModalImageCors";

afterEach(cleanup);
const theme = createTheme();
const loadAs = (img, w, h) => {
  Object.defineProperty(img, "naturalWidth", { value: w, configurable: true });
  Object.defineProperty(img, "naturalHeight", { value: h, configurable: true });
  fireEvent.load(img);
};

describe("mídia que cabe na bolha (celular e computador)", () => {
  it("foto muito alta (print de celular) aparece inteira, sem corte", () => {
    const { getByAltText } = render(<ThemeProvider theme={theme}><BubbleImage url="https://x.test/print-alto.jpg" /></ThemeProvider>);
    const img = getByAltText("imagem");
    loadAs(img, 1080, 2400);
    expect(img.style.objectFit).toBe("contain");
  });
  it("foto comum continua preenchendo a bolha", () => {
    const { getByAltText } = render(<ThemeProvider theme={theme}><BubbleImage url="https://x.test/foto-comum.jpg" /></ThemeProvider>);
    const img = getByAltText("imagem");
    loadAs(img, 1600, 1200);
    expect(img.style.objectFit).toBe("cover");
  });
});
