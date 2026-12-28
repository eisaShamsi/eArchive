// Extract what a question asks about separately from the angle to rank.
// Match only whole question phrases at the edges. Fold the cues, but cut
// from the original string so names retain diacritics and quoted text.
import { fold } from "./search-intent.js";

const heads = [
  [
    "comparison",
    /^(?:ما هو الفرق بين|قارن(?: بين)?|مقارنه بين|(?:what (?:is|are) (?:the )?)?differences? between) /,
    /^(?:(?:ما (?:هي )?)?(?:اوجه (?:(?:الشبه|التشابه)(?: والاختلاف)?|الاختلاف)|الفروق|الاختلافات|الفرق) بين|(?:similarities(?: and differences)?|differences and similarities) between) /,
    /^(?:compare|comparer|comparar|vergleiche|differences entre|diferencias entre|unterschiede zwischen) /,
  ],
  [
    "population",
    /^(?:كم (?:يبلغ )?(?:عدد|تعداد) (?:سكان|افراد|ابناء)|(?:ما )?(?:عدد|تعداد) سكان|population (?:of|de)) /,
    /^(?:how many people live in|poblacion de|einwohnerzahl von) /,
  ],
  [
    "origin",
    /^(?:من اين (?:جاءت?|اتي|اتت|ينحدر|تنحدر|ينحدرون|تعود اصول|تعود جذور)|اين (?:نشات?|بدات?|تاسست?)) /,
    /^(?:(?:ما )?(?:ال)?(?:اصل|اصول|نسب|منشا|نشاه|بدايات)|الي اين يرجع نسب|الي من (?:يرجع|يعود) نسب) /,
    /^(?:origins? of|ancestry of|(?:l_)?origine (?:de|du|des)|origen de|origem de|ursprung von) /,
    /^(?:woher (?:kommt|stammt)|من (?:الذي |التي )?(?:اسست?|انشات?)|who (?:founded|established)) /,
  ],
  [
    "geography",
    /^(?:اين (?:كانت? |هي |هو )?(?:تقع|يقع|يسكن|تسكن|سكنت?|يعيش|تعيش|عاشت?|يقطن|تقطن|تنتشر|ينتشر|انتشرت?|توجد|يوجد|تتواجد|يتواجد|تستوطن|استوطنت?|موطن|موقع)) /,
    /^(?:في اي (?:منطقه|بلد|دوله|مكان) (?:تقع|يقع|تعيش|تنتشر|يسكن|تسكن|توجد|يوجد)|(?:ما |اين )?(?:مناطق (?:انتشار|وجود|سكن)|موطن|ديار|جغرافيا|موقع|التوزيع الجغرافي)) /,
    /^(?:اين (?:يتركز|تتركز|يتمركز|تتمركز|اماكن انتشار)|(?:ما )?(?:النطاق الجغرافي|اماكن (?:انتشار|وجود))|geographic(?:al)? distribution of) /,
    /^(?:اين (?:كانت?|هي|هو)|where (?:does|do|did|is|are|was|were)|(?:location|geography|distribution) of) /,
    /^(?:ou (?:est|sont|se trouve|se trouvent|vit|vivent|habitent)|donde (?:esta|estan|se encuentra|viven|vive)) /,
    /^(?:onde (?:fica|esta|vivem)|wo (?:liegt|liegen|lebt|leben|befindet sich|ist)) /,
  ],
  [
    "chronology",
    /^(?:(?:متي|في اي (?:عام|سنه)) (?:تم|جري) (?:تاسيس|انشاء|افتتاح|بناء|توقيع)|(?:ما )?تاريخ (?:تاسيس|انشاء|افتتاح|بناء|توقيع|ميلاد|وفاه)) /,
    /^(?:date of (?:the )?(?:founding|establishment|opening|birth|death) of|in (?:which|what) year (?:did|was|were)) /,
    /^(?:متي (?:تاسست?|نشات?|بدات?|انتهت?|بنيت?|وقعت?|ظهرت?|ولدت?|توفيت?|كانت?)|في اي (?:عام|سنه) (?:تاسست?|نشات?|بدات?|وقعت?)) /,
    /^(?:when (?:was|were|did|does|is)|date of|quand (?:est|a ete)|cuando (?:fue|se fundo)) /,
    /^(?:wann wurde) /,
  ],
  [
    "causes",
    /^(?:ما (?:هي )?)?(?:(?:اهم|ابرز) )?(?:العوامل|الاسباب) التي (?:(?:ادت|تودي|افضت) الي|(?:ساهمت?|اسهمت?|تسببت?) في|كانت وراء) /,
    /^(?:what|which) (?:(?:key|main|major) )?factors (?:led to|caused|contributed to|explained|drove) /,
    /^(?:(?:ما )?(?:اهم|ابرز) (?:الاسباب|الدوافع)|(?:main|major|key|underlying|primary) (?:causes?|reasons?) (?:of|for)) /,
    /^(?:لماذا (?:حدثت?|وقعت?|حصلت?|بدات?|نشات?|ظهرت?|اندلعت?|تراجعت?|انهارت?)|(?:ما )?(?:ال)?(?:اسباب|سبب|دوافع)) /,
    /^(?:ما الذي (?:ادي الي|سبب)|what (?:causes?|caused|led to|explains)|why (?:did|do|does|is|was|were|are)) /,
    /^(?:(?:causes?|reasons?) (?:of|for|de|du)|causas de|ursachen (?:von|der)|pourquoi) /,
    /^(?:por que) /,
  ],
  [
    "effects",
    /^(?:(?:ما )?(?:مدي|حجم) (?:تاثير|اثر)|(?:ما )?(?:اهم|ابرز) (?:الاثار(?= المترتبه | .+ علي )|النتايج|التداعيات)|(?:main|major|key) (?:effects|impacts|consequences) of) /,
    /^(?:كيف (?:ساهمت?|اسهمت?)|ما (?:كان |هو )?(?:اثر|تاثير)|what (?:is|was) the influence of) /,
    /^(?:كيف (?:اثرت?|يوثر|توثر|انعكست?)|ما اثار|اثار (?=.+ علي )|(?:ما )?(?:ال)?(?:اثر|تاثير|تاثيرات|نتايج|تداعيات|عواقب|انعكاسات)) /,
    /^(?:(?:effects?|effets?|impacts?|consequences?) (?:of|de|du|des)|(?:consecuencias|efectos|impacto) de) /,
    /^(?:folgen (?:von|der)) /,
  ],
  [
    "history",
    /^(?:(?:ما )?الخلفيه التاريخيه عن|(?:historical background|historical development|historical context) of|como (?:ha evolucionado|evoluciono)|historische entwicklung (?:von|der|des)) /,
    /^(?:لمحه (?:تاريخيه )?عن|نبذه تاريخيه عن|كيف (?:تطورت?|نشات?|تغيرت?)|(?:ما )?(?:تاريخ|تطور)) /,
    /^(?:(?:history|development|evolution) of|(?:l_histoire|histoire|historia) (?:de|du|des|del)) /,
    /^(?:geschichte (?:von|der|des)) /,
  ],
  [
    "relations",
    /^(?:(?:ما )?دور|role of|ما (?:هي )?(?:الصله|العلاقه) بين|(?:العلاقات|العلاقه|علاقات|الصله) بين) /,
    /^(?:(?:ما )?الارتباط بين|(?:connections?|links?|correlation) between) /,
    /^(?:(?:relationship|relations|ties) between|relations entre|relaciones entre|beziehungen zwischen) /,
  ],
  [
    "commerce",
    /^(?:التجاره بين|العلاقات التجاريه بين|التبادل التجاري بين|(?:trade|commerce) (?:between|with|in|entre)) /,
    /^(?:comercio entre|handel zwischen) /,
  ],
  [
    "culture",
    /^(?:(?:ما )?عادات وتقاليد|عادات|تقاليد|ثقافه|تراث|(?:customs|culture|traditions) (?:of|de|du)) /,
    /^(?:cultura de|kultur von) /,
  ],
  [
    "biography",
    /^(?:من (?:هو|هي|كان|كانت)|سيره(?: حياه)?|حياه|who (?:is|was)|(?:biography|life) of) /,
    /^(?:qui (?:est|etait)|biographie de|quien (?:es|fue)|biografia de|wer (?:ist|war)) /,
  ],
  [
    "definition",
    /^(?:ما الذي (?:تكشفه|تقوله|توضحه)|ماذا (?:تقول|تكشف|توضح)) (?:الابحاث|الدراسات|المراجع|المصادر|الوثايق|السجلات)(?: (?:السابقه|الحديثه|التاريخيه|الارشيفيه))? (?:عن|حول) /,
    /^what (?:do|does) (?:the )?(?:(?:existing|recent|previous|historical|archival) )?(?:research|literature|studies|sources|documents|records) (?:say|tell us|reveal|show) about /,
    /^(?:ما (?:الذي نعرفه عن|(?:هو )?مفهوم)|ماذا نعرف عن|what (?:is known about|do we know about|is meant by)) /,
    /^(?:ما (?:هو|هي|معني|تعريف|المقصود ب)|ماذا (?:يعني|تعني)|من هم|عرف|(?:what|who) (?:is|are|was|were)) /,
    /^(?:meaning of|definition (?:of|de)|define|qu_est_ce que|quel(?:le)?s? (?:est|sont)) /,
    /^(?:cual(?:es)? (?:es|son)|que (?:es|significa)|was (?:ist|bedeutet)|o que e) /,
  ],
];

