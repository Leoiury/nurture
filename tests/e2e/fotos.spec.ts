import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

// Fotos das pessoas: enviar, trocar e remover pela tela; no banco, só quem pode trocar a foto
// troca, e só com uma foto que a própria pessoa enviou para aquele cadastro.

const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const novoCliente = (chave: string) => createClient(env.NEXT_PUBLIC_SUPABASE_URL, chave, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = novoCliente(env.SUPABASE_SECRET_KEY);
const n = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const SENHA = `senha-teste-${n}`;
const logins: string[] = [];
const profissionais: string[] = [];
const pacientes: string[] = [];

// PNG de 1×1 de verdade (o navegador precisa conseguir abrir para recortar).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");

test.afterAll(async () => {
  for (const id of logins) await admin.auth.admin.deleteUser(id);
  if (pacientes.length) await admin.from("pacientes").delete().in("id", pacientes);
  if (profissionais.length) await admin.from("profissionais").delete().in("id", profissionais);
});

test("a foto do paciente é enviada, aparece, troca e sai", async ({ page }) => {
  const { data: p } = await admin.from("pacientes").insert({ nome: `Paciente Foto ${n}` }).select("id, nome").single();
  pacientes.push(p!.id);
  await page.goto(`/pacientes/${p!.id}`);

  // Sem foto: as iniciais e o botão de adicionar.
  await expect(page.getByRole("button", { name: `Adicionar foto de ${p!.nome}` })).toBeVisible();
  await page.getByLabel(`Escolher foto de ${p!.nome}`).setInputFiles({ name: "rosto.png", mimeType: "image/png", buffer: PNG });

  const foto = page.getByRole("img", { name: `Foto de ${p!.nome}` });
  await expect(foto).toBeVisible();
  await expect.poll(() => foto.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  const { data: salvo } = await admin.from("pacientes").select("foto").eq("id", p!.id).single();
  expect(salvo!.foto).toMatch(new RegExp(`^pacientes/${p!.id}/[0-9a-f-]{36}\\.jpg$`));

  // Trocar: outro arquivo, outro caminho.
  await page.getByRole("button", { name: `Foto de ${p!.nome}`, exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Trocar foto" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel(`Escolher foto de ${p!.nome}`).setInputFiles({ name: "outra.png", mimeType: "image/png", buffer: PNG });
  await expect.poll(async () => (await admin.from("pacientes").select("foto").eq("id", p!.id).single()).data!.foto).not.toBe(salvo!.foto);

  // Remover: volta às iniciais.
  await page.getByRole("button", { name: `Foto de ${p!.nome}`, exact: true }).click();
  await page.getByRole("menuitem", { name: "Remover foto" }).click();
  await expect(page.getByRole("button", { name: `Adicionar foto de ${p!.nome}` })).toBeVisible();
  expect((await admin.from("pacientes").select("foto").eq("id", p!.id).single()).data!.foto).toBeNull();
});

test("no banco: o profissional troca só a própria foto, e só com arquivo que ele enviou", async () => {
  const [{ data: dele }, { data: colega }] = await Promise.all([
    admin.from("profissionais").insert({ nome: `Zeta Foto ${n}`, ativo: false }).select("id").single(),
    admin.from("profissionais").insert({ nome: `Zeta Foto Colega ${n}`, ativo: false }).select("id").single(),
  ]);
  profissionais.push(dele!.id, colega!.id);
  const email = `fotos.${n}@teste.local`;
  const { data: criado, error } = await admin.auth.admin.createUser({ email, password: SENHA, email_confirm: true, app_metadata: { perfil: "profissional" }, user_metadata: { nome: "Login Foto" } });
  if (error) throw error;
  logins.push(criado.user.id);
  await admin.from("usuarios").update({ perfil: "profissional", profissional_id: dele!.id }).eq("id", criado.user.id);

  const api = novoCliente(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  await api.auth.signInWithPassword({ email, password: SENHA });
  const enviar = async (caminho: string) => (await api.storage.from("fotos").upload(caminho, PNG, { contentType: "image/png" })).error;

  // A própria foto: pode.
  const minha = `profissionais/${dele!.id}/${crypto.randomUUID()}.jpg`;
  expect(await enviar(minha)).toBeNull();
  expect((await api.rpc("definir_foto", { p_tipo: "profissionais", p_id: dele!.id, p_caminho: minha })).error).toBeNull();

  // A do colega: não pode.
  const doColega = `profissionais/${colega!.id}/${crypto.randomUUID()}.jpg`;
  expect(await enviar(doColega)).toBeNull();
  expect((await api.rpc("definir_foto", { p_tipo: "profissionais", p_id: colega!.id, p_caminho: doColega })).error?.message).toContain("Só a gestão");

  // A foto de um cadastro não vai para outro.
  expect((await api.rpc("definir_foto", { p_tipo: "pacientes", p_id: crypto.randomUUID(), p_caminho: minha })).error?.message).toContain("outra pessoa");

  // Arquivo que outra pessoa enviou: não pode.
  const alheio = `profissionais/${dele!.id}/${crypto.randomUUID()}.jpg`;
  await admin.storage.from("fotos").upload(alheio, PNG, { contentType: "image/png" });
  expect((await api.rpc("definir_foto", { p_tipo: "profissionais", p_id: dele!.id, p_caminho: alheio })).error?.message).toContain("não encontrada");

  // Fora das pastas das pessoas: o Storage recusa.
  expect(await enviar(`outros/${crypto.randomUUID()}.jpg`)).not.toBeNull();
  // Só lê a foto quem vê o cadastro; uma foto solta (sem cadastro) ninguém lê.
  expect((await api.storage.from("fotos").createSignedUrl(minha, 60)).error).toBeNull();
  expect((await api.storage.from("fotos").createSignedUrl(doColega, 60)).error).not.toBeNull();
});
