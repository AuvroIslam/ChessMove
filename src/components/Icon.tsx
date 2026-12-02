// One icon set for the whole site. Illustrations (sections, pieces, concepts) are PeakChess's own
// hand-drawn chess scenes in ./icons (style: docs/ICONS.md); plain UI controls stay Lucide (ISC licence).
// Use <Icon name="..."/> everywhere; never emoji.
import type { ComponentType } from "react";
import type { CustomIconProps } from "./icons/makeIcon";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BookOpen,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clipboard,
  Columns2,
  FoldVertical,
  MoveUpRight,
  CloudOff,
  Copy,
  Dices,
  Download,
  Ellipsis,
  Eraser,
  Eye,
  EyeOff,
  Flame,
  Puzzle,
  Heart,
  Info,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  Medal,
  Menu,
  MessageCircle,
  Pencil,
  Play,
  RotateCcw,
  Rows2,
  Send,
  SlidersHorizontal,
  Sparkles,
  Star,
  Timer,
  Trash2,
  TriangleAlert,
  Undo2,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BishopIcon, KingIcon, KnightIcon, PawnIcon, QueenIcon, RookIcon } from "./icons/pieces";
import { EndgamesIcon, OpeningsIcon } from "./icons/nav";
import { BotBishopIcon, BotCrownIcon, BotFishIcon, BotKingCalmIcon, BotKingIcon, BotKnightIcon, BotPawnIcon, BotQueenIcon, BotRookIcon } from "./icons/robots";
import {
  FlagIcon,
  HandIcon,
  HomeIcon,
  MiddlegameIcon,
  PracticeIcon,
  ScaleIcon,
  ShieldIcon,
  SwordsIcon,
  ZapIcon,
} from "./icons/learn";
import { CoachIcon } from "./icons/coach";
import {
  AnalysisIcon,
  CrownIcon,
  EngineIcon,
  HintIcon,
  PeopleIcon,
  ReviewIcon,
  TargetIcon,
  TrophyIcon,
} from "./icons/tools";

export const ICONS = {
  // navigation / sections
  home: HomeIcon,
  // layout switch for the "which is better" pair
  columns: Columns2,
  fit: FoldVertical,
  drawArrow: MoveUpRight,
  rows: Rows2,
  openings: OpeningsIcon,
  middlegame: MiddlegameIcon,
  endgames: EndgamesIcon,
  flag: FlagIcon,
  practice: PracticeIcon,
  play: BotKingIcon,
  review: ReviewIcon,
  analysis: AnalysisIcon,
  // chess pieces
  king: KingIcon,
  queen: QueenIcon,
  rook: RookIcon,
  bishop: BishopIcon,
  knight: KnightIcon,
  pawn: PawnIcon,
  // actions
  hint: HintIcon,
  takeback: Undo2,
  restart: RotateCcw,
  flip: ArrowUpDown,
  first: ChevronsLeft,
  prev: ChevronLeft,
  next: ChevronRight,
  last: ChevronsRight,
  back: ArrowLeft,
  forward: ArrowRight,
  expand: ChevronDown,
  coach: CoachIcon,
  chat: MessageCircle,
  send: Send,
  copy: Copy,
  paste: Clipboard,
  edit: Pencil,
  eraser: Eraser,
  trash: Trash2,
  check: Check,
  close: X,
  show: Eye,
  hide: EyeOff,
  start: Play,
  settings: SlidersHorizontal,
  menu: Menu,
  more: Ellipsis,
  hand: HandIcon,
  random: Dices,
  // status / concepts
  engine: EngineIcon,
  bot: BotKingIcon,
  // bot opponents: robot versions of the pieces (their level)
  botPawn: BotPawnIcon,
  botRook: BotRookIcon,
  botKnight: BotKnightIcon,
  botBishop: BotBishopIcon,
  botKing: BotKingCalmIcon,
  botQueen: BotQueenIcon,
  botCrown: BotCrownIcon,
  botFish: BotFishIcon,
  people: PeopleIcon,
  scale: ScaleIcon,
  stats: ChartColumn,
  sparkles: Sparkles,
  zap: ZapIcon,
  crown: CrownIcon,
  shield: ShieldIcon,
  swords: SwordsIcon,
  target: TargetIcon,
  trophy: TrophyIcon,
  star: Star,
  flame: Flame,
  warning: TriangleAlert,
  info: Info,
  help: CircleHelp,
  correct: CircleCheck,
  wrong: CircleX,
  soundOn: Volume2,
  soundOff: VolumeX,
  // arena, runs and accounts (UI glyphs, Lucide)
  learn: BookOpen,
  runs: Puzzle,
  heart: Heart,
  timer: Timer,
  medal: Medal,
  user: UserRound,
  signIn: LogIn,
  signOut: LogOut,
  mail: Mail,
  key: KeyRound,
  offline: CloudOff,
  download: Download,
} satisfies Record<string, ComponentType<CustomIconProps>>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, className, strokeWidth = 2, title }: { name: IconName; size?: number; className?: string; strokeWidth?: number; title?: string }) {
  const C = ICONS[name];
  return <C size={size} strokeWidth={strokeWidth} className={`icon ${className ?? ""}`} aria-hidden={title ? undefined : true} aria-label={title} />;
}

/** A "badge" holding an icon — used for avatars, card headers and list items so they all look alike.
 *  `fill` is how much of the holder the icon takes; bot avatars use more so their faces read. */
export function IconBadge({ name, size = 40, tone = "green", className, fill = 0.55 }: { name: IconName; size?: number; tone?: "green" | "gold" | "blue" | "red" | "neutral"; className?: string; fill?: number }) {
  return (
    <span className={`icon-badge tone-${tone} ${className ?? ""}`} style={{ width: size, height: size }}>
      <Icon name={name} size={Math.round(size * fill)} />
    </span>
  );
}