// In each pattern the captures are the question prefix and the two
// subjects. Match the folded tokens only. A quoted phrase is a single
// opaque token, so a verb inside a title can never become the separator.
const pairs = [
  ["effects", /^(how (?:do|does|did)) (.+?) (?:affect|influence|impact) (.+)$/],
  [
    "effects",
    /^(how (?:has|have|had)) (.+?) (?:affected|influenced|impacted) (.+)$/,
  ],
  ["effects", /^(how) (.+?) (?:affects|influences|impacts) (.+)$/],
  [
    "effects",
    /^(what (?:impact|effect|influence) (?:did|does|do)) (.+?) have on (.+)$/,
  ],
  [
    "comparison",
    /^(how (?:does|do|did)) (.+?) (?:differ from|compare (?:to|with)) (.+)$/,
  ],
  ["comparison", /^(كيف (?:يختلف|تختلف|اختلفت?)) (.+?) عن (.+)$/, "مقابل"],
];

// Time questions with two explicit participants. Each pattern captures
// the frame prefix, left name and right name. In verb-first questions
// don't guess where a compound personal name ends: require a preposition,
// a marked object, a quoted name, or a recognizable destination suffix.
const datedPairs = [
  [
    "visit",
    /^(when did|in (?:which|what) year did) (.+?) (?:first )?visit (.+)$/,
  ],
  [
    "travel",
    /^(when did|in (?:which|what) year did) (.+?) (?:travel|go|sail|journey|move) to (.+)$/,
  ],
  [
    "arrival",
    /^(when did|in (?:which|what) year did) (.+?) (?:arrive (?:in|at)|reach) (.+)$/,
  ],
  [
    "meeting",
    /^(when did|in (?:which|what) year did) (.+?) meet (?:with )?(.+)$/,
  ],
  [
    "residence",
    /^(when did|in (?:which|what) year did) (.+?) (?:live|settle|reside) in (.+)$/,
  ],
  ["birth", /^(when was|in (?:which|what) year was) (.+?) born in (.+)$/],
  ["death", /^(when did|in (?:which|what) year did) (.+?) die in (.+)$/],
  [
    "signature",
    /^(when did|in (?:which|what) year did) (.+?) sign (?!up |in |out |on |off )(?:the )?(.+)$/,
  ],
  [
    "visit",
    /^((?:متي|في اي (?:عام|سنه)) زارت?|cuando visito) (.+?) (#|دبي|الشارقه|ابوظبي|ابو ظبي|راس الخيمه|ام القيوين|عجمان|الفجيره|مسقط|الكويت|الدوحه|البحرين|قطر|جده|الرياض|القاهره|بيروت|بغداد|طهران|استانبول|اسطنبول|القدس|لندن|باريس|dubai|londres|paris|(?:مدينه|اماره|دوله|جزيره|ميناء) .+)$/,
  ],
  ["visit", /^((?:متي|في اي (?:عام|سنه)) زارت?) (#) (.+)$/],
  ["visit", /^(متي (?:كانت )?زياره|ما تاريخ زياره) (.+?) الي (.+)$/],
  [
    "travel",
    /^((?:متي|في اي (?:عام|سنه)) (?:سافر|توجه|رحل|هاجر|انتقل)ت?) (.+?) الي (.+)$/,
  ],
  ["arrival", /^((?:متي|في اي (?:عام|سنه)) وصلت?) (.+?) الي (.+)$/],
  ["meeting", /^(متي (?:اجتمعت?|التقي|التقت|قابلت?)) (.+?) مع (.+)$/],
  ["residence", /^(متي (?:سكن|اقام|استقر|عاش)ت?) (.+?) في (.+)$/],
  ["birth", /^(متي ولدت?) (.+?) في (.+)$/],
  ["death", /^(متي (?:توفي|مات)ت?) (.+?) في (.+)$/],
  [
    "signature",
    /^(متي وقعت?) (.+?) ((?:معاهده|اتفاقيه|وثيقه|ميثاق|اعلان) .+|#)$/,
  ],
  ["visit", /^(quand) (.+?) a(?:_t_(?:il|elle))? visite (.+)$/],
  ["meeting", /^(quand) (.+?) a(?:_t_(?:il|elle))? rencontre (.+)$/],
  ["signature", /^(quand) (.+?) a(?:_t_(?:il|elle))? signe (.+)$/],
  ["arrival", /^(quand) (.+?) est(?:_(?:il|elle))? arrivee? a (.+)$/],
  ["arrival", /^(cuando llego) (.+?) a (.+)$/],
  ["travel", /^(cuando viajo) (.+?) a (.+)$/],
  ["meeting", /^(cuando se reunio) (.+?) con (.+)$/],
  ["visit", /^(cuando) (.+?) visito (.+)$/],
  ["visit", /^(quando) (.+?) visitou (.+)$/],
  ["travel", /^(wann reiste) (.+?) nach (.+)$/],
];

function dated(event, a, b) {
  return { subject: a + " + " + b, focus: "chronology", entityType: "", event };
}

// Split only outside quotes. Keep UTF-16 offsets unchanged so both
// subjects can be sliced from the original, including literal markers.
export function questionPair(subject, focus) {
  const effects = focus === "effects";
  if (
    !effects &&
    !["comparison", "relations", "commerce", "chronology"].includes(focus)
  )
    return;
  subject = subject.trim();
  const masked = subject.replace(/"[^"]*"|«[^»]*»|“[^”]*”/gu, (title) =>
    "#".repeat(title.length),
  );
  if (/["«»“”]/u.test(masked)) return;
  if (focus === "chronology") {
    const split = masked.indexOf(" + ");
    if (split > 0 && split === masked.lastIndexOf(" + "))
      return [subject.slice(0, split), subject.slice(split + 3)];
    return;
  }
  const explicit = effects
    ? /^(?:على|في|on|sur|sobre)$/iu
    : /^(?:مع|مقابل|versus|vs|with)$/iu;
  const conjunction = effects ? /^and$/iu : /^(?:and|et|y|und|e|و)$/iu;
  let separate, attached;
  for (const { 0: token, index } of masked.matchAll(/\S+/gu)) {
    if (!index) continue;
    // Preserve the distinction between the name علي and preposition على.
    const word = token.replace(/\p{M}/gu, "");
    const end = index + token.length;
    if (end < masked.length && explicit.test(word))
      return [subject.slice(0, index).trim(), subject.slice(end).trim()];
    if (end < masked.length && conjunction.test(word))
      separate ??= [index, end];
    // An attached Arabic و is less reliable than a separate conjunction.
    // A lexical و in a common archive noun belongs to the word.
    const prefix = !effects && token.match(/^و\p{M}*(?=[\p{Script=Arabic}#])/u);
    if (
      prefix &&
      !/^(?:وثايق|وثيقه|وزاره|وزير|وكاله|ولايه|وادي|واحه|وطن|وقف|واحد|واحده)$/.test(
        fold(word),
      )
    )
      attached ??= [index, index + prefix[0].length];
  }
  const split = separate ?? attached;
  if (split)
    return [subject.slice(0, split[0]).trim(), subject.slice(split[1]).trim()];
}

// Keep identifying words of an institution or landmark (e.g. شركة الهند
// الشرقية, Bank of England). The geographic and name authorities need them.
const kinds = [
  [
    "tribe",
    /^(?:ل?قبيله|ل?عشيره|ل?عايله|ل?اسره|عشاير|قبايل|tribe|tribu|clan|stamm) /,
  ],
  [
    "organization",
    /^(?:شركه|منظمه|جمعيه|وزاره|موسسه|جامعه|بنك|هييه|company|organization|organisation|university|association|bank) /,
  ],
  [
    "person",
    /^(?:الشيخ|الامير|الشاعر|المورخ|الكاتب|الرحاله|الشاعره|الدكتور|السلطان|الملك|poet|historian|sheikh|king|queen) /,
  ],
  [
    "place",
    /^(?:مدينه|دوله|قريه|بلده|قلعه|حصن|اماره|ولايه|جزيره|ميناء|خور|وادي|جبل|city|town|province|village|island|ville|ciudad|stadt) /,
  ],
];

export function questionIntent(text) {
  const original = { subject: text, focus: "", entityType: "" };
  const han = text
    .trim()
    .match(
      /^(\p{Script=Han}{2,24})(?:何时|什么时候)(访问|前往|抵达|签署)(\p{Script=Han}{2,24})[？?]?$/u,
    );
  if (han && !/[不未没或]/u.test(text))
    return dated(
      { 访问: "visit", 前往: "travel", 抵达: "arrival", 签署: "signature" }[
        han[2]
      ],
      han[1],
      han[3],
    );
  const tokens = Array.from(
    text.matchAll(/"[^"]+"|«[^»]+»|“[^”]+”|\uE000\d+\uE001|\S+/gu),
  );
  if (tokens.length < 2) return original;
  while (tokens.length && /^[؟?!]+$/u.test(tokens.at(-1)[0])) tokens.pop();
  if (tokens.length < 2) return original;
  const keys = tokens.map(([word]) =>
    /^(?:["«“]|\uE000)/u.test(word) ? "#" : fold(word).replaceAll(" ", "_"),
  );
  let start = 0,
    end = keys.length,
    focus = "",
    entityType = "";
  const key = () => keys.slice(start, end).join(" ");
  function take(re) {
    const match = key().match(re);
    if (!match) return false;
    const n = match[0].trim().split(" ").length;
    if (start + n >= end) return false;
    start += n;
    return true;
  }
  // A polite request can wrap a more specific question. Keep the original
  // text if no supported question or entity follows the introductory words.
  const polite = take(/^(?:من فضلك|لو سمحت|يرجي|please) /);
  const lead =
    take(
      /^(?:هل (?:يمكنك?|تستطيع) (?:(?:ان )?(?:تشرح|توضح|تخبرني)|شرح|توضيح)(?: لي)?(?: عن)?|هل (?:تتوفر|هناك) معلومات (?:عن|حول)) /,
    ) ||
    take(
      /^(?:ابحث عن|(?:اريد )?ان اعرف|اريد معرفه|اخبرني عن|اشرح لي|وضح لي|(?:can|could|would) you (?:explain|describe|tell me(?: about)?)|tell me(?: about)?|explain|parlez moi de) /,
    );
  function slice(first, last) {
    return text
      .slice(
        tokens[first].index,
        tokens[last - 1].index + tokens[last - 1][0].length,
      )
      .replace(/[؟?!]+$/u, "")
      .trim();
  }
  // Keep uppercase articles in place names (Le Havre, Los Angeles).
  function article() {
    if (/^(?:the|la|le|les|el|los|las|die|der|das)$/.test(tokens[start][0]))
      start += Number(end - start > 1);
  }
  // An introductory question may contain another, more specific cue.
  for (let i = 0; i < 2; i++) {
    const frame = key();
    const ambiguous = keys.some(
      (word) => !word || /^(?:not|never|been|no|لم|لا|لن|or|او)$/.test(word),
    );
    if (end - start <= 32)
      for (const [event, pattern] of datedPairs) {
        const match = frame.match(pattern);
        if (!match) continue;
        const participants = match.slice(2).join(" ");
        if (
          /^(?:he|she|they|it|we|you|i|who|the|king|queen|sheikh|الشيخ|حاكم|الملك|الامير|هو|هي|من)$/.test(
            match[2],
          ) ||
          /^(?:there|it|him|her|them|with|to|in|the|up|out|on|off|في|الي|مع)$/.test(
            match[3],
          )
        )
          return original;
        if (
          ambiguous ||
          /(?:^| )(?:and|or|never|didn_t|not|either|without|pas|jamais|ou|und|oder|et|y|o|nao|و|او|لم|لن|غير|دون|before|after|between|visit|travel)(?: |$)/.test(
            participants,
          ) ||
          (event !== "signature" &&
            /(?:^| )\d{3,4}(?: |$)/.test(participants)) ||
          /[|+]/.test(text)
        )
          return original;
        const left = start + match[1].split(" ").length;
        const middle = left + match[2].split(" ").length;
        const right = end - match[3].split(" ").length;
        // Folded علي also spells the name Ali. Remove only the literal
        // preposition in "وقّع علي على معاهدة ...".
        const prep =
          event === "signature" &&
          tokens[middle - 1][0].replace(/\p{M}/gu, "") === "على";
        if (prep && left + 1 >= middle) return original;
        return dated(
          event,
          slice(left, prep ? middle - 1 : middle),
          slice(right, end),
        );
      }
    // Require an explicit time cue with "change" to keep names such as
    // "climate change" intact.
    const timeline = frame.match(
      /^how (?:did|has|have|had) (.+?) (?:(?:evolved?|develop(?:ed)?)(?: over time)?|changed? over time)$/,
    );
    if (timeline && !ambiguous)
      return {
        subject: slice(start + 2, start + 2 + timeline[1].split(" ").length),
        focus: "history",
        entityType: "",
      };
    for (const [angle, pattern, join = "and"] of pairs) {
      const match = frame.match(pattern);
      if (!match) continue;
      // Do not turn a passive or negated question into a positive assertion.
      if (ambiguous) return original;
      const left = start + match[1].split(" ").length;
      const middle = left + match[2].split(" ").length;
      const right = end - match[3].split(" ").length;
      return {
        subject: [slice(left, middle), join, slice(right, end)].join(" "),
        focus: angle,
        entityType: "",
      };
    }
    // In Arabic the preposition ب is commonly attached to the noun.
    // Remove just that prefix in an explicit definition question, keeping
    // diacritics, case, and any quote around the subject.
    const meaning = text
      .slice(tokens[start].index)
      .match(
        /^\s*(?:ما\s+(?:هو\s+)?المقصود|ماذا\s+نعني)\s+ب[ـ\p{M}]*\s*(.+?)\s*[؟?!]*\s*$/u,
      );
    if (meaning && /[\p{L}\p{N}]/u.test(meaning[1]))
      return { subject: meaning[1], focus: "definition", entityType: "" };
    const match = heads.find(([, ...patterns]) => patterns.some(take));
    if (!match) break;
    focus = match[0];
    if (focus !== "definition") break;
    article();
  }
  if (focus || lead || polite) article();

  if (focus === "causes") take(/^(?:اندلاع|حدوث|نشوب) /);
  if (focus === "definition" && take(/^اثار /)) focus = "effects";
  if (focus === "effects") take(/^(?:ظهور|المترتبه علي) /);
  if (focus === "geography" && end - start > 1) {
    if (/^(?:mentioned|cited|recorded)$/.test(keys[end - 1])) return original;
    if (/^(?:originate|originated)$/.test(keys[end - 1])) {
      focus = "origin";
      end--;
    } else if (end - start > 2 && keys.slice(-2).join(" ") === "come from") {
      focus = "origin";
      end -= 2;
    } else if (
      /^(?:live|lived|reside|settle|located|found|based|situated)$/.test(
        keys[end - 1],
      )
    )
      end--;
  } else if (
    focus === "chronology" ||
    focus === "history" ||
    focus === "causes"
  ) {
    if (
      end - start > 1 &&
      /^(?:founded|built|established|born|die|died|begin|start|end|happen|occur|created|gegrundet)$/.test(
        keys[end - 1],
      )
    )
      end--;
  }
  if (end - start > 1 && /^(?:tribe|clan|tribu|stamm)$/.test(keys[end - 1])) {
    entityType = "tribe";
    end--;
  } else {
    const kind = kinds.find(([, re]) => re.test(key()));
    if (kind) {
      entityType = kind[0];
      if (
        entityType === "tribe" ||
        /^(?:مدينه|قريه|بلده|city of|town of|ville de|ciudad de|stadt) /.test(
          key(),
        )
      ) {
        take(kind[1]);
        take(/^(?:of|de|des|du) /);
      }
    }
  }
  if (focus === "biography" && !entityType) entityType = "person";
  if (focus === "biography" && entityType !== "person") focus = "definition";
  if (!focus && !entityType) return original;
  return {
    subject: slice(start, end),
    focus,
    entityType,
  };
}
