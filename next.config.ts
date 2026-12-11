import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Só no `next dev`: abrir o ambiente local de um celular no mesmo Wi-Fi
  // (http://192.168.x.x:3000; o next dev já escuta na rede).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  experimental: {
    serverActions: {
      // Importar agenda: relatórios .xlsx de vários meses passam do 1MB padrão
      // (o limite de requisição da Vercel é 4,5MB).
      bodySizeLimit: "4mb",
    },
  },
};

export default nextConfig;
