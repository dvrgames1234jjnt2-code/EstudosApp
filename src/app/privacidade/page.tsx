import Link from "next/link";
import { ArrowLeft, ShieldCheck, Lock, FileText, Database, Mail } from "lucide-react";
import { OpenLgpdPortalButton } from "@/components/LgpdPrivacyCenter";

const DPO_EMAIL = process.env.NEXT_PUBLIC_DPO_EMAIL?.trim() || "";

export const metadata = {
  title: "Política de Privacidade e LGPD — SimuladosBB",
  description:
    "Transparência sobre coleta, uso, armazenamento e direitos do titular conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).",
};

export default function PrivacidadePage() {
  return (
    <div className="min-h-screen bg-[#191919] text-slate-200 px-4 sm:px-8 py-10">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
          <Link
            href="/banco"
            className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft size={15} />
            <span>Voltar ao Banco de Questões</span>
          </Link>
          <Link
            href="/termos"
            className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 transition-colors"
          >
            <FileText size={13} />
            <span>Termos de Uso</span>
          </Link>
        </div>

        <header className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-300 text-[11px] font-medium">
            <ShieldCheck size={14} />
            <span>Conformidade LGPD · Lei nº 13.709/2018</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
            Política de Privacidade e Proteção de Dados
          </h1>
          <p className="text-xs text-slate-400">
            Última atualização: {new Date().toLocaleDateString("pt-BR")}
          </p>
        </header>

        <section className="space-y-6 text-sm leading-relaxed text-slate-300">
          <div className="rounded-2xl bg-[#202020] border border-white/[0.07] p-5 space-y-2.5">
            <h2 className="text-base font-medium text-white flex items-center gap-2">
              <Database size={16} className="text-blue-400" />
              1. Controlador e Canal do Encarregado (DPO)
            </h2>
            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
              O tratamento dos dados pessoais nesta plataforma (<strong className="text-white">SimuladosBB</strong>)
              observa rigorosamente a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD),
              o Marco Civil da Internet (Lei nº 12.965/2014) e os princípios de finalidade, adequação,
              necessidade, livre acesso, transparência e segurança.
            </p>
            {DPO_EMAIL ? (
              <p className="text-xs text-slate-300 flex items-center gap-2 pt-1">
                <Mail size={14} className="text-blue-400 shrink-0" />
                <span>
                  Canal de atendimento e Encarregado (DPO):{" "}
                  <strong className="text-white">{DPO_EMAIL}</strong>
                </span>
              </p>
            ) : (
              <p className="text-xs text-slate-300 flex items-center gap-2 pt-1">
                <Mail size={14} className="text-blue-400 shrink-0" />
                <span>
                  Canal de atendimento ao titular: diretamente pelo{" "}
                  <strong className="text-white">Portal LGPD</strong> nesta página ou no menu da sua conta.
                </span>
              </p>
            )}
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-medium text-white">2. Quais dados coletamos e para quê</h2>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-300 text-xs sm:text-sm">
              <li>
                <strong className="text-white">Dados de identificação e acesso:</strong> endereço de e-mail,
                nome de exibição opcional e credenciais protegidas por criptografia/hash na camada de autenticação,
                para criar e proteger sua conta individual.
              </li>
              <li>
                <strong className="text-white">Registros pedagógicos e de desempenho:</strong> alternativas
                selecionadas, acertos/erros, dúvidas marcadas, classificações de dificuldade, metas e sessões de
                planejamento de estudos (incluindo cronômetro e ciclos).
              </li>
              <li>
                <strong className="text-white">Armazenamento local e cookies essenciais:</strong> preferências de
                interface, cache de questões para modo offline/desempenho e escolha de consentimento LGPD gravados
                diretamente no seu navegador. Não utilizamos cookies de rastreamento publicitário de terceiros.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-medium text-white">3. Bases legais do tratamento (Art. 7º LGPD)</h2>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-300 text-xs sm:text-sm">
              <li>
                <strong className="text-white">Execução de contrato ou procedimentos preliminares (Art. 7º, V):</strong>{" "}
                necessário para entregar suas estatísticas, cadernos, simulados e sincronização entre dispositivos.
              </li>
              <li>
                <strong className="text-white">Consentimento do titular (Art. 7º, I):</strong> coleta inicial no
                cadastro e preferências opcionais de armazenamento local.
              </li>
              <li>
                <strong className="text-white">Legítimo interesse e segurança (Art. 7º, IX):</strong> proteção
                contra acessos indevidos, abuso automatizado e preservação da integridade do sistema.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-medium text-white">4. Compartilhamento e operadores de infraestrutura</h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Não comercializamos, alugamos ou cedemos seus dados pessoais a anunciantes ou terceiros. Para
              viabilizar o funcionamento técnico da plataforma, utilizamos operadores estritamente necessários:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-300 text-xs sm:text-sm">
              <li>
                <strong className="text-white">Supabase:</strong> autenticação e armazenamento seguro de registros
                vinculados à conta do usuário.
              </li>
              <li>
                <strong className="text-white">API de IA (Google Gemini):</strong> acionada apenas mediante solicitação
                explícita do usuário autenticado no Gerador de Questões, enviando exclusivamente o texto base de
                estudo informado (nunca dados cadastrais).
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-medium text-white flex items-center gap-2">
              <Lock size={15} className="text-emerald-400" />
              5. Segurança e retenção
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Adotamos controle de acesso por sessão autenticada no servidor, verificação de propriedade por
              identificador do titular, higienização de conteúdo HTML, cabeçalhos de proteção no navegador e
              segregação de funções administrativas. Os dados permanecem armazenados enquanto sua conta estiver
              ativa ou até que você solicite a eliminação definitiva.
            </p>
          </div>

          <div className="rounded-2xl bg-[#202020] border border-blue-500/20 p-5 space-y-3">
            <h2 className="text-base font-medium text-white">
              6. Seus direitos como titular (Art. 18 da LGPD)
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              A qualquer momento, você pode exercer gratuitamente seus direitos de: confirmação de tratamento,
              acesso aos dados, correção de perfil, portabilidade em formato JSON estruturado, revogação de
              consentimento e eliminação completa dos seus registros e conta. Também é garantido o direito de
              petição perante a Autoridade Nacional de Proteção de Dados (ANPD).
            </p>
            <p className="text-xs text-slate-400">
              Utilize o botão abaixo ou a opção <strong className="text-slate-200">&ldquo;Direitos LGPD&rdquo;</strong> no rodapé ou
              no menu da sua conta no Banco de Questões para exportar seus dados em JSON ou excluir sua conta
              imediatamente{DPO_EMAIL ? (
                <>
                  , ou envie solicitação para <strong className="text-slate-200">{DPO_EMAIL}</strong>
                </>
              ) : null}
              .
            </p>
            <div className="pt-1">
              <OpenLgpdPortalButton />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
