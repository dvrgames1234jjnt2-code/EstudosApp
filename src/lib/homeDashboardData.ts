export interface RawAnswerHistoryRow {
  id?: string;
  questao_id: string | number;
  resposta_usuario: string;
  correto: string; // 'Sim' | 'Não' | 'Não sei'
  data: string; // YYYY-MM-DD
  horario?: string | null;
  status?: string | null; // 'Acertei' | 'Errei' | 'Não sei resolver'
  classificacao?: string | null;
  created_at?: string | null;
}

export interface BibleVerseEntry {
  text: string;
  reference: string;
  theme: string;
}

export const DAILY_BIBLE_VERSES: BibleVerseEntry[] = [
  {
    text: 'Tudo posso naquele que me fortalece.',
    reference: 'Filipenses 4:13',
    theme: 'Força',
  },
  {
    text: 'Esforça-te, e tem bom ânimo; não temas, nem te espantes; porque o Senhor teu Deus é contigo, por onde quer que andares.',
    reference: 'Josué 1:9',
    theme: 'Coragem',
  },
  {
    text: 'Entrega o teu caminho ao Senhor; confia nele, e ele tudo fará.',
    reference: 'Salmos 37:5',
    theme: 'Confiança',
  },
  {
    text: 'Se algum de vocês tem falta de sabedoria, peça-a a Deus, que a todos dá livremente, de boa vontade; e lhe será concedida.',
    reference: 'Tiago 1:5',
    theme: 'Sabedoria',
  },
  {
    text: 'Consagre ao Senhor tudo o que você faz, e os seus planos serão bem-sucedidos.',
    reference: 'Provérbios 16:3',
    theme: 'Propósito',
  },
  {
    text: 'As misericórdias do Senhor são a causa de não sermos consumidos, porque as suas misericórdias não têm fim; renovam-se cada manhã.',
    reference: 'Lamentações 3:22-23',
    theme: 'Renovo',
  },
  {
    text: 'Mas os que esperam no Senhor renovarão as forças, subirão com asas como águias; correrão, e não se cansarão; caminharão, e não se fatigarão.',
    reference: 'Isaías 40:31',
    theme: 'Perseverança',
  },
  {
    text: 'O coração do homem planeja o seu caminho, mas o Senhor lhe dirige os passos.',
    reference: 'Provérbios 16:9',
    theme: 'Direção',
  },
  {
    text: 'Porque Deus não nos deu o espírito de temor, mas de fortaleza, e de amor, e de moderação.',
    reference: '2 Timóteo 1:7',
    theme: 'Domínio próprio',
  },
  {
    text: 'O Senhor é a minha força e o meu escudo; nele o meu coração confia, e dele recebo ajuda.',
    reference: 'Salmos 28:7',
    theme: 'Amparo',
  },
  {
    text: 'Não nos cansemos de fazer o bem, pois no tempo próprio colheremos, se não desanimarmos.',
    reference: 'Gálatas 6:9',
    theme: 'Constância',
  },
  {
    text: 'Os planos de quem se esforça com diligência levam à fartura, mas a pressa leva à pobreza.',
    reference: 'Provérbios 21:5',
    theme: 'Disciplina',
  },
  {
    text: 'O temor do Senhor é o princípio da sabedoria, e o conhecimento do Santo é entendimento.',
    reference: 'Provérbios 9:10',
    theme: 'Conhecimento',
  },
  {
    text: 'Lâmpada para os meus pés é tua palavra, e luz para o meu caminho.',
    reference: 'Salmos 119:105',
    theme: 'Clareza',
  },
  {
    text: 'Porque eu bem sei os pensamentos que tenho a vosso respeito, diz o Senhor; pensamentos de paz, e não de mal, para vos dar o fim que esperais.',
    reference: 'Jeremias 29:11',
    theme: 'Esperança',
  },
  {
    text: 'Alegrem-se na esperança, sejam pacientes na tribulação, perseverem na oração.',
    reference: 'Romanos 12:12',
    theme: 'Paciência',
  },
  {
    text: 'Confia no Senhor de todo o teu coração, e não te estribes no teu próprio entendimento.',
    reference: 'Provérbios 3:5',
    theme: 'Fé',
  },
  {
    text: 'O Senhor te abençoe e te guarde; o Senhor faça resplandecer o seu rosto sobre ti e tenha misericórdia de ti.',
    reference: 'Números 6:24-25',
    theme: 'Bênção',
  },
  {
    text: 'Portanto, meus amados irmãos, sede firmes e constantes, sempre abundantes na obra do Senhor, sabendo que o vosso trabalho não é vão no Senhor.',
    reference: '1 Coríntios 15:58',
    theme: 'Firmeza',
  },
  {
    text: 'A paz de Deus, que excede todo o entendimento, guardará os vossos corações e os vossos sentimentos em Cristo Jesus.',
    reference: 'Filipenses 4:7',
    theme: 'Paz',
  },
  {
    text: 'Em tudo dai graças, porque esta é a vontade de Deus em Cristo Jesus para convosco.',
    reference: '1 Tessalonicenses 5:18',
    theme: 'Gratidão',
  },
  {
    text: 'O Senhor firmará os passos do homem bom, e no seu caminho se comprazerá.',
    reference: 'Salmos 37:23',
    theme: 'Firmeza',
  },
  {
    text: 'Instrui o sábio, e ele se fará ainda mais sábio; ensina o justo, e ele crescerá em entendimento.',
    reference: 'Provérbios 9:9',
    theme: 'Aprendizado',
  },
  {
    text: 'Não temas, porque eu sou contigo; não te assombres, porque eu sou o teu Deus; eu te fortaleço, e te ajudo.',
    reference: 'Isaías 41:10',
    theme: 'Sustento',
  },
  {
    text: 'Deleita-te também no Senhor, e ele te concederá o que deseja o teu coração.',
    reference: 'Salmos 37:4',
    theme: 'Alegria',
  },
  {
    text: 'Bem-aventurado o homem que acha sabedoria, e o homem que adquire conhecimento.',
    reference: 'Provérbios 3:13',
    theme: 'Sabedoria',
  },
  {
    text: 'Sede vigilantes, permanecei firmes na fé, portai-vos varonilmente, fortalecei-vos.',
    reference: '1 Coríntios 16:13',
    theme: 'Vigilância',
  },
  {
    text: 'Tudo quanto fizerdes, fazei-o de todo o coração, como para o Senhor, e não para homens.',
    reference: 'Colossenses 3:23',
    theme: 'Dedicação',
  },
  {
    text: 'O choro pode durar uma noite, mas a alegria vem pela manhã.',
    reference: 'Salmos 30:5',
    theme: 'Esperança',
  },
  {
    text: 'Aquele que começou boa obra em vós há de completá-la até ao dia de Cristo Jesus.',
    reference: 'Filipenses 1:6',
    theme: 'Conclusão',
  },
  {
    text: 'Buscai primeiro o reino de Deus, e a sua justiça, e todas estas coisas vos serão acrescentadas.',
    reference: 'Mateus 6:33',
    theme: 'Prioridade',
  },
  {
    text: 'Porque o Senhor dá a sabedoria; da sua boca vêm o conhecimento e o entendimento.',
    reference: 'Provérbios 2:6',
    theme: 'Entendimento',
  },
];

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getGreetingByHour(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function getWeekdayNamePt(date: Date): string {
  const raw = date.toLocaleDateString('pt-BR', { weekday: 'long' });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function getFormattedDatePt(date: Date): string {
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function getDailyVerseIndex(date: Date): number {
  const localMidnight = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
  const daysSinceEpoch = Math.floor(localMidnight.getTime() / 86400000);
  return Math.abs(daysSinceEpoch) % DAILY_BIBLE_VERSES.length;
}

export interface DailyResolutionBucket {
  dateKey: string;
  shortLabel: string;
  weekdayShort: string;
  total: number;
  correct: number;
  wrong: number;
  accuracyPct: number;
  isToday: boolean;
}

export interface WeekdayResolutionBucket {
  weekdayIndex: number; // 0 = Seg ... 6 = Dom
  shortLabel: string;
  fullLabel: string;
  total: number;
  correct: number;
  wrong: number;
  accuracyPct: number;
  isToday: boolean;
}

export interface StudyMetricsSummary {
  totalResolved: number;
  totalCorrect: number;
  totalWrong: number;
  overallAccuracyPct: number;
  todayCount: number;
  todayCorrect: number;
  currentStreak: number;
  longestStreak: number;
  studiedToday: boolean;
  totalActiveDays: number;
  last7DaysStrip: {
    dateKey: string;
    weekdayShort: string;
    dayNumber: string;
    count: number;
    isToday: boolean;
  }[];
  weekdayBuckets: WeekdayResolutionBucket[];
  dailySeries: DailyResolutionBucket[];
}

const WEEKDAYS_PT: { short: string; full: string }[] = [
  { short: 'Seg', full: 'Segunda-feira' },
  { short: 'Ter', full: 'Terça-feira' },
  { short: 'Qua', full: 'Quarta-feira' },
  { short: 'Qui', full: 'Quinta-feira' },
  { short: 'Sex', full: 'Sexta-feira' },
  { short: 'Sáb', full: 'Sábado' },
  { short: 'Dom', full: 'Domingo' },
];

function normalizeRowDateKey(rawDate?: string | null): string | null {
  if (!rawDate) return null;
  const trimmed = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return formatLocalDateKey(parsed);
}

function getMondayFirstWeekdayIndex(date: Date): number {
  const jsDay = date.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  return jsDay === 0 ? 6 : jsDay - 1;
}

function parseDateKeyToLocalNoon(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function computeStudyMetrics(
  rows: RawAnswerHistoryRow[],
  options: {
    dailyWindowDays: 14 | 30;
    weekdayRange: '7d' | '30d' | 'all';
    now?: Date;
    extraStudyDateKeys?: string[];
  }
): StudyMetricsSummary {
  const now = options.now ?? new Date();
  const todayKey = formatLocalDateKey(now);
  const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = formatLocalDateKey(yesterdayDate);
  const todayWeekdayIdx = getMondayFirstWeekdayIndex(now);

  const byDate = new Map<string, { total: number; correct: number; wrong: number }>();
  const studiedDaysSet = new Set<string>();

  for (const extraKey of options.extraStudyDateKeys ?? []) {
    const clean = normalizeRowDateKey(extraKey);
    if (clean) studiedDaysSet.add(clean);
  }

  let totalResolved = 0;
  let totalCorrect = 0;
  let totalWrong = 0;

  for (const row of rows) {
    const key = normalizeRowDateKey(row.data);
    if (!key) continue;
    const rawCorreto = String(row.correto ?? '').trim().toLowerCase();
    const rawStatus = String(row.status ?? '').trim().toLowerCase();
    const isNaoSei =
      rawCorreto === 'não sei' ||
      rawCorreto === 'nao sei' ||
      rawStatus.includes('não sei') ||
      rawStatus.includes('nao sei');
    const isRight = rawCorreto === 'sim' || rawStatus === 'acertei';
    const isWrong = !isRight && !isNaoSei;

    totalResolved += 1;
    if (isRight) totalCorrect += 1;
    else if (isWrong) totalWrong += 1;

    studiedDaysSet.add(key);

    const bucket = byDate.get(key) ?? { total: 0, correct: 0, wrong: 0 };
    bucket.total += 1;
    if (isRight) bucket.correct += 1;
    else if (isWrong) bucket.wrong += 1;
    byDate.set(key, bucket);
  }

  const todayStats = byDate.get(todayKey) ?? { total: 0, correct: 0, wrong: 0 };
  const studiedToday = studiedDaysSet.has(todayKey);
  const activeDateKeys = Array.from(studiedDaysSet).sort();

  // Recorde (longestStreak) em dias consecutivos
  let longestStreak = 0;
  let running = 0;
  let prevTime: number | null = null;
  for (const key of activeDateKeys) {
    const t = parseDateKeyToLocalNoon(key).getTime();
    if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevTime = t;
  }

  // Sequência atual (considera hoje ou ontem se ainda não estudou hoje)
  let currentStreak = 0;
  let cursorDate: Date | null = null;
  if (studiedDaysSet.has(todayKey)) {
    cursorDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  } else if (studiedDaysSet.has(yesterdayKey)) {
    cursorDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0);
  }

  while (cursorDate) {
    const key = formatLocalDateKey(cursorDate);
    if (!studiedDaysSet.has(key)) break;
    currentStreak += 1;
    cursorDate = new Date(
      cursorDate.getFullYear(),
      cursorDate.getMonth(),
      cursorDate.getDate() - 1,
      12,
      0,
      0
    );
  }

  // Faixa dos últimos 7 dias (para visualização imediata de consistência)
  const last7DaysStrip = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12, 0, 0);
    const key = formatLocalDateKey(d);
    const stats = byDate.get(key);
    const wdIdx = getMondayFirstWeekdayIndex(d);
    last7DaysStrip.push({
      dateKey: key,
      weekdayShort: WEEKDAYS_PT[wdIdx].short,
      dayNumber: String(d.getDate()).padStart(2, '0'),
      count: stats?.total ?? 0,
      isToday: key === todayKey,
    });
  }

  // Série diária (14 ou 30 dias)
  const dailySeries: DailyResolutionBucket[] = [];
  for (let offset = options.dailyWindowDays - 1; offset >= 0; offset -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12, 0, 0);
    const key = formatLocalDateKey(d);
    const stats = byDate.get(key) ?? { total: 0, correct: 0, wrong: 0 };
    const wdIdx = getMondayFirstWeekdayIndex(d);
    const decided = stats.correct + stats.wrong;
    dailySeries.push({
      dateKey: key,
      shortLabel: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
      weekdayShort: WEEKDAYS_PT[wdIdx].short,
      total: stats.total,
      correct: stats.correct,
      wrong: stats.wrong,
      accuracyPct: decided > 0 ? Math.round((stats.correct / decided) * 100) : 0,
      isToday: key === todayKey,
    });
  }

  // Gráfico por Dia da Semana (Seg -> Dom)
  const weekdayCutoffKey =
    options.weekdayRange === 'all'
      ? null
      : formatLocalDateKey(
          new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() - (options.weekdayRange === '7d' ? 6 : 29),
            12,
            0,
            0
          )
        );

  const weekdayBuckets: WeekdayResolutionBucket[] = WEEKDAYS_PT.map((w, idx) => ({
    weekdayIndex: idx,
    shortLabel: w.short,
    fullLabel: w.full,
    total: 0,
    correct: 0,
    wrong: 0,
    accuracyPct: 0,
    isToday: idx === todayWeekdayIdx,
  }));

  for (const [key, stats] of byDate.entries()) {
    if (weekdayCutoffKey && key < weekdayCutoffKey) continue;
    const d = parseDateKeyToLocalNoon(key);
    const wdIdx = getMondayFirstWeekdayIndex(d);
    const target = weekdayBuckets[wdIdx];
    target.total += stats.total;
    target.correct += stats.correct;
    target.wrong += stats.wrong;
  }

  for (const b of weekdayBuckets) {
    const decided = b.correct + b.wrong;
    b.accuracyPct = decided > 0 ? Math.round((b.correct / decided) * 100) : 0;
  }

  const totalDecided = totalCorrect + totalWrong;
  const overallAccuracyPct =
    totalDecided > 0 ? Math.round((totalCorrect / totalDecided) * 100) : 0;

  return {
    totalResolved,
    totalCorrect,
    totalWrong,
    overallAccuracyPct,
    todayCount: todayStats.total,
    todayCorrect: todayStats.correct,
    currentStreak,
    longestStreak,
    studiedToday,
    totalActiveDays: activeDateKeys.length,
    last7DaysStrip,
    weekdayBuckets,
    dailySeries,
  };
}
