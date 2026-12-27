import { subjectLabels, subjectVocabulary } from "./search-intent.js";

// Editorial recommendations must be tied to a whole subject. They never
// add aliases to the OCR search or contribute to the number of page matches.
export function referencesFor(subject) {
  const group = subjectLabels(subject);
  if (group === subjectVocabulary.nationalStrategy) return planningReferences;
  if (group === subjectVocabulary.nationalDevelopment)
    return planningReferences.filter((r) => r.development);
  return [];
}

const planningReferences = [
  {
    title: "A national strategic planning model",
    author: "Samuel N. Bar-Zakay",
    year: 1981,
    format: "journal",
    language: "en",
    source: "Long Range Planning, 14(4), 76–89",
    url: "https://doi.org/10.1016/0024-6301(81)90126-6",
    summary:
      "يتناول المقال نموذجًا للتخطيط الاستراتيجي على مستوى الدولة، وتقتصر المعلومات المتحقَّق منها هنا على بيانات النشر.",
    development: false,
  },
  {
    title: "التوجيهات العامة للتخطيط القومي",
    author: "إبراهيم حلمي عبد الرحمن",
    year: 1962,
    format: "report",
    language: "ar",
    source: "معهد التخطيط القومي، القاهرة، سلسلة المذكرات الخارجية، رقم 173",
    url: "https://repository.inp.edu.eg/handle/123456789/3816",
    summary:
      "تشرح هذه المذكرة كيف يوجّه التخطيط القومي موارد الدولة نحو أهداف التنمية مع مراعاة الأبعاد السياسية والاجتماعية والثقافية والعسكرية.",
    development: true,
  },
  {
    title:
      "Steering from the Centre of Government in Times of Complexity: Compendium of Practices",
    author: "OECD",
    year: 2024,
    format: "report",
    language: "en",
    source: "OECD Publishing, Paris, Chapter 2, 24–39",
    url: "https://doi.org/10.1787/69b1f129-en",
    summary:
      "يعرض الفصل الثاني ممارسات مراكز الحكومة في صياغة رؤية وطنية طويلة الأجل وترجمتها إلى أولويات للعمل الحكومي.",
    development: false,
  },
  {
    title:
      "National Strategic Planning and Practice: The Case of Thailand's Telecommunications Industry",
    author: "Liaquat Hossain",
    year: 2001,
    format: "book",
    language: "en",
    source: "Routledge, electronic edition 2024",
    url: "https://www.routledge.com/National-Strategic-Planning-and-Practice-The-Case-of-Thailands-Telecommunications-Industry/Hossain/p/book/9781003576631",
    summary:
      "يدرس الكتاب التخطيط الاستراتيجي الوطني من خلال حالة قطاع الاتصالات في تايلاند، ويبحث أثر التوافق بين الجهات المعنية في تنفيذ الخطة القطاعية.",
    development: false,
  },
  {
    title:
      "Guidance in Preparing a National Sustainable Development Strategy: Managing Sustainable Development in the New Millenium",
    author:
      "United Nations Department of Economic and Social Affairs (UN DESA)",
    year: 2002,
    format: "report",
    language: "en",
    source: "United Nations, Background Paper No. 13, DESA/DSD/PC2/BP13",
    url: "https://sdgs.un.org/publications/guidance-preparing-national-sustainable-development-strategy-managing-sustainable",
    summary:
      "يشرح الدليل كيفية إعداد استراتيجية وطنية للتنمية المستدامة تجمع بين الأهداف الاقتصادية والاجتماعية والبيئية وتحدّد آليات المتابعة والتقييم.",
    development: true,
  },
  {
    title: "أسس ومبادئ التخطيط القومي",
    author: "محمود أحمد الشافعي",
    year: 1966,
    format: "book",
    language: "ar",
    source: "معهد التخطيط القومي، القاهرة، سلسلة المذكرات الخارجية، رقم 439",
    url: "https://repository.inp.edu.eg/handle/123456789/5614",
    summary:
      "توضح المذكرة كيف تتحول أهداف المجتمع الاقتصادية والاجتماعية إلى سياسات وبرامج تراعي الموارد المتاحة.",
    development: true,
  },
  {
    title: "نظام التخطيط القومي الشامل (دراسة تحليلية لنظام التخطيط في مصر)",
    author: "عطية مهدي سليمان",
    year: 1972,
    format: "book",
    language: "ar",
    source: "معهد التخطيط القومي، القاهرة، سلسلة المذكرات الخارجية، رقم 1026",
    url: "https://repository.inp.edu.eg/handle/123456789/6490",
    summary:
      "تحلّل هذه المذكرة نظام التخطيط المصري في سياقه التاريخي وتبحث كيف يوازن المخططون بين حاجات المجتمع وإمكانات الاقتصاد القومي.",
    development: true,
  },
  {
    title:
      "التخطيط التنموي في مجلس التعاون لدول الخليج العربية: المفهوم - السمات - المستقبل",
    author: "يوسف الإبراهيم",
    year: 1994,
    format: "journal",
    language: "ar",
    source: "مجلة دراسات الخليج والجزيرة العربية، مجلد 19، عدد 73، ص 141–177",
    url: "https://doi.org/10.34120/jgaps.v19i73.1189",
    summary:
      "يقارن البحث تجارب دول مجلس التعاون في التخطيط للتنمية ويناقش أثر النمو السكاني وتقلّب الإيرادات النفطية في خياراتها.",
    development: true,
  },
  {
    title:
      "The ‘New’ national development planning and global development goals: Processes and partnerships",
    author: "Admos O. Chimhowu, David Hulme, Lauchlan T. Munro",
    year: 2019,
    format: "journal",
    language: "en",
    source: "World Development, 120, 76–89",
    url: "https://ideas.repec.org/a/eee/wdevel/v120y2019icp76-89.html",
    summary:
      "يحلّل البحث 107 خطط تنمية وطنية ويستعين بدراسات حالة من عشر دول لفهم صلة هذه الخطط بأهداف التنمية المستدامة.",
    development: true,
  },
  {
    title:
      "Malaysia’s Experience with National Development Planning: Looking Back, Looking Ahead",
    author: "World Bank",
    year: 2021,
    format: "report",
    language: "en",
    source: "World Bank, The Malaysia Development Experience Series",
    url: "https://doi.org/10.1596/37505",
    summary:
      "يحلّل التقرير تجربة ماليزيا في توزيع مسؤوليات التخطيط الوطني وربط خطط التنمية بالموازنة ومتابعة التنفيذ.",
    development: true,
  },
];
