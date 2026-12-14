import Link from "next/link";
import { ArrowLeft, FileText, ShieldCheck } from "lucide-react";

export const metadata = {
  title: "Termos de Uso — SimuladosBB",
  description: "Condições gerais de uso da plataforma de estudos e simulados SimuladosBB.",
};

export default function TermosPage() {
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
            href="/privacidade"
            className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 transition-colors"
          >
            <ShieldCheck size={13} />
            <span>Política de Privacidade (LGPD)</span>
          </Link>
        </div>

        <header className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-slate-300 text-[11px] font-medium">
            <FileText size={14} />
            <span>Condições de Utilização</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
            Termos de Uso
          </h1>
          <p className="text-xs text-slate-400">
            Última atualização: {new Date().toLocaleDateString("pt-BR")}
          </p>
        </header>

        <section className="space-y-5 text-xs sm:text-sm leading-relaxed text-slate-300">
          <div className="space-y-2">
            <h2 className="text-base font-medium text-white">1. Aceitação dos Termos</h2>
            <p>
              Ao criar uma conta ou utilizar os recursos da plataforma <strong className="text-white">SimuladosBB</strong>,
              você declara ter lido e concordado com estes Termos de Uso e com a nossa{" "}
              <Link href="/privacidade" className="text-blue-400 hover:underline">
                Política de Privacidade (LGPD)
              </Link>
              .
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-medium text-white">2. Cadastro e Segurança da Conta</h2>
            <p>
              O acesso às funcionalidades sincronizadas exige cadastro por e-mail válido. Você é responsável
              por manter a confidencialidade de suas credenciais e por notificar qualquer suspeita de uso não
              autorizado.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-medium text-white">3. Uso Adequado da Plataforma</h2>
            <p>
              É vedado tentar contornar controles de autenticação, realizar varreduras automatizadas abusivas,
              acessar dados de terceiros, injetar código malicioso ou utilizar a ferramenta para finalidades
              ilícitas.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-medium text-white">4. Conteúdo Educacional e Recursos de IA</h2>
            <p>
              Os simulados, comentários e questões geradas automaticamente têm finalidade exclusivamente
              educacional e de apoio aos estudos, não substituindo fontes oficiais de editais, legislação
              vigente ou bancas examinadoras.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-medium text-white">5. Encerramento e Exclusão de Dados</h2>
            <p>
              Você pode encerrar sua conta e solicitar a eliminação definitiva de seus dados a qualquer momento
              diretamente pelo painel <strong className="text-white">Privacidade &amp; Dados (LGPD)</strong>, sem
              ônus.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
