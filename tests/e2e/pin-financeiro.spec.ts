import { expect, test } from "@playwright/test";
import { PIN_LOCAL } from "./ajudantes";

test("financeiro pede o PIN a cada entrada na aba; PIN errado não entra", async ({ page }) => {
  await page.goto("/financeiro");
  const pin = page.getByLabel("PIN", { exact: true });
  await expect(pin).toBeVisible();
  // Nada do financeiro aparece antes do PIN.
  await expect(page.getByText("Em desenvolvimento:")).toHaveCount(0);

  await pin.fill("000000");
  await expect(page.getByRole("region", { name: "PIN do financeiro" }).getByRole("alert")).toContainText("PIN incorreto");
  await pin.fill(PIN_LOCAL);
  await expect(page.getByRole("region", { name: "PIN do financeiro" })).toBeHidden({ timeout: 15000 });
  await expect(page.getByText("Em desenvolvimento:")).toBeVisible();

  // Dentro da aba, trocar de tela não pede de novo.
  await page.goto("/financeiro/extrato");
  await expect(page.getByRole("region", { name: "PIN do financeiro" })).toHaveCount(0);

  // Saiu da aba (pelo menu) e voltou: pede o PIN de novo.
  await page.getByRole("link", { name: "Agenda", exact: true }).first().click();
  await expect(page).toHaveURL(/\/agenda/);
  await expect.poll(async () => (await page.context().cookies()).some((c) => c.name === "nurture-financeiro")).toBe(false);
  await page.getByRole("link", { name: "Financeiro", exact: true }).first().click();
  await expect(page.getByLabel("PIN", { exact: true })).toBeVisible();
});

test("página que não existe mostra a tela do Nurture", async ({ page }) => {
  const r = await page.goto("/nao-existe-esta-pagina");
  expect(r?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Voltar para a agenda" })).toBeVisible();
});
