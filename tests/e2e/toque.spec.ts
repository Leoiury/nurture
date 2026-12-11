import { expect, test } from "@playwright/test";
import { cardDoPaciente, criarAtendimento, horarioLivre, painelNovo, tocar } from "./ajudantes";

// Telas de toque: sem ações escondidas na grade (toques simulados com PointerEvent).
// Segurar num horário vazio não marca e segurar/arrastar um card não remarca: marca-se
// pelo "+" e remarca-se pelo painel do atendimento. Tocar num card abre o atendimento.

test("tocar ou segurar num horário vazio não abre o novo atendimento", async ({ page }) => {
  await page.goto("/agenda");
  await expect(page.locator("[data-altura-medida]")).toBeAttached();
  const { x, y } = await horarioLivre(page);

  await tocar(page, x, y, 80);
  await tocar(page, x, y, 900);
  await page.waitForTimeout(600);
  await expect(painelNovo(page)).toHaveCount(0);
});

test("segurar e arrastar um card com o dedo não muda o horário; tocar abre o atendimento", async ({ page }) => {
  const nome = `Teste Toque ${Date.now()}`;
  await criarAtendimento(page, { nome, dia: 3, hora: "12:30", profissional: 1 });
  const card = cardDoPaciente(page, nome);
  await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  const caixa = (await card.boundingBox())!;
  const seletor = `[data-atendimento="${await card.getAttribute("data-atendimento")}"]`;
  const x0 = caixa.x + 10;
  const y0 = caixa.y + 6;

  await tocar(page, x0, y0, 900, { x: x0, y: y0 + 80 }, seletor);
  await page.waitForTimeout(600);
  await expect(card).toHaveAttribute("aria-label", /^12:30/);
  await expect(page.getByRole("status").filter({ hasText: "Movido para" })).toHaveCount(0);

  await tocar(page, x0, y0, 80, undefined, seletor);
  // Com outro atendimento no mesmo horário (sobras de execuções anteriores, em cascata),
  // o toque abre antes a escolha entre eles.
  const escolha = page.getByRole("dialog", { name: "Atendimentos no mesmo horário" });
  await expect(escolha.or(page.getByRole("dialog", { name: "Detalhes do atendimento" }))).toBeVisible();
});
