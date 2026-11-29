import { expect, test } from "@playwright/test";
import { cardDoPaciente, criarAtendimento } from "./ajudantes";

test("filtros avançados: paciente, esmaecer ou esconder e limpar", async ({ page }) => {
  const n = Date.now();
  const ana = `Filtro Ana ${n}`;
  const bia = `Filtro Bia ${n}`;
  await criarAtendimento(page, { nome: ana, dia: 2, hora: "12:00" });
  await criarAtendimento(page, { nome: bia, dia: 2, hora: "12:00", profissional: 2 });

  await page.getByRole("button", { name: "Filtros" }).first().click();
  const menu = page.getByRole("dialog", { name: "Filtros da agenda" });
  await menu.getByRole("button", { name: /Filtros avançados/ }).click();
  await menu.getByRole("button", { name: "Adicionar paciente ao filtro" }).click();
  await menu.getByRole("searchbox", { name: "Pesquisar paciente" }).fill(ana);
  await menu.getByRole("option", { name: ana }).click();
  await expect(menu.getByRole("button", { name: `Tirar ${ana} do filtro` })).toBeVisible();

  // Esmaecer (padrão): o outro paciente fica apagado, mas continua na agenda (grade inteira).
  await expect(menu.getByRole("checkbox", { name: /Ajustar a agenda ao filtro/ })).toHaveCount(0);
  await expect(cardDoPaciente(page, bia)).toHaveAttribute("data-esmaecido", "");
  await expect(cardDoPaciente(page, ana)).not.toHaveAttribute("data-esmaecido");

  // Esconder: o outro some e, com o ajuste (padrão), só ficam as colunas com resultado.
  const colunas = page.locator("[data-coluna]");
  const todasAsColunas = await colunas.count();
  await menu.getByRole("radio", { name: "Esconder" }).click();
  await expect(cardDoPaciente(page, bia)).toHaveCount(0);
  await expect(cardDoPaciente(page, ana)).toHaveCount(1);
  await expect.poll(() => colunas.count()).toBeLessThan(todasAsColunas);
  await menu.getByRole("checkbox", { name: /Ajustar a agenda ao filtro/ }).uncheck();
  await expect.poll(() => colunas.count()).toBe(todasAsColunas);
  await menu.getByRole("checkbox", { name: /Ajustar a agenda ao filtro/ }).check();

  // Os filtros padrão também estão na aba, e "Limpar filtros" não mexe neles.
  const daniel = menu.getByRole("switch", { name: "Mostrar Daniel Rocha" });
  await daniel.uncheck({ force: true });
  await expect(daniel).not.toBeChecked();
  await menu.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(daniel).not.toBeChecked();
  await daniel.check({ force: true });
  await menu.getByRole("button", { name: `Tirar ${ana} do filtro` }).waitFor({ state: "detached" });
  // De volta ao filtro por paciente, para conferir a barra.
  await menu.getByRole("button", { name: "Adicionar paciente ao filtro" }).click();
  await menu.getByRole("searchbox", { name: "Pesquisar paciente" }).fill(ana);
  await menu.getByRole("option", { name: ana }).click();

  // Indicador na barra e "Limpar filtros".
  await menu.getByRole("button", { name: "Fechar" }).click();
  const ativos = page.getByRole("status", { name: "Filtros ativos" });
  await expect(ativos).toContainText("1 filtro ativo");
  await ativos.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(cardDoPaciente(page, bia)).toHaveCount(1);
  await expect(ativos).toHaveCount(0);

  // Não ficam salvos: ao reabrir a agenda, zerados.
  // O menu reabre na aba em que estava.
  await page.getByRole("button", { name: "Filtros" }).first().click();
  await menu.getByRole("checkbox", { name: "Atendido" }).check();
  await expect(page.getByRole("status", { name: "Filtros ativos" })).toContainText("1 filtro ativo");
  await page.reload();
  await expect(page.getByRole("status", { name: "Filtros ativos" })).toHaveCount(0);
});

test("filtros avançados: valor (só sem valor definido / só com valor)", async ({ page }) => {
  const nome = `Filtro Valor ${Date.now()}`;
  // Unimed, Psicologia: o atendimento já nasce com valor (R$ 120,00).
  await criarAtendimento(page, { nome, dia: 2, hora: "15:00" });

  await page.getByRole("button", { name: "Filtros" }).first().click();
  const menu = page.getByRole("dialog", { name: "Filtros da agenda" });
  await menu.getByRole("button", { name: /Filtros avançados/ }).click();
  await menu.getByRole("radio", { name: "Esconder" }).click();

  await menu.getByRole("radio", { name: "Só sem valor definido" }).check();
  await expect(cardDoPaciente(page, nome)).toHaveCount(0);
  await expect(page.getByRole("status", { name: "Filtros ativos" })).toContainText("1 filtro ativo");

  await menu.getByRole("radio", { name: "Só com valor" }).check();
  await expect(cardDoPaciente(page, nome)).toHaveCount(1);
});

test("colunas escondidas e filtros continuam ao trocar de visão e de período", async ({ page }) => {
  await page.goto("/agenda");
  await expect(page.locator("[data-altura-medida]")).toBeAttached();
  const menu = page.getByRole("dialog", { name: "Filtros da agenda" });
  const abrirMenu = () => page.getByRole("button", { name: "Filtros", exact: true }).click();

  await abrirMenu();
  const daniel = menu.getByRole("switch", { name: "Mostrar Daniel Rocha" });
  await daniel.uncheck({ force: true });
  await menu.getByRole("button", { name: /Filtros avançados/ }).click();
  await menu.getByRole("checkbox", { name: "Atendido" }).check();

  // Trocar de visão e de mês recria a agenda: as escolhas continuam.
  await menu.getByRole("button", { name: "Voltar aos filtros" }).click();
  await menu.getByRole("link", { name: /Lado a lado/ }).click();
  await expect(page).toHaveURL(/visao=lado/);
  await page.getByRole("link", { name: "Próximo mês" }).click();
  await expect(page).toHaveURL(/semana=.*visao=lado/);
  await expect(page.getByRole("status", { name: "Filtros ativos" })).toContainText("1 filtro ativo");
  await abrirMenu();
  await expect(menu.getByRole("switch", { name: "Mostrar Daniel Rocha" })).not.toBeChecked();
  await menu.getByRole("button", { name: /Filtros avançados/ }).click();
  await expect(menu.getByRole("checkbox", { name: "Atendido" })).toBeChecked();

  // Mostrar de novo também vale nas próximas semanas.
  await menu.getByRole("switch", { name: "Mostrar Daniel Rocha" }).check({ force: true });
  await menu.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("link", { name: "Mês anterior" }).click();
  await expect(page).toHaveURL(/semana=/);
  await abrirMenu();
  await expect(menu.getByRole("switch", { name: "Mostrar Daniel Rocha" })).toBeChecked();
});
