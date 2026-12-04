import { expect, test } from "@playwright/test";
import { abrirPainelNovo, cadastrarPacienteNovo, painelNovo } from "./ajudantes";

test("buscar horários livres por tipo e escolher uma sugestão", async ({ page }) => {
  await abrirPainelNovo(page);
  await cadastrarPacienteNovo(page, `Teste Livres ${Date.now()}`);
  const painel = painelNovo(page);
  const busca = painel.getByRole("region", { name: "Horários livres" });

  // Sem tipo, a busca fica indisponível.
  await expect(busca.getByRole("button", { name: "Buscar horários livres" })).toBeDisabled();

  await painel.getByLabel("Tipo").selectOption({ label: "Sessão Fonoaudiologia" });
  await busca.getByRole("button", { name: "Buscar horários livres" }).click();
  const sugestoes = busca.getByRole("list", { name: "Sugestões de horário" }).getByRole("button");
  await expect(sugestoes.first()).toBeVisible();

  // Cada dia separa manhã (antes das 12h) e tarde.
  const primeiroDia = busca.getByRole("list", { name: "Sugestões de horário" }).getByRole("listitem").first();
  const manha = primeiroDia.getByRole("group", { name: "Manhã" });
  const tarde = primeiroDia.getByRole("group", { name: "Tarde" });
  await expect(manha).toBeVisible();
  await expect(tarde).toBeVisible();
  for (const texto of await manha.getByRole("button").allInnerTexts()) expect(Number(texto.slice(0, 2))).toBeLessThan(12);
  for (const texto of await tarde.getByRole("button").allInnerTexts()) expect(Number(texto.slice(0, 2))).toBeGreaterThanOrEqual(12);

  // Sem profissional escolhido: só fonoaudiólogos (no seed, Bruno A. e Fábio N.).
  for (const texto of await sugestoes.allInnerTexts()) expect(texto).toMatch(/· (Bruno A\.|Fábio N\.)/);

  const escolha = await sugestoes.first().innerText(); // ex.: "08:00 · Bruno A."
  await sugestoes.first().click();
  await expect(painel.getByLabel("Início")).toHaveValue(escolha.slice(0, 5));
  await expect(painel.getByRole("button", { name: /^Remover (Bruno Almeida|Fábio Nunes)$/ })).toBeVisible();

  // Com o profissional escolhido, a nova busca mostra só horários (sem nomes).
  await busca.getByRole("button", { name: "Buscar de novo" }).click();
  await expect(sugestoes.first()).not.toContainText("·");
});

test("escolher um horário de outro dia não pede nova busca", async ({ page }) => {
  await abrirPainelNovo(page);
  await cadastrarPacienteNovo(page, `Teste Outro Dia ${Date.now()}`);
  const painel = painelNovo(page);
  const busca = painel.getByRole("region", { name: "Horários livres" });
  await painel.getByLabel("Tipo").selectOption({ label: "Sessão Fonoaudiologia" });
  await busca.getByRole("button", { name: "Buscar horários livres" }).click();
  const dias = busca.getByRole("list", { name: "Sugestões de horário" }).getByRole("listitem");
  await expect(dias.nth(1)).toBeVisible();

  // Um horário do segundo dia: a data muda, mas a busca continua valendo.
  await dias.nth(1).getByRole("button").first().click();
  await expect(painel.getByLabel("Início")).not.toHaveValue("");
  await expect(busca.getByText("Os critérios mudaram")).toHaveCount(0);

  // Mudar a duração, sim, pede uma nova busca.
  await painel.getByRole("button", { name: "60", exact: true }).click();
  await expect(busca.getByText("Os critérios mudaram")).toBeVisible();
});

test("lançar em dias diferentes: cada horário escolhido vira um dia", async ({ page }) => {
  await abrirPainelNovo(page);
  await cadastrarPacienteNovo(page, `Teste Varios Dias ${Date.now()}`);
  const painel = painelNovo(page);
  const busca = painel.getByRole("region", { name: "Horários livres" });
  await painel.getByLabel("Tipo").selectOption({ label: "Sessão Fonoaudiologia" });
  await busca.getByRole("button", { name: "Buscar horários livres" }).click();
  await busca.getByLabel("Lançar em dias diferentes").check();
  const dias = busca.getByRole("list", { name: "Sugestões de horário" }).getByRole("listitem");
  await expect(dias.nth(2)).toBeVisible();

  const primeiro = dias.nth(0).getByRole("button").first();
  await primeiro.click();
  await expect(primeiro).toHaveAttribute("aria-pressed", "true");
  // Depois do primeiro, o profissional fica escolhido: só os horários dele (sem nomes).
  await expect(painel.getByRole("button", { name: /^Remover (Bruno Almeida|Fábio Nunes)$/ })).toBeVisible();
  for (const texto of await busca.getByRole("list", { name: "Sugestões de horário" }).getByRole("button").allInnerTexts()) expect(texto).not.toContain("·");

  const segundo = dias.nth(1).getByRole("button").first();
  const terceiro = dias.nth(2).getByRole("button").first();
  await segundo.click();
  await terceiro.click();
  const outros = painel.getByRole("region", { name: "Outros dias" });
  await expect(outros.getByRole("group", { name: "Dia 2" })).toBeVisible();
  await expect(outros.getByRole("group", { name: "Dia 3" })).toBeVisible();
  await expect(outros.getByLabel("Início do dia 2")).toHaveValue((await segundo.innerText()).slice(0, 5));

  // Clicar de novo tira o horário.
  await segundo.click();
  await expect(segundo).toHaveAttribute("aria-pressed", "false");
  await expect(outros.getByRole("group", { name: "Dia 3" })).toHaveCount(0);
  await expect(busca.getByText("Os critérios mudaram")).toHaveCount(0);
});
