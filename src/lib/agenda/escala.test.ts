import { describe, expect, it } from "vitest";
import { escalaNaData, foraDosIntervalos, temporariaNaData, type EscalasDoProfissional } from "./escala";

const i = (inicio: string, fim: string) => ({ inicio: Number(inicio.slice(0, 2)) * 60 + Number(inicio.slice(3)), fim: Number(fim.slice(0, 2)) * 60 + Number(fim.slice(3)) });

describe("alteração temporária da escala", () => {
  const ana: EscalasDoProfissional = {
    semanal: { 1: [i("08:00", "18:00")], 3: [i("08:00", "18:00")] },
    temporarias: [
      { id: "ferias", inicio: "2027-01-04", fim: "2027-01-15", motivo: "Férias", escala: {} },
      { id: "manha", inicio: "2027-02-01", fim: "2027-02-28", motivo: "Só de manhã", escala: { 1: [i("08:00", "12:00")] } },
    ],
  };

  it("vale no lugar da semanal, só no período (datas inclusive)", () => {
    expect(escalaNaData(ana, "2026-12-28", undefined)).toEqual([i("08:00", "18:00")]); // segunda antes
    expect(escalaNaData(ana, "2027-01-04", undefined)).toEqual([]); // primeiro dia das férias
    expect(escalaNaData(ana, "2027-01-13", undefined)).toEqual([]); // quarta nas férias
    expect(escalaNaData(ana, "2027-01-18", undefined)).toEqual([i("08:00", "18:00")]); // segunda depois
    expect(temporariaNaData(ana, "2027-01-15")?.motivo).toBe("Férias");
    expect(temporariaNaData(ana, "2027-01-16")).toBeUndefined();
  });

  it("outro horário: os dias fora dela ficam sem trabalho no período", () => {
    expect(escalaNaData(ana, "2027-02-01", undefined)).toEqual([i("08:00", "12:00")]); // segunda
    expect(escalaNaData(ana, "2027-02-03", undefined)).toEqual([]); // quarta: não está na alteração
  });

  it("sem escala semanal nem alteração: o expediente padrão; feriado zera", () => {
    expect(escalaNaData(undefined, "2027-03-01", undefined)).toEqual([i("08:00", "12:00"), i("13:00", "18:00")]);
    expect(escalaNaData(ana, "2027-02-01", [{ data: "2027-02-01", nome: "X", tipo: "feriado", origem: "cadastro" }])).toEqual([]);
  });
});

describe("foraDosIntervalos", () => {
  it("devolve as partes do dia sem trabalho", () => {
    expect(foraDosIntervalos(7 * 60, 20 * 60, [i("08:00", "12:00"), i("13:00", "18:00")])).toEqual([i("07:00", "08:00"), i("12:00", "13:00"), i("18:00", "20:00")]);
    expect(foraDosIntervalos(7 * 60, 20 * 60, [])).toEqual([i("07:00", "20:00")]);
    expect(foraDosIntervalos(9 * 60, 11 * 60, [i("08:00", "12:00")])).toEqual([]);
  });
});
