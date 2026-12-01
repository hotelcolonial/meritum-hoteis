"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { splitLocale } from "@/i18n/config";
import { isSistemaPath } from "@/lib/site";

/**
 * TODOS os scripts de terceiros do site passam por aqui (chat da Asksuite e, se um dia entrarem, Google Tag
 * Manager, Google Analytics, pixel da Meta, Clarity, Hotjar...). Nunca colocar script de terceiros direto no layout.
 *
 * Nas páginas do sistema de Carreiras (/jobs/denuncia*, /jobs/colaborador*, /jobs/admin*, em todos os idiomas)
 * nada é injetado: o script nem é baixado. Como um script já carregado continuaria ativo numa navegação sem
 * recarregar, os links de outras páginas para o sistema são <a> comuns (recarregam a página), não next/link.
 */
export default function ThirdPartyScripts() {
  const path = splitLocale(usePathname() || "/").path;
  if (isSistemaPath(path)) return null;
  return (
    <>
      {/* Chat de atendimento Asksuite (carrega depois que a página fica interativa) */}
      <Script id="script-infochat" src="https://cdn.asksuite.com/infochat.js?dataConfig=https://control.asksuite.com/api/companies/hotelcolonialiguacu" strategy="afterInteractive" />
    </>
  );
}
