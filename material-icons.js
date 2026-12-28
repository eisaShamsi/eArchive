import { familyLabel } from "./genealogy.js";
import { fileKind } from "./file-media.js";
import {
  createElement,
  Book,
  ScrollText,
  FolderArchive,
  FileText,
  GraduationCap,
  ClipboardList,
  FileSearch,
  Files,
  Image as ImageIcon,
  LayoutGrid,
  Tablet,
  DraftingCompass,
  Newspaper,
  UsersRound,
  BookOpenText,
  Camera,
  Film,
  AudioLines,
  Radio,
  Tv,
  MapPinned,
  Satellite,
  Lightbulb,
  Landmark,
  Network,
  Handshake,
  Medal,
  MicVocal,
  Amphora,
  Ship,
  Factory,
  Globe,
  ChartColumn,
  Box,
  MailOpen,
  Library,
  Shield,
  BookMarked,
  University,
  Languages,
} from "lucide";
export const domainIcons = {
  all: LayoutGrid,
  book: Book,
  manuscript: ScrollText,
  records: FolderArchive,
  journal: FileText,
  thesis: GraduationCap,
  report: ClipboardList,
  research: FileSearch,
  print: Files,
  image: ImageIcon,
  ebook: Tablet,
  plans: DraftingCompass,
  newspaper: Newspaper,
  community: UsersRound,
  magazine: BookOpenText,
  photograph: Camera,
  video: Film,
  audio: AudioLines,
  radio: Radio,
  television: Tv,
  maps: MapPinned,
  aerial: Satellite,
  patents: Lightbulb,
  government: Landmark,
  genealogy: Network,
  diplomacy: Handshake,
  war: Medal,
  oral: MicVocal,
  museum: Amphora,
  maritime: Ship,
  industry: Factory,
  webhistory: Globe,
  datasets: ChartColumn,
  models: Box,
  personal: MailOpen,
  reference: Library,
  military: Shield,
  manual: BookMarked,
  center: University,
  translations: Languages,
};

// Use the record's own metadata, including for saved results from older releases.
const labels = {
  ebook: "كتاب إلكتروني",
  manuscript: "مخطوطة",
  records: "وثيقة أرشيفية",
  journal: "مقالة دورية",
  thesis: "رسالة علمية",
  report: "تقرير",
  research: "مادة بحثية",
  print: "مطبوعة",
  image: "صورة",
  plans: "مخطط هندسي",
  newspaper: "صحيفة",
  community: "خبر مجتمعي",
  magazine: "مجلة",
  photograph: "صورة فوتوغرافية",
  video: "فيلم أو فيديو",
  audio: "تسجيل صوتي",
  radio: "إذاعة",
  television: "تلفزيون",
  maps: "خريطة",
  aerial: "صورة جوية",
  patents: "براءة اختراع",
  government: "سجل حكومي",
  genealogy: "مادة من مجموعات الأنساب",
  diplomacy: "وثيقة دبلوماسية",
  war: "وثيقة عسكرية",
  oral: "تاريخ شفوي",
  museum: "مقتنى متحفي",
  maritime: "سجل بحري",
  industry: "سجل تجاري",
  webhistory: "أرشيف الويب",
  datasets: "بيانات وإحصاءات",
  models: "نموذج ثلاثي الأبعاد",
  personal: "وثيقة شخصية",
  reference: "مرجع تخصصي",
  military: "مرجع عسكري",
  manual: "دليل استخدام",
  center: "مؤسسة بحثية",
  translations: "ترجمة أو طبعة",
};
const categories = new Map([
  ["مسلسل تلفزيوني", "television"],
  ["حلقة تلفزيونية", "television"],
  ["فيلم", "video"],
  ["حلقة إذاعية", "radio"],
  ["بطاقة محطة إذاعية", "radio"],
  ["صورة", "image"],
  ["تسجيل صوتي", "audio"],
  ["فيديو", "video"],
  ["مخطوطة", "manuscript"],
  ["مجلة", "magazine"],
  ["صحيفة", "newspaper"],
  ["خريطة", "maps"],
  ["تقرير", "report"],
  ["صورة فوتوغرافية", "photograph"],
]);
export function materialKind(b) {
  const file = fileKind(b);
  if (file) return file;
  if (
    categories.has(b.category) &&
    ["records", "research", "television", "radio"].includes(b.format)
  )
    return categories.get(b.category);
  if (b.format === "book" || Object.hasOwn(labels, b.format)) return b.format;
  if (b.type === "الكتب") return "book";
  if (b.type === "المجلات") return "magazine";
  if (b.type === "المطبوعات") return "print";
  return "records";
}
const marks = new Map();
export function materialMark(b) {
  const kind = materialKind(b);
  if (kind === "book") return "";
  if (!marks.has(kind)) {
    const glyph = createElement(domainIcons[kind]);
    glyph.setAttribute("aria-hidden", "true");
    glyph.setAttribute("stroke-width", "1.5");
    if (kind === "television") {
      const play = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      play.setAttribute("d", "M10 11.5v6l5-3z");
      play.setAttribute("fill", "currentColor");
      play.setAttribute("stroke", "none");
      glyph.append(play);
    }
    marks.set(kind, glyph.outerHTML);
  }
  const label =
    kind === "genealogy"
      ? familyLabel(b)
      : categories.get(b.category) === kind
        ? b.category
        : labels[kind];
  return `<span class="fallback materialMark" data-material="${kind}"><span>${marks.get(kind)}</span><b>${label}</b></span>`;
}
