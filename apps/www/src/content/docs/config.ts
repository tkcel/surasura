import {
  BookOpen,
  Sparkles,
  Wand2,
  Book,
  History,
  Settings,
  Lightbulb,
  HelpCircle,
  AlertTriangle,
} from "lucide-react";

export const docsSections = [
  {
    id: "getting-started",
    title: "はじめに",
    icon: BookOpen,
  },
  {
    id: "super-mode",
    title: "スーパーモード",
    icon: Wand2,
  },
  {
    id: "presets",
    title: "プリセット",
    icon: Sparkles,
  },
  {
    id: "dictionary",
    title: "辞書機能",
    icon: Book,
  },
  {
    id: "history",
    title: "履歴機能",
    icon: History,
  },
  {
    id: "settings",
    title: "設定",
    icon: Settings,
  },
  {
    id: "tips",
    title: "Tips",
    icon: Lightbulb,
  },
  {
    id: "faq",
    title: "FAQ",
    icon: HelpCircle,
  },
  {
    id: "troubleshooting",
    title: "トラブルシューティング",
    icon: AlertTriangle,
  },
] as const;

export type DocsSectionId = (typeof docsSections)[number]["id"];
