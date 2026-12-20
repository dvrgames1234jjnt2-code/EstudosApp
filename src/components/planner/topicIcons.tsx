import {
  BookOpen,
  Brain,
  Calculator,
  CheckCircle2,
  Code2,
  Compass,
  Flag,
  Flame,
  Layers,
  Puzzle,
  Scale,
  Sparkles,
  Star,
  Target,
  Trophy,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { TopicIconId } from '@/types/studyPlanner';

export const TOPIC_ICON_OPTIONS: {
  id: TopicIconId;
  label: string;
  Icon: LucideIcon;
}[] = [
  { id: 'book', label: 'Livro', Icon: BookOpen },
  { id: 'target', label: 'Alvo', Icon: Target },
  { id: 'brain', label: 'Mente', Icon: Brain },
  { id: 'flame', label: 'Foco', Icon: Flame },
  { id: 'star', label: 'Destaque', Icon: Star },
  { id: 'sparkles', label: 'Brilho', Icon: Sparkles },
  { id: 'zap', label: 'Ágil', Icon: Zap },
  { id: 'scale', label: 'Direito', Icon: Scale },
  { id: 'code', label: 'Tech', Icon: Code2 },
  { id: 'calculator', label: 'Cálculo', Icon: Calculator },
  { id: 'compass', label: 'Rota', Icon: Compass },
  { id: 'layers', label: 'Blocos', Icon: Layers },
  { id: 'flag', label: 'Marco', Icon: Flag },
  { id: 'trophy', label: 'Troféu', Icon: Trophy },
  { id: 'check', label: 'Check', Icon: CheckCircle2 },
  { id: 'puzzle', label: 'Prática', Icon: Puzzle },
];

export function getTopicIconComponent(id?: TopicIconId): LucideIcon {
  const found = TOPIC_ICON_OPTIONS.find((item) => item.id === id);
  return found ? found.Icon : BookOpen;
}
